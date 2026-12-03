import { randomUUID } from 'crypto';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyResultV2,
} from 'aws-lambda';

interface OrderItemInput {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

interface CreateOrderPayload {
  customerName?: string;
  customerEmail?: string;
  items: OrderItemInput[];
}

const sqsClient = new SQSClient({});

const jsonResponse = (
  statusCode: number,
  body: Record<string, unknown>
): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer
): Promise<APIGatewayProxyResultV2> => {
  const queueUrl = process.env.ORDER_QUEUE_URL;

  if (!queueUrl) {
    return jsonResponse(500, { message: 'ORDER_QUEUE_URL não configurada.' });
  }

  const claims = event.requestContext.authorizer?.jwt?.claims;
  const userId = claims?.sub;

  if (!userId || typeof userId !== 'string') {
    return jsonResponse(401, { message: 'Usuário não autenticado.' });
  }

  if (!event.body) {
    return jsonResponse(400, { message: 'Corpo da requisição ausente.' });
  }

  let payload: CreateOrderPayload;
  try {
    payload = JSON.parse(event.body) as CreateOrderPayload;
  } catch {
    return jsonResponse(400, { message: 'Corpo da requisição inválido.' });
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return jsonResponse(400, {
      message: 'O pedido precisa conter pelo menos um item.',
    });
  }

  const hasInvalidItem = payload.items.some(
    (item) =>
      !item.productId ||
      !item.name ||
      typeof item.price !== 'number' ||
      item.price < 0 ||
      typeof item.quantity !== 'number' ||
      item.quantity <= 0
  );

  if (hasInvalidItem) {
    return jsonResponse(400, {
      message: 'Um ou mais itens do pedido do carrinho possuem dados inválidos.',
    });
  }

  const total = Number(
    payload.items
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
    customerName:
      payload.customerName?.trim() || tokenName || 'Cliente PedalHub',
    customerEmail:
      payload.customerEmail?.trim() ||
      tokenEmail ||
      'nao-informado@pedalhub.local',
    items: payload.items,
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