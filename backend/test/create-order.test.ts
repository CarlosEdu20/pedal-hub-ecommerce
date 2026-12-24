import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { handler } from '../lambda/create-order';

interface LambdaJsonResponse {
    statusCode: number;
    headers?: Record<string, string>;
    body: string;
}

const makeEvent = (body: unknown): APIGatewayProxyEventV2WithJWTAuthorizer =>
    ({
        requestContext: {
            authorizer: {
                jwt: {
                    claims: {
                        sub: 'user-123',
                        email: 'teste@pedalhub.local',
                        name: 'Cliente Teste',
                    },
                },
            },
        },
        body: JSON.stringify(body),
    }) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

const makeEventWithClaims = (
    body: unknown,
    claims: Record<string, unknown>
): APIGatewayProxyEventV2WithJWTAuthorizer =>
    ({
        requestContext: { authorizer: { jwt: { claims } } },
        body: JSON.stringify(body),
    }) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

const makeRawBodyEvent = (body?: string): APIGatewayProxyEventV2WithJWTAuthorizer =>
    ({
        requestContext: {
            authorizer: {
                jwt: {
                    claims: {
                        sub: 'user-123',
                        email: 'teste@pedalhub.local',
                        name: 'Cliente Teste',
                    },
                },
            },
        },
        body,
    }) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

const originalOrderQueueUrl = process.env.ORDER_QUEUE_URL;
const originalProductsTableName = process.env.PRODUCTS_TABLE_NAME;

