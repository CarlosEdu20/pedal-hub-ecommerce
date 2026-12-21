import { ConditionalCheckFailedException, DynamoDBClient, } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent, } from 'aws-lambda';

interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

interface QueuedOrder {
  orderId: string;
  userId: string;
  customerName?: string;
  customerEmail?: string;
  items: OrderItem[];
  total: number;
  status?: string;
  createdAt?: string;
}

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const isValidOrderItem = (item: unknown): item is OrderItem => {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.productId === 'string' &&
    candidate.productId.trim().length > 0 &&
    typeof candidate.name === 'string' &&
    candidate.name.trim().length > 0 &&
    typeof candidate.price === 'number' &&
    Number.isFinite(candidate.price) &&
    candidate.price >= 0 &&
    typeof candidate.quantity === 'number' &&
    Number.isInteger(candidate.quantity) &&
    candidate.quantity > 0
  );
};

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const tableName = process.env.ORDERS_TABLE_NAME;

  if (!tableName) {
    throw new Error('ORDERS_TABLE_NAME não configurada.');
  }

  const batchItemFailures: SQSBatchItemFailure[] = [];

  for (const record of event.Records) {
    try {
      const order = JSON.parse(record.body) as Partial<QueuedOrder>;

      if (
        typeof order.orderId !== 'string' ||
        !order.orderId.trim() ||
        typeof order.userId !== 'string' ||
        !order.userId.trim() ||
        !Array.isArray(order.items) ||
        order.items.length === 0 ||
        !order.items.every(isValidOrderItem) ||
        typeof order.total !== 'number' ||
        !Number.isFinite(order.total) ||
        order.total < 0
      ) {
        throw new Error('Payload de pedido inválido recebido na fila SQS.');
      }

      const now = new Date().toISOString();
      const createdAt =
        typeof order.createdAt === 'string' && order.createdAt.trim()
          ? order.createdAt
          : now;

      await docClient.send(
        new PutCommand({
          TableName: tableName,
          ConditionExpression: 'attribute_not_exists(orderId)',
          Item: {
            orderId: order.orderId,
            userId: order.userId,
            customerName:
              typeof order.customerName === 'string' ? order.customerName : '',
            customerEmail:
              typeof order.customerEmail === 'string'
                ? order.customerEmail
                : '',
            items: order.items.map((item) => ({
              productId: item.productId,
              name: item.name,
              price: item.price,
              quantity: item.quantity,
            })),
            total: order.total,
            status: 'CONFIRMED',
            createdAt,
            processedAt: now,
          },
        })
      );

      console.log(
        `Pedido ${order.orderId} (usuário ${order.userId}) gravado com sucesso em ${tableName}.`
      );
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        console.warn(
          `Mensagem duplicada ignorada (idempotência): ${record.messageId}`
        );
        continue;
      }

      console.error(`Falha ao processar mensagem ${record.messageId}:`, error);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};