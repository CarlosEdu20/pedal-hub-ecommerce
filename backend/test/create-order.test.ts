import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { handler } from '../lambda/create-order';

interface LambdaJsonResponse {
    statusCode: number;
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

describe('create-order Lambda (preço e estoque no servidor)', () => {
    beforeEach(() => {
        process.env.ORDER_QUEUE_URL =
            'https://sqs.us-east-1.amazonaws.com/123456789012/pedalhub-order-queue';
        process.env.PRODUCTS_TABLE_NAME = 'PedalHub-Products';
    });

    afterEach(() => {
        jest.restoreAllMocks();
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
});