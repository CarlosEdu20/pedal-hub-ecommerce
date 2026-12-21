import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { handler } from '../lambda/get-orders';

interface LambdaJsonResponse {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
}

const makeEvent = (
  userId: string | null = 'user-123'
): APIGatewayProxyEventV2WithJWTAuthorizer =>
  ({
    requestContext: {
      authorizer: userId
        ? { jwt: { claims: { sub: userId } } }
        : { jwt: { claims: {} } },
    },
  }) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

describe('get-orders Lambda', () => {
  beforeEach(() => {
    process.env.ORDERS_TABLE_NAME = 'PedalHub-Orders';
    delete process.env.ORDERS_USER_INDEX_NAME;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna 500 quando o ORDERS_TABLE_NAME não está configurada', async () => {
    delete process.env.ORDERS_TABLE_NAME;
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = (await handler(makeEvent())) as LambdaJsonResponse;

    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body).message).toBe(
      'Erro interno ao consultar seus pedidos.'
    );
  });

  it('retorna 401 quando o token não contém claims.sub', async () => {
    const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');

    const response = (await handler(makeEvent(null))) as LambdaJsonResponse;

    expect(response.statusCode).toBe(401);
    expect(JSON.parse(response.body).message).toBe('Usuário não autenticado.');
    expect(ddbSpy).not.toHaveBeenCalled();
  });

  it('consulta os pedidos dos usuários autenticados via GSI ordenados do mais recente para o mais antigo', async () => {
    const ddbSpy = jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockResolvedValueOnce({
        Items: [
          {
            orderId: 'order-2',
            userId: 'user-123',
            total: 500,
            status: 'CONFIRMED',
            createdAt: '2026-12-21T18:00:00.000Z',
          },
          {
            orderId: 'order-1',
            userId: 'user-123',
            total: 3500,
            status: 'CONFIRMED',
            createdAt: '2026-12-20T12:00:00.000Z',
          },
        ],
      } as never);

    const response = (await handler(makeEvent('user-123'))) as LambdaJsonResponse;
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Cache-Control']).toBe('no-store');
    expect(body.userId).toBe('user-123');
    expect(body.orders).toHaveLength(2);

    const command = ddbSpy.mock.calls[0][0] as QueryCommand;
    expect(command.input).toEqual({
      TableName: 'PedalHub-Orders',
      IndexName: 'userId-createdAt-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: { ':userId': 'user-123' },
      ScanIndexForward: false,
      Limit: 50,
    });
  });

  it('retorna uma lista vazia quando o usuário ainda não tem pedidos', async () => {
    jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockResolvedValueOnce({} as never);

    const response = (await handler(makeEvent('user-novo'))) as LambdaJsonResponse;
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body).toEqual({ userId: 'user-novo', orders: [] });
  });

  it('retorna 500 com uma mensagem genérica quando o DynamoDB falha', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest
      .spyOn(DynamoDBDocumentClient.prototype, 'send')
      .mockRejectedValueOnce(new Error('DynamoDB indisponível') as never);

    const response = (await handler(makeEvent())) as LambdaJsonResponse;

    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body).message).toBe(
      'Erro interno ao consultar seus pedidos.'
    );
  });
});