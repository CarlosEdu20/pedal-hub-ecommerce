import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyResultV2,
} from 'aws-lambda';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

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
  const tableName = process.env.ORDERS_TABLE_NAME;
  const indexName =
    process.env.ORDERS_USER_INDEX_NAME || 'userId-createdAt-index';

  if (!tableName) {
    return jsonResponse(500, {
      message: 'ORDERS_TABLE_NAME não configurada.',
    });
  }

  const userId = event.requestContext.authorizer?.jwt?.claims?.sub;

  if (!userId || typeof userId !== 'string') {
    return jsonResponse(401, { message: 'Usuário não autenticado.' });
  }

  try {
    const result = await docClient.send(
      new QueryCommand({
        TableName: tableName,
        IndexName: indexName,
        KeyConditionExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': userId,
        },
        ScanIndexForward: false,
      })
    );

    return jsonResponse(200, {
      userId,
      orders: result.Items ?? [],
    });
  } catch (error) {
    console.error('Erro ao buscar histórico de pedidos:', error);
    return jsonResponse(500, {
      message: 'Erro interno ao consultar seus pedidos.',
    });
  }
};