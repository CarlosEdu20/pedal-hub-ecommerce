import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const CARTS_TABLE_NAME = process.env.CARTS_TABLE_NAME!;

interface CartItem {
  id: number | string;
  name: string;
  price: number;
  image?: string;
  quantity: number;
}

interface HttpApiJwtEvent {
  body?: string;
  requestContext: {
    http: {
      method: string;
    };
    authorizer?: {
      jwt?: {
        claims?: Record<string, string | number | boolean>;
      };
    };
  };
}

function jsonResponse(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const handler = async (event: HttpApiJwtEvent) => {
  const userId = event.requestContext.authorizer?.jwt?.claims?.sub;

  if (!userId || typeof userId !== 'string') {
    return jsonResponse(401, { message: 'Usuário não autenticado.' });
  }

  const method = event.requestContext.http.method;

  try {
    if (method === 'GET') {
      const result = await ddb.send(
        new GetCommand({
          TableName: CARTS_TABLE_NAME,
          Key: { userId },
        })
      );

      return jsonResponse(200, {
        userId,
        items: result.Item?.items ?? [],
        updatedAt: result.Item?.updatedAt ?? null,
      });
    }

    if (method === 'PUT') {
      if (!event.body) {
        return jsonResponse(400, { message: 'Corpo da requisição ausente.' });
      }

      const parsed = JSON.parse(event.body) as { items?: CartItem[] };

      if (!Array.isArray(parsed.items)) {
        return jsonResponse(400, { message: 'Campo "items" deve ser uma lista.' });
      }

      const hasInvalidItem = parsed.items.some(
        (item) =>
          item.id === undefined ||
          typeof item.name !== 'string' ||
          typeof item.price !== 'number' ||
          item.price < 0 ||
          typeof item.quantity !== 'number' ||
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0
      );

      if (hasInvalidItem) {
        return jsonResponse(400, {
          message: 'Um ou mais itens do carrinho possuem dados inválidos.',
        });
      }

      const updatedAt = new Date().toISOString();

      await ddb.send(
        new PutCommand({
          TableName: CARTS_TABLE_NAME,
          Item: {
            userId,
            items: parsed.items,
            updatedAt,
          },
        })
      );

      return jsonResponse(200, {
        userId,
        items: parsed.items,
        updatedAt,
      });
    }

    if (method === 'DELETE') {
      await ddb.send(
        new DeleteCommand({
          TableName: CARTS_TABLE_NAME,
          Key: { userId },
        })
      );

      return jsonResponse(200, {
        userId,
        items: [],
        message: 'Carrinho esvaziado.',
      });
    }

    return jsonResponse(405, { message: 'Método não permitido.' });
  } catch (error) {
    console.error('Erro na Lambda de carrinho:', error);
    return jsonResponse(500, { message: 'Erro interno ao processar carrinho.' });
  }
};