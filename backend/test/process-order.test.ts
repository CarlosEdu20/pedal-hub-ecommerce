import { ConditionalCheckFailedException, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, TransactWriteCommand, } from '@aws-sdk/lib-dynamodb';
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
        process.env.PRODUCTS_TABLE_NAME = 'PedalHub-Products';
        jest.spyOn(console, 'log').mockImplementation(() => { });
        jest.spyOn(console, 'warn').mockImplementation(() => { });
        jest.spyOn(console, 'error').mockImplementation(() => { });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('lança erro quando ORDERS_TABLE_NAME ou PRODUCTS_TABLE_NAME não está configurada', async () => {
        delete process.env.PRODUCTS_TABLE_NAME;

        const event: SQSEvent = { Records: [] };

        await expect(handler(event)).rejects.toThrow(
            'ORDERS_TABLE_NAME ou PRODUCTS_TABLE_NAME não configurada.'
        );
    });

    it('grava o pedido confirmado e decrementa o estoque na mesma transação', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({} as never);

        const event: SQSEvent = {
            Records: [makeRecord('msg-1', validOrderBody)],
        };

        const result = await handler(event);

        expect(result).toEqual({ batchItemFailures: [] });
        expect(ddbSpy).toHaveBeenCalledTimes(1);

        const command = ddbSpy.mock.calls[0][0] as TransactWriteCommand;
        expect(command).toBeInstanceOf(TransactWriteCommand);
        expect(command.input.TransactItems).toHaveLength(2);

        const putOp = command.input.TransactItems?.[0]?.Put;
        expect(putOp?.TableName).toBe('PedalHub-Orders');
        expect(putOp?.ConditionExpression).toBe('attribute_not_exists(orderId)');
        expect(putOp?.Item?.orderId).toBe('order-001');
        expect(putOp?.Item?.status).toBe('CONFIRMED');
        expect(putOp?.Item?.total).toBe(3500);

        const updateOp = command.input.TransactItems?.[1]?.Update;
        expect(updateOp?.TableName).toBe('PedalHub-Products');
        expect(updateOp?.Key).toEqual({ id: 1 });
        expect(updateOp?.UpdateExpression).toBe('SET stock = stock - :qty');
        expect(updateOp?.ConditionExpression).toBe(
            'attribute_exists(stock) AND stock >= :qty'
        );
        expect(updateOp?.ExpressionAttributeValues).toEqual({ ':qty': 1 });
    });

    it('agrega quantidades do mesmo produto em um único Update na transação', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({} as never);

        const duplicatedItemsOrder = JSON.stringify({
            orderId: 'order-002',
            userId: 'user-123',
            items: [
                { productId: '1', name: 'Capacete', price: 200, quantity: 2 },
                { productId: '1', name: 'Capacete', price: 200, quantity: 3 },
            ],
            total: 1000,
        });

        const result = await handler({
            Records: [makeRecord('msg-agg', duplicatedItemsOrder)],
        });

        expect(result).toEqual({ batchItemFailures: [] });

        const command = ddbSpy.mock.calls[0][0] as TransactWriteCommand;
        expect(command.input.TransactItems).toHaveLength(2);
        expect(
            command.input.TransactItems?.[1]?.Update?.ExpressionAttributeValues
        ).toEqual({ ':qty': 5 });
    });

    it('ignora mensagem duplicada (idempotência) sem descontar estoque nem marcar falha', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(
                new TransactionCanceledException({
                    message: 'Transaction cancelled',
                    $metadata: {},
                    CancellationReasons: [
                        { Code: 'ConditionalCheckFailed' },
                        { Code: 'None' },
                    ],
                }) as never
            );

        const result = await handler({
            Records: [makeRecord('msg-dup', validOrderBody)],
        });

        expect(ddbSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ batchItemFailures: [] });
    });

    it('registra pedido como REJECTED_OUT_OF_STOCK quando o estoque falha na transação', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(
                new TransactionCanceledException({
                    message: 'Transaction cancelled',
                    $metadata: {},
                    CancellationReasons: [
                        { Code: 'None' },
                        { Code: 'ConditionalCheckFailed' },
                    ],
                }) as never
            )
            .mockResolvedValueOnce({} as never);

        const result = await handler({
            Records: [makeRecord('msg-sem-estoque', validOrderBody)],
        });

        expect(result).toEqual({ batchItemFailures: [] });
        expect(ddbSpy).toHaveBeenCalledTimes(2);

        const rejectionCommand = ddbSpy.mock.calls[1][0] as PutCommand;
        expect(rejectionCommand).toBeInstanceOf(PutCommand);
        expect(rejectionCommand.input.TableName).toBe('PedalHub-Orders');
        expect(rejectionCommand.input.ConditionExpression).toBe(
            'attribute_not_exists(orderId)'
        );
        expect(rejectionCommand.input.Item?.status).toBe('REJECTED_OUT_OF_STOCK');
        expect(rejectionCommand.input.Item?.rejectionReason).toBe(
            'Estoque insuficiente no momento da confirmação do pedido.'
        );
    });

    it('ignora rejeição duplicada por idempotência quando PutCommand retorna ConditionalCheckFailed', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(
                new TransactionCanceledException({
                    message: 'Transaction cancelled',
                    $metadata: {},
                    CancellationReasons: [
                        { Code: 'None' },
                        { Code: 'ConditionalCheckFailed' },
                    ],
                }) as never
            )
            .mockRejectedValueOnce(
                new ConditionalCheckFailedException({
                    message: 'The conditional request failed',
                    $metadata: {},
                }) as never
            );

        const result = await handler({
            Records: [makeRecord('msg-rej-dup', validOrderBody)],
        });

        expect(ddbSpy).toHaveBeenCalledTimes(2);
        expect(result).toEqual({ batchItemFailures: [] });
    });

    it('reporta apenas a mensagem inválida em batchItemFailures e processa a válida no mesmo lote', async () => {
        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValueOnce({} as never);

        const event: SQSEvent = {
            Records: [
                makeRecord(
                    'msg-invalida',
                    JSON.stringify({ orderId: 'order-bad', items: [] })
                ),
                makeRecord('msg-valida', validOrderBody),
            ],
        };

        const result = await handler(event);

        expect(ddbSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            batchItemFailures: [{ itemIdentifier: 'msg-invalida' }],
        });
    });

    it('retorna a mensagem em batchItemFailures quando ocorre erro transitório no DynamoDB', async () => {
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