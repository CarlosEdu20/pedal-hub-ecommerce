import { randomUUID } from 'crypto';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type {APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2,} from 'aws-lambda';

interface OrderItemInput {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

const MAX_ITEMS_PER_ORDER = 50;
const MAX_QUANTITY_PER_ITEM = 99;

const sqsClient = new SQSClient({});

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

const sanitizeOrderItem = (raw: unknown): OrderItemInput | null => {
  if (!raw || typeof raw !== 'object') return null;

  const item = raw as Record<string, unknown>;
  const productId =
    typeof item.productId === 'string' ? item.productId.trim() : '';
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const price = item.price;
  const quantity = item.quantity;

  if (
    !productId ||
    !name ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    quantity <= 0 ||
    quantity > MAX_QUANTITY_PER_ITEM
  ) {
    return null;
  }

  return {
    productId,
    name: name.slice(0, 200),
    price: Number(price.toFixed(2)),
    quantity,
  };
};

export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer
): Promise<APIGatewayProxyResultV2> => {
  const queueUrl = process.env.ORDER_QUEUE_URL;

  if (!queueUrl) {
    console.error('Variável de ambiente ORDER_QUEUE_URL não configurada.');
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

  const sanitizedItems: OrderItemInput[] = [];
  for (const rawItem of payload.items) {
    const validItem = sanitizeOrderItem(rawItem);
    if (!validItem) {
      return jsonResponse(400, {
        message: 'Um ou mais itens do pedido possuem dados inválidos.',
      });
    }
    sanitizedItems.push(validItem);
  }

  const total = Number(
    sanitizedItems
      .reduce((acc, item) => acc + item.price * item.quantity, 0)
      .toFixed(2)
  );

  const tokenEmail =
    typeof claims?.email === 'string' ? claims.email : undefined;
  const tokenName =
    typeof claims?.name === 'string' ? claims.name : undefined;

  const rawCustomerName =
    typeof payload.customerName === 'string'
      ? payload.customerName.trim().slice(0, 120)
      : '';
  const rawCustomerEmail =
    typeof payload.customerEmail === 'string'
      ? payload.customerEmail.trim().slice(0, 160)
      : '';

  const order = {
    orderId: randomUUID(),
    userId,
    customerName: rawCustomerName || tokenName || 'Cliente PedalHub',
    customerEmail:
      rawCustomerEmail || tokenEmail || 'nao-informado@pedalhub.local',
    items: sanitizedItems,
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