import { ConditionalCheckFailedException, DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, TransactWriteCommand, } from '@aws-sdk/lib-dynamodb';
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

const MAX_TRANSACTION_PRODUCT_UPDATES = 99; // limite do DynamoDB é 100 itens por transação (1 Put + até 99 Updates)

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const isValidOrderItem = (item: unknown): item is OrderItem => {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  const rawProductId =
    typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
  const numericProductId = /^\d+$/.test(rawProductId)
    ? Number(rawProductId)
    : NaN;

  return (
    Number.isSafeInteger(numericProductId) &&
    numericProductId > 0 &&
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
  const ordersTableName = process.env.ORDERS_TABLE_NAME;
  const productsTableName = process.env.PRODUCTS_TABLE_NAME;

  if (!ordersTableName || !productsTableName) {
    throw new Error(
      'ORDERS_TABLE_NAME ou PRODUCTS_TABLE_NAME não configurada.'
    );
  }

  const batchItemFailures: SQSBatchItemFailure[] = [];

  for (const record of event.Records) {
    let baseOrderItem: Record<string, unknown> | null = null;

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

      const quantityByProductId = new Map<number, number>();
      for (const item of order.items) {
        const productId = Number(item.productId.trim());
        quantityByProductId.set(
          productId,
          (quantityByProductId.get(productId) ?? 0) + item.quantity
        );
      }

      if (quantityByProductId.size > MAX_TRANSACTION_PRODUCT_UPDATES) {
        throw new Error('Pedido excede o limite de itens por transação.');
      }

      const now = new Date().toISOString();
      const createdAt =
        typeof order.createdAt === 'string' && order.createdAt.trim()
          ? order.createdAt
          : now;

      baseOrderItem = {
        orderId: order.orderId,
        userId: order.userId,
        customerName:
          typeof order.customerName === 'string' ? order.customerName : '',
        customerEmail:
          typeof order.customerEmail === 'string' ? order.customerEmail : '',
        items: order.items.map((item) => ({
          productId: item.productId.trim(),
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
        total: order.total,
        createdAt,
        processedAt: now,
      };

      const productUpdates = Array.from(quantityByProductId.entries()).map(
        ([productId, quantity]) => ({
          Update: {
            TableName: productsTableName,
            Key: { id: productId },
            UpdateExpression: 'SET stock = stock - :qty',
            ConditionExpression: 'attribute_exists(stock) AND stock >= :qty',
            ExpressionAttributeValues: {
              ':qty': quantity,
            },
          },
        })
      );

      await docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: ordersTableName,
                ConditionExpression: 'attribute_not_exists(orderId)',
                Item: {
                  ...baseOrderItem,
                  status: 'CONFIRMED',
                },
              },
            },
            ...productUpdates,
          ],
        })
      );

      console.log(
        `Pedido ${order.orderId} (usuário ${order.userId}) confirmado com estoque atualizado.`
      );
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const reasons = error.CancellationReasons ?? [];
        const [orderReason, ...productReasons] = reasons;

        // Idempotência: pedido já gravado anteriormente.
        if (orderReason?.Code === 'ConditionalCheckFailed') {
          console.warn(
            `Mensagem duplicada ignorada (idempotência): ${record.messageId}`
          );
          continue;
        }

        const isOutOfStock = productReasons.some(
          (reason) => reason?.Code === 'ConditionalCheckFailed'
        );

        if (isOutOfStock && baseOrderItem) {
          try {
            await docClient.send(
              new PutCommand({
                TableName: ordersTableName,
                ConditionExpression: 'attribute_not_exists(orderId)',
                Item: {
                  ...baseOrderItem,
                  status: 'REJECTED_OUT_OF_STOCK',
                  rejectionReason:
                    'Estoque insuficiente no momento da confirmação do pedido.',
                },
              })
            );
            console.warn(
              `Pedido ${baseOrderItem.orderId} rejeitado por estoque insuficiente.`
            );
            continue;
          } catch (rejectionError) {
            if (rejectionError instanceof ConditionalCheckFailedException) {
              console.warn(
                `Rejeição duplicada ignorada (idempotência): ${record.messageId}`
              );
              continue;
            }
            console.error(
              `Falha ao registrar rejeição do pedido ${baseOrderItem.orderId}:`,
              rejectionError
            );
            batchItemFailures.push({ itemIdentifier: record.messageId });
            continue;
          }
        }
      }

      console.error(`Falha ao processar mensagem ${record.messageId}:`, error);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};