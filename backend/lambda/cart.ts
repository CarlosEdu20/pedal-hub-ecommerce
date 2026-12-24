import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand} from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2} from 'aws-lambda';

interface CartItem {
  id: number | string;
  name: string;
  price: number;
  image?: string;
  quantity: number;
}

const MAX_CART_ITEMS = 50;
const MAX_QUANTITY_PER_ITEM = 99;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const jsonResponse = (
  statusCode: number,
  body: unknown
): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  },
  body: JSON.stringify(body),
});

const sanitizeCartItem = (raw: unknown): CartItem | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const item = raw as Record<string, unknown>;

  const hasValidId =
    (typeof item.id === 'number' &&
      Number.isInteger(item.id) &&
      item.id > 0) ||
    (typeof item.id === 'string' && item.id.trim().length > 0);

  const name = typeof item.name === 'string' ? item.name.trim() : '';
  const price = item.price;
  const quantity = item.quantity;

  const hasValidImage =
    item.image === undefined || typeof item.image === 'string';

  if (
    !hasValidId ||
    !name ||
    !hasValidImage ||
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

  const sanitized: CartItem = {
    id: typeof item.id === 'string' ? item.id.trim() : (item.id as number),
    name: name.slice(0, 200),
    price: Number(price.toFixed(2)),
    quantity,
  };

  if (typeof item.image === 'string') {
    sanitized.image = item.image.trim().slice(0, 1000);
  }

  return sanitized;
};

export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer
): Promise<APIGatewayProxyResultV2> => {
  const tableName = process.env.CARTS_TABLE_NAME;

  if (!tableName) {
    console.error('Variável de ambiente CARTS_TABLE_NAME não configurada.');
    return jsonResponse(500, { message: 'Erro interno ao processar carrinho.' });
  }

  const userId = event.requestContext.authorizer?.jwt?.claims?.sub;

  if (!userId || typeof userId !== 'string') {
    return jsonResponse(401, { message: 'Usuário não autenticado.' });
  }

  const method = event.requestContext.http.method;

  try {
    if (method === 'GET') {
      const result = await ddb.send(
        new GetCommand({
          TableName: tableName,
          Key: { userId },
        })
      );

      return jsonResponse(200, {
        userId,
        items: Array.isArray(result.Item?.items) ? result.Item.items : [],
        updatedAt: result.Item?.updatedAt ?? null,
      });
    }

    if (method === 'PUT') {
      if (!event.body) {
        return jsonResponse(400, { message: 'Corpo da requisição ausente.' });
      }

      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(event.body);
      } catch {
        return jsonResponse(400, { message: 'Corpo da requisição inválido.' });
      }

      if (
        !parsedBody ||
        typeof parsedBody !== 'object' ||
        Array.isArray(parsedBody)
      ) {
        return jsonResponse(400, { message: 'Corpo da requisição inválido.' });
      }

      const rawItems = (parsedBody as Record<string, unknown>).items;

      if (!Array.isArray(rawItems)) {
        return jsonResponse(400, {
          message: 'O campo "items" deve ser uma lista.',
        });
      }

      if (rawItems.length > MAX_CART_ITEMS) {
        return jsonResponse(400, {
          message: `O carrinho pode conter no máximo ${MAX_CART_ITEMS} itens.`,
        });
      }

      const sanitizedItems: CartItem[] = [];
      const seenIds = new Set<string>();
      for (const rawItem of rawItems) {
        const validItem = sanitizeCartItem(rawItem);
        if (!validItem) {
          return jsonResponse(400, {
            message: 'Um ou mais itens do carrinho possuem dados inválidos.',
          });
        }

        const itemKey = String(validItem.id);
        if (seenIds.has(itemKey)) {
          return jsonResponse(400, {
            message: 'O carrinho não pode conter itens duplicados.',
          });
        }
        seenIds.add(itemKey);
        sanitizedItems.push(validItem);
      }

      const updatedAt = new Date().toISOString();

      await ddb.send(
        new PutCommand({
          TableName: tableName,
          Item: {
            userId,
            items: sanitizedItems,
            updatedAt,
          },
        })
      );

      return jsonResponse(200, {
        userId,
        items: sanitizedItems,
        updatedAt,
      });
    }

    if (method === 'DELETE') {
      await ddb.send(
        new DeleteCommand({
          TableName: tableName,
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