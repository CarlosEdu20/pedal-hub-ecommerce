import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { SQSEvent, SQSRecord } from 'aws-lambda';
import { handler } from '../lambda/process-order';

const makeRecord = (messageId: string, body: string): SQSRecord =>
    ({
        messageId,
        body,
    }) as unknown as SQSRecord;

const validOrderBody = JSON.stringify({
    orderId: 'order-001',
    userId: 'user-123',
    customerName: 'Cliente Teste',
    customerEmail: 'teste@pedalhub.local',
    items: [
        {
            productId: '1',
            name: 'Bicicleta Caloi Explorer',
            price: 3500,
            quantity: 1,
        },
    ],
    total: 3500,
    createdAt: '2026-12-21T18:00:00.000Z',
});

describe('process-order Lambda', () => {
    beforeEach(() => {
        process.env.ORDERS_TABLE_NAME = 'PedalHub-Orders';
        jest.spyOn(console, 'log').mockImplementation(() => { });
        jest.spyOn(console, 'warn').mockImplementation(() => { });
        jest.spyOn(console, 'error').mockImplementation(() => { });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('lança um erro quando o ORDERS_TABLE_NAME não está configurada', async () => {
        delete process.env.ORDERS_TABLE_NAME;

        const event: SQSEvent = { Records: [] };

        await expect(handler(event)).rejects.toThrow(
            'ORDERS_TABLE_NAME não configurada.'
        );
    });

    it('grava o pedido confirmado com a condição de idempotência e retorna batchItemFailures vazio', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({} as never);

        const event: SQSEvent = {
            Records: [makeRecord('msg-1', validOrderBody)],
        };

        const result = await handler(event);

        expect(result).toEqual({ batchItemFailures: [] });
        expect(ddbSpy).toHaveBeenCalledTimes(1);

        const command = ddbSpy.mock.calls[0][0] as PutCommand;
        expect(command.input.TableName).toBe('PedalHub-Orders');
        expect(command.input.ConditionExpression).toBe(
            'attribute_not_exists(orderId)'
        );
        expect(command.input.Item?.orderId).toBe('order-001');
        expect(command.input.Item?.status).toBe('CONFIRMED');
        expect(command.input.Item?.total).toBe(3500);
    });

    it('ignora a mensagem duplicada (idempotência) sem marcar como falha no lote', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(
                new ConditionalCheckFailedException({
                    message: 'The conditional request failed',
                    $metadata: {},
                }) as never
            );

        const event: SQSEvent = {
            Records: [makeRecord('msg-dup', validOrderBody)],
        };

        const result = await handler(event);

        expect(result).toEqual({ batchItemFailures: [] });
    });

    it('reporta apenas a mensagem inválida em batchItemFailures e processa a válida no mesmo lote', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({} as never);

        const event: SQSEvent = {
            Records: [
                makeRecord('msg-invalida', JSON.stringify({ orderId: 'order-bad', items: [] })),
                makeRecord('msg-valida', validOrderBody),
            ],
        };

        const result = await handler(event);

        expect(ddbSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            batchItemFailures: [{ itemIdentifier: 'msg-invalida' }],
        });
    });

    it('retorna a mensagem em batchItemFailures quando ocorre um erro transitório no DynamoDB', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(new Error('DynamoDB throttling') as never);

        const event: SQSEvent = {
            Records: [makeRecord('msg-erro-ddb', validOrderBody)],
        };

        const result = await handler(event);

        expect(result).toEqual({
            batchItemFailures: [{ itemIdentifier: 'msg-erro-ddb' }],
        });
    });
});