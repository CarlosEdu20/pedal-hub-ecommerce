import { randomUUID } from 'crypto';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { DynamoDBDocumentClient, BatchGetCommand, type BatchGetCommandInput } from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';


interface OrderItemRequest {
  productId: number;
  quantity: number;
}

interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

interface CatalogProduct {
  id: number;
  name: string;
  price: number;
  stock: number;
}

const MAX_ITEMS_PER_ORDER = 50;
const MAX_QUANTITY_PER_ITEM = 99;
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const sqsClient = new SQSClient({});
const ddbDocClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const jsonResponse = (
  statusCode: number,
  body: Record<string, unknown>
): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  },
  body: JSON.stringify(body),
});

const sanitizeOrderItem = (raw: unknown): OrderItemRequest | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const item = raw as Record<string, unknown>;
  const rawId = typeof item.productId === 'number' ? String(item.productId) : typeof item.productId === 'string' ? item.productId.trim() : '';

  const productId = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const quantity = item.quantity;

  if (!Number.isSafeInteger(productId) || productId <= 0 || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_QUANTITY_PER_ITEM) {
    return null;
  }

  return {
    productId,
    quantity,
  };
};

export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer
): Promise<APIGatewayProxyResultV2> => {
  const queueUrl = process.env.ORDER_QUEUE_URL;
  const productsTableName = process.env.PRODUCTS_TABLE_NAME;

  if (!queueUrl || !productsTableName) {
    console.error('Variáveis de ambiente ORDER_QUEUE_URL ou PRODUCTS_TABLE_NAME não configuradas.');
    return jsonResponse(500, {
      message: 'Erro interno ao processar o pedido.',
    });
  }

  const claims = event.requestContext.authorizer?.jwt?.claims;
  const userId = claims?.sub;

  if (!userId || typeof userId !== 'string') {
    return jsonResponse(401, { message: 'Usuário não autenticado.' });
  }

  if (!event.body) {
    return jsonResponse(400, { message: 'Corpo da requisição ausente.' });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(event.body);
  } catch {
    return jsonResponse(400, { message: 'Corpo da requisição inválido.' });
  }

  if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
    return jsonResponse(400, { message: 'Corpo da requisição inválido.' });
  }

  const payload = parsedBody as Record<string, unknown>;

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return jsonResponse(400, {
      message: 'O pedido precisa conter pelo menos um item.',
    });
  }

  if (payload.items.length > MAX_ITEMS_PER_ORDER) {
    return jsonResponse(400, {
      message: `O pedido pode conter no máximo ${MAX_ITEMS_PER_ORDER} itens.`,
    });
  }

  const quantityByProductId = new Map<number, number>();

  for (const rawItem of payload.items) {
    const validItem = sanitizeOrderItem(rawItem);
    if (!validItem) {
      return jsonResponse(400, {
        message: 'Um ou mais itens do pedido possuem dados inválidos.',
      });
    }

    const updatedQuantity =
      (quantityByProductId.get(validItem.productId) ?? 0) + validItem.quantity;

    if (updatedQuantity > MAX_QUANTITY_PER_ITEM) {
      return jsonResponse(400, {
        message: `Quantidade máxima de ${MAX_QUANTITY_PER_ITEM} unidades por produto excedida.`,
      });
    }

    quantityByProductId.set(validItem.productId, updatedQuantity);
  }

  const rawCustomerName =
    typeof payload.customerName === 'string'
      ? payload.customerName.trim().slice(0, 120)
      : '';
  const rawCustomerEmail =
    typeof payload.customerEmail === 'string'
      ? payload.customerEmail.trim().slice(0, 160)
      : '';

  if (rawCustomerEmail && !EMAIL_REGEX.test(rawCustomerEmail)) {
    return jsonResponse(400, { message: 'E-mail do cliente inválido.' });
  }

  const productIds = Array.from(quantityByProductId.keys());
  const catalogById = new Map<number, CatalogProduct>();

  type BatchKeys = NonNullable<
    NonNullable<BatchGetCommandInput['RequestItems']>[string]['Keys']
  >;

  try {
    let pendingKeys: BatchKeys = productIds.map((id) => ({ id }));
    let attempts = 0;

    while (pendingKeys.length > 0 && attempts < 3) {
      const response = await ddbDocClient.send(
        new BatchGetCommand({
          RequestItems: {
            [productsTableName]: {
              Keys: pendingKeys,
              ProjectionExpression: 'id, #n, price, stock',
              ExpressionAttributeNames: { '#n': 'name' },
            },
          },
        })
      );

      const foundItems = response.Responses?.[productsTableName] ?? [];
      for (const raw of foundItems) {
        if (
          typeof raw.id === 'number' &&
          typeof raw.name === 'string' &&
          typeof raw.price === 'number' &&
          Number.isFinite(raw.price) &&
          raw.price >= 0 &&
          typeof raw.stock === 'number' &&
          Number.isInteger(raw.stock) &&
          raw.stock >= 0
        ) {
          catalogById.set(raw.id, {
            id: raw.id,
            name: raw.name.trim().slice(0, 200),
            price: Number(raw.price.toFixed(2)),
            stock: raw.stock,
          });
        }
      }

      pendingKeys = response.UnprocessedKeys?.[productsTableName]?.Keys ?? [];
      attempts += 1;

      if (pendingKeys.length > 0 && attempts < 3) {
        await new Promise((resolve) => setTimeout(resolve, 50 * attempts));
      }
    }

    if (pendingKeys.length > 0) {
      throw new Error('Falha ao consultar todos os produtos no DynamoDB.');
    }
  } catch (error) {
    console.error('Erro ao consultar catálogo no DynamoDB:', error);
    return jsonResponse(500, {
      message: 'Erro interno ao validar os produtos do pedido.',
    });
  }

  const verifiedItems: OrderItem[] = [];
  for (const [productId, quantity] of quantityByProductId.entries()) {
    const product = catalogById.get(productId);
    if (!product) {
      return jsonResponse(400, {
        message: `Produto inválido ou indisponível: ${productId}.`,
      });
    }

    if (product.stock < quantity) {
      return jsonResponse(409, {
        message:
          product.stock === 0
            ? `Produto sem estoque: ${product.name}.`
            : `Estoque insuficiente para ${product.name}. Disponível: ${product.stock}.`,
      });
    }

    verifiedItems.push({
      productId: String(product.id),
      name: product.name,
      price: product.price,
      quantity,
    });
  }

  const total = Number(
    verifiedItems
      .reduce((acc, item) => acc + item.price * item.quantity, 0)
      .toFixed(2)
  );

  const tokenEmail =
    typeof claims?.email === 'string' ? claims.email : undefined;
  const tokenName =
    typeof claims?.name === 'string' ? claims.name : undefined;

  const order = {
    orderId: randomUUID(),
    userId,
    customerName: rawCustomerName || tokenName || 'Cliente PedalHub',
    customerEmail:
      rawCustomerEmail || tokenEmail || 'nao-informado@pedalhub.local',
    items: verifiedItems,
    total,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };

  try {
    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify(order),
      })
    );

    return jsonResponse(202, {
      message: 'Pedido recebido e enfileirado para processamento.',
      orderId: order.orderId,
      userId: order.userId,
      status: order.status,
      total: order.total,
    });
  } catch (error) {
    console.error('Erro ao publicar pedido na fila SQS:', error);
    return jsonResponse(500, {
      message: 'Erro interno ao enfileirar o pedido.',
    });
  }
};