describe('create-order Lambda (preço e estoque no servidor)', () => {
    beforeEach(() => {
        process.env.ORDER_QUEUE_URL =
            'https://sqs.us-east-1.amazonaws.com/123456789012/pedalhub-order-queue';
        process.env.PRODUCTS_TABLE_NAME = 'PedalHub-Products';
    });

    afterEach(() => {
        jest.restoreAllMocks();
        if (originalOrderQueueUrl === undefined) {
            delete process.env.ORDER_QUEUE_URL;
        } else {
            process.env.ORDER_QUEUE_URL = originalOrderQueueUrl;
        }
        if (originalProductsTableName === undefined) {
            delete process.env.PRODUCTS_TABLE_NAME;
        } else {
            process.env.PRODUCTS_TABLE_NAME = originalProductsTableName;
        }
    });

    it('ignora preço e nome enviados pelo cliente e usa os dados do DynamoDB', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 10 },
                    ],
                },
            } as never);

        const sqsSpy = jest
            .spyOn(SQSClient.prototype, 'send')
            .mockResolvedValueOnce({ MessageId: 'msg-123' } as never);

        // Simula um cliente tentando pagar R$ 0,01
        const event = makeEvent({
            items: [
                { productId: '1', name: 'Preço Hackeado', price: 0.01, quantity: 2 },
            ],
        });

        const response = (await handler(event)) as LambdaJsonResponse;
        const body = JSON.parse(response.body);

        expect(response.statusCode).toBe(202);
        expect(body.total).toBe(7000);
        expect(sqsSpy).toHaveBeenCalledTimes(1);

        const sentCommand = sqsSpy.mock.calls[0][0] as SendMessageCommand;
        const sqsPayload = JSON.parse(sentCommand.input.MessageBody ?? '{}');

        expect(sqsPayload.total).toBe(7000);
        expect(sqsPayload.items).toEqual([
            {
                productId: '1',
                name: 'Bicicleta Caloi Explorer',
                price: 3500,
                quantity: 2,
            },
        ]);
    });

    it('retorna 400 e não enfileira quando o produto não existe no DynamoDB', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: { 'PedalHub-Products': [] },
            } as never);

        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const event = makeEvent({
            items: [{ productId: '999', quantity: 1 }],
        });

        const response = (await handler(event)) as LambdaJsonResponse;

        expect(response.statusCode).toBe(400);
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('soma quantidades quando o mesmo produto é enviado duplicado', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 1000, stock: 10 },
                    ],
                },
            } as never);

        const sqsSpy = jest
            .spyOn(SQSClient.prototype, 'send')
            .mockResolvedValueOnce({ MessageId: 'msg-456' } as never);

        const event = makeEvent({
            items: [
                { productId: '1', quantity: 2 },
                { productId: '1', quantity: 3 },
            ],
        });

        const response = (await handler(event)) as LambdaJsonResponse;
        const body = JSON.parse(response.body);

        expect(response.statusCode).toBe(202);
        expect(body.total).toBe(5000);

        const sentCommand = sqsSpy.mock.calls[0][0] as SendMessageCommand;
        const sqsPayload = JSON.parse(sentCommand.input.MessageBody ?? '{}');
        expect(sqsPayload.items).toHaveLength(1);
        expect(sqsPayload.items[0].quantity).toBe(5);
    });

    it('retorna 409 e não enfileira quando o estoque é insuficiente', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 1 },
                    ],
                },
            } as never);

        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({ items: [{ productId: '1', quantity: 2 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(409);
        expect(JSON.parse(response.body).message).toBe(
            'Estoque insuficiente para Bicicleta Caloi Explorer. Disponível: 1.'
        );
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 409 e não enfileira quando o produto está sem estoque', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 0 },
                    ],
                },
            } as never);

        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({ items: [{ productId: '1', quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(409);
        expect(JSON.parse(response.body).message).toBe(
            'Produto sem estoque: Bicicleta Caloi Explorer.'
        );
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 409 quando a soma de quantidades duplicadas excede o estoque', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 1000, stock: 3 },
                    ],
                },
            } as never);

        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({
                items: [
                    { productId: '1', quantity: 2 },
                    { productId: '1', quantity: 2 },
                ],
            })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(409);
        expect(JSON.parse(response.body).message).toBe(
            'Estoque insuficiente para Bicicleta Caloi Explorer. Disponível: 3.'
        );
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 202 com Cache-Control no-store e contrato de orderId/userId/status no corpo e na fila', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 10 },
                    ],
                },
            } as never);

        const sqsSpy = jest
            .spyOn(SQSClient.prototype, 'send')
            .mockResolvedValueOnce({ MessageId: 'msg-789' } as never);

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;
        const body = JSON.parse(response.body);

        expect(response.statusCode).toBe(202);
        expect(response.headers?.['Cache-Control']).toBe('no-store');
        expect(body.orderId).toMatch(/^[0-9a-f-]{36}$/i);
        expect(body.userId).toBe('user-123');
        expect(body.status).toBe('PENDING');

        const sentCommand = sqsSpy.mock.calls[0][0] as SendMessageCommand;
        const sqsPayload = JSON.parse(sentCommand.input.MessageBody ?? '{}');
        expect(sqsPayload.orderId).toBe(body.orderId);
        expect(sqsPayload.userId).toBe('user-123');
        expect(sqsPayload.status).toBe('PENDING');
        expect(sqsPayload.total).toBe(3500);
    });

    it('retorna 401 quando claims.sub está ausente sem consultar DynamoDB nem SQS', async () => {
        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEventWithClaims({ items: [{ productId: 1, quantity: 1 }] }, { email: 'teste@pedalhub.local' })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(401);
        expect(JSON.parse(response.body).message).toBe('Usuário não autenticado.');
        expect(ddbSpy).not.toHaveBeenCalled();
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 400 para corpo ausente, JSON malformado, items vazio e lista acima de 50 itens', async () => {
        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const missingBody = (await handler(makeRawBodyEvent())) as LambdaJsonResponse;
        expect(missingBody.statusCode).toBe(400);
        expect(JSON.parse(missingBody.body).message).toBe('Corpo da requisição ausente.');

        const malformedJson = (await handler(
            makeRawBodyEvent('{json-invalido')
        )) as LambdaJsonResponse;
        expect(malformedJson.statusCode).toBe(400);
        expect(JSON.parse(malformedJson.body).message).toBe('Corpo da requisição inválido.');

        const emptyItems = (await handler(makeEvent({ items: [] }))) as LambdaJsonResponse;
        expect(emptyItems.statusCode).toBe(400);
        expect(JSON.parse(emptyItems.body).message).toBe('O pedido precisa conter pelo menos um item.');

        const tooManyItems = (await handler(
            makeEvent({
                items: Array.from({ length: 51 }, (_, index) => ({
                    productId: index + 1,
                    quantity: 1,
                })),
            })
        )) as LambdaJsonResponse;
        expect(tooManyItems.statusCode).toBe(400);
        expect(JSON.parse(tooManyItems.body).message).toBe(
            'O pedido pode conter no máximo 50 itens.'
        );

        expect(ddbSpy).not.toHaveBeenCalled();
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 400 para productId não numérico, array de item, quantity <= 0 e soma de duplicados acima de 99', async () => {
        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const invalidItems = [
            [{ productId: 'abc', quantity: 1 }],
            [[1, 1]],
            [{ productId: '1', quantity: 0 }],
            [{ productId: '1', quantity: -2 }],
        ];

        for (const items of invalidItems) {
            const response = (await handler(
                makeEvent({ items })
            )) as LambdaJsonResponse;
            expect(response.statusCode).toBe(400);
            expect(JSON.parse(response.body).message).toBe(
                'Um ou mais itens do pedido possuem dados inválidos.'
            );
        }

        const duplicatedQuantity = (await handler(
            makeEvent({
                items: [
                    { productId: '1', quantity: 60 },
                    { productId: 1, quantity: 40 },
                ],
            })
        )) as LambdaJsonResponse;
        expect(duplicatedQuantity.statusCode).toBe(400);
        expect(JSON.parse(duplicatedQuantity.body).message).toBe(
            'Quantidade máxima de 99 unidades por produto excedida.'
        );

        expect(ddbSpy).not.toHaveBeenCalled();
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 400 para customerEmail inválido antes de consultar DynamoDB ou SQS', async () => {
        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({
                items: [{ productId: 1, quantity: 1 }],
                customerEmail: 'email-invalido',
            })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(400);
        expect(JSON.parse(response.body).message).toBe('E-mail do cliente inválido.');
        expect(ddbSpy).not.toHaveBeenCalled();
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('preserva o fallback de customerEmail quando não enviado ou vazio', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValue({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 10 },
                    ],
                },
            } as never);

        const sqsSpy = jest
            .spyOn(SQSClient.prototype, 'send')
            .mockResolvedValue({ MessageId: 'msg-fallback' } as never);

        const withTokenEmail = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;
        expect(withTokenEmail.statusCode).toBe(202);

        const withoutTokenEmail = (await handler(
            makeEventWithClaims(
                { items: [{ productId: 1, quantity: 1 }], customerEmail: '   ' },
                { sub: 'user-123' }
            )
        )) as LambdaJsonResponse;
        expect(withoutTokenEmail.statusCode).toBe(202);

        const firstPayload = JSON.parse(
            (sqsSpy.mock.calls[0][0] as SendMessageCommand).input.MessageBody ?? '{}'
        );
        const secondPayload = JSON.parse(
            (sqsSpy.mock.calls[1][0] as SendMessageCommand).input.MessageBody ?? '{}'
        );
        expect(firstPayload.customerEmail).toBe('teste@pedalhub.local');
        expect(secondPayload.customerEmail).toBe('nao-informado@pedalhub.local');
    });

    it('faz retry de UnprocessedKeys no BatchGetCommand e conclui com 202', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: { 'PedalHub-Products': [] },
                UnprocessedKeys: {
                    'PedalHub-Products': { Keys: [{ id: 1 }] },
                },
            } as never)
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 10 },
                    ],
                },
            } as never);

        const sqsSpy = jest
            .spyOn(SQSClient.prototype, 'send')
            .mockResolvedValueOnce({ MessageId: 'msg-retry' } as never);

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(202);
        expect(ddbSpy).toHaveBeenCalledTimes(2);
        expect(sqsSpy).toHaveBeenCalledTimes(1);
        expect(JSON.parse(response.body).total).toBe(3500);
    });

    it('retorna 500 quando UnprocessedKeys persiste após 3 tentativas', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValue({
                Responses: { 'PedalHub-Products': [] },
                UnprocessedKeys: {
                    'PedalHub-Products': { Keys: [{ id: 1 }] },
                },
            } as never);
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe(
            'Erro interno ao validar os produtos do pedido.'
        );
        expect(ddbSpy).toHaveBeenCalledTimes(3);
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 500 quando ORDER_QUEUE_URL ou PRODUCTS_TABLE_NAME não está configurada', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        delete process.env.ORDER_QUEUE_URL;
        delete process.env.PRODUCTS_TABLE_NAME;

        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe(
            'Erro interno ao processar o pedido.'
        );
        expect(ddbSpy).not.toHaveBeenCalled();
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 500 quando o DynamoDB falha', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(new Error('DynamoDB indisponível') as never);
        const sqsSpy = jest.spyOn(SQSClient.prototype, 'send');

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe(
            'Erro interno ao validar os produtos do pedido.'
        );
        expect(sqsSpy).not.toHaveBeenCalled();
    });

    it('retorna 500 quando o SQS falha', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({
                Responses: {
                    'PedalHub-Products': [
                        { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500, stock: 10 },
                    ],
                },
            } as never);
        jest
            .spyOn(SQSClient.prototype, 'send')
            .mockRejectedValueOnce(new Error('SQS indisponível') as never);

        const response = (await handler(
            makeEvent({ items: [{ productId: 1, quantity: 1 }] })
        )) as LambdaJsonResponse;

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe('Erro interno ao enfileirar o pedido.');
    });
});