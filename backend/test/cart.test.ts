import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { handler } from '../lambda/cart';

interface LambdaJsonResponse {
    statusCode: number;
    headers?: Record<string, string>;
    body: string;
}

const makeEvent = (
    method: string,
    options: { body?: string; userId?: string | null } = {}
): APIGatewayProxyEventV2WithJWTAuthorizer => {
    const userId = options.userId === undefined ? 'user-123' : options.userId;

    return {
        requestContext: {
            http: { method },
            authorizer: userId
                ? { jwt: { claims: { sub: userId } } }
                : { jwt: { claims: {} } },
        },
        body: options.body,
    } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
};

describe('cart Lambda', () => {
  beforeEach(() => {
    process.env.CARTS_TABLE_NAME = 'PedalHub-Carts';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna 401 quando o token não contém claims.sub', async () => {
    const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');

    const response = (await handler(
      makeEvent('GET', { userId: null })
    )) as LambdaJsonResponse;

    expect(response.statusCode).toBe(401);
    expect(JSON.parse(response.body).message).toBe('Usuário não autenticado.');
    expect(ddbSpy).not.toHaveBeenCalled();
  });

  it('GET retorna o carrinho isolado pelo userId do JWT com Cache-Control no-store', async () => {
    const ddbSpy = jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockResolvedValueOnce({
        Item: {
          userId: 'user-123',
          items: [{ id: 1, name: 'Bicicleta', price: 2500, quantity: 1 }],
          updatedAt: '2026-12-21T18:00:00.000Z',
        },
      } as never);

    const response = (await handler(makeEvent('GET'))) as LambdaJsonResponse;
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Cache-Control']).toBe('no-store');
    expect(body.userId).toBe('user-123');
    expect(body.items).toHaveLength(1);

    const command = ddbSpy.mock.calls[0][0] as GetCommand;
    expect(command.input.Key).toEqual({ userId: 'user-123' });
  });

  it('PUT sanitiza os itens, remove propriedades extras (Mass Assignment) e salva no DynamoDB', async () => {
    const ddbSpy = jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockResolvedValueOnce({} as never);

    const response = (await handler(
      makeEvent('PUT', {
        body: JSON.stringify({
          userId: 'outro-usuario-hack',
          items: [
            {
              id: 1,
              name: '  Capacete Urbano  ',
              price: 199.999,
              quantity: 2,
              admin: true,
              discount: 100,
            },
          ],
        }),
      })
    )) as LambdaJsonResponse;

    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.userId).toBe('user-123');
    expect(body.items).toEqual([
      { id: 1, name: 'Capacete Urbano', price: 200, quantity: 2 },
    ]);

    const command = ddbSpy.mock.calls[0][0] as PutCommand;
    expect(command.input.Item?.userId).toBe('user-123');
    expect(command.input.Item?.items).toEqual([
      { id: 1, name: 'Capacete Urbano', price: 200, quantity: 2 },
    ]);
  });

  it('PUT retorna 400 para JSON malformado', async () => {
    const response = (await handler(
      makeEvent('PUT', { body: '{json-invalido' })
    )) as LambdaJsonResponse;

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe(
      'Corpo da requisição inválido.'
    );
  });

  it('PUT retorna 400 quando um item excede o limite de 99 unidades', async () => {
    const response = (await handler(
      makeEvent('PUT', {
        body: JSON.stringify({
          items: [{ id: 1, name: 'Cadeado', price: 100, quantity: 100 }],
        }),
      })
    )) as LambdaJsonResponse;

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe(
      'Um ou mais itens do carrinho possuem dados inválidos.'
    );
  });

  it('DELETE limpa o carrinho do usuário autenticado', async () => {
    const ddbSpy = jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockResolvedValueOnce({} as never);

    const response = (await handler(makeEvent('DELETE'))) as LambdaJsonResponse;
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.items).toEqual([]);
    expect(body.message).toBe('Carrinho esvaziado.');

    const command = ddbSpy.mock.calls[0][0] as DeleteCommand;
    expect(command.input.Key).toEqual({ userId: 'user-123' });
  });

  it('retorna 405 para método HTTP não permitido', async () => {
    const response = (await handler(makeEvent('POST'))) as LambdaJsonResponse;

    expect(response.statusCode).toBe(405);
    expect(JSON.parse(response.body).message).toBe('Método não permitido.');
  });
});

