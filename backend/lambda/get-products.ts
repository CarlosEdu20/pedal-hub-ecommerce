import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyResultV2 } from 'aws-lambda';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const jsonResponse = (
  statusCode: number,
  body: unknown,
  cacheControl = 'no-store'
): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': cacheControl,
  },
  body: JSON.stringify(body),
});

export const handler = async (): Promise<APIGatewayProxyResultV2> => {
  const tableName = process.env.PRODUCTS_TABLE_NAME;

  if (!tableName) {
    console.error('Variável de ambiente PRODUCTS_TABLE_NAME não configurada.');
    return jsonResponse(500, {
      message: 'Erro interno ao buscar catálogo.',
    });
  }

  try {
    const result = await docClient.send(
      new ScanCommand({ TableName: tableName })
    );

    const products = (result.Items ?? []).sort(
      (a, b) => Number(a.id ?? 0) - Number(b.id ?? 0)
    );

    return jsonResponse(200, products, 'public, max-age=60, s-maxage=60');
  } catch (error) {
    console.error('Erro ao buscar produtos no DynamoDB:', error);
    return jsonResponse(500, {
      message: 'Erro interno ao buscar catálogo.',
    });
  }
};