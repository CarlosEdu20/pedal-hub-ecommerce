import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyResultV2 } from 'aws-lambda';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

export const handler = async (): Promise<APIGatewayProxyResultV2> => {
    const tableName = process.env.PRODUCTS_TABLE_NAME;

    if (!tableName) {
        return {
            statusCode: 500,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: 'PRODUCTS_TABLE_NAME não configurada.' }),
        };
    }

    try {
    const result = await docClient.send(
      new ScanCommand({ TableName: tableName })
    );

    const products = (result.Items ?? []).sort(
      (a, b) => Number(a.id ?? 0) - Number(b.id ?? 0)
    );

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(products),
    };
  } catch (error) {
    console.error('Erro ao buscar produtos no DynamoDB:', error);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Erro interno ao buscar catálogo.' }),
    };
  }
};