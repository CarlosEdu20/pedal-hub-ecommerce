import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type {
  SQSBatchItemFailure,
  SQSBatchResponse,
  SQSEvent,
} from 'aws-lambda';

interface OrderItem {
    productId: string;
    name: string;
    price: number;
    quantity: number;
}

interface QueuedOrder {
    orderId: string;
    customerName: string;
    customerEmail: string;
    items: OrderItem[];
    total: number;
    status: string
    createdAt: string;
}

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

export const handler = async ( event: SQSEvent ): Promise<SQSBatchResponse> => {
    const tableName = process.env.ORDERS_TABLE_NAME;
    
    if (!tableName) {
        throw new Error('ORDERS_TABLE_NAME não configurada.');
    }

    const batchItemFailures: SQSBatchItemFailure[] = [];

    for (const record of event.Records){
        try {
            const order = JSON.parse(record.body) as QueuedOrder;

            if (!order.orderId || !Array.isArray(order.items) || order.items.length === 0) {
                throw new Error('Payload de pedido inválido recebido na fila SQS.');
            }

          await docClient.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            ...order,
            status: 'CONFIRMED',
            processedAt: new Date().toISOString(),
          },
        })
      );
    
      console.log(`Pedido ${order.orderId} gravado com sucesso em ${tableName}.`);
    } catch (error) {
      console.error(`Falha ao processar mensagem ${record.messageId}:`, error);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};