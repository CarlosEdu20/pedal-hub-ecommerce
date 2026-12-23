import * as fs from 'fs';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { handler } from '../lambda/seed-products-handler';

jest.mock('fs', () => {
    const actual = jest.requireActual<typeof import('fs')>('fs');
    return {
        __esModule: true,
        ...actual,
        existsSync: jest.fn((...args: unknown[]) =>
            (actual.existsSync as (...a: unknown[]) => unknown)(...args)
        ),
        readFileSync: jest.fn((...args: unknown[]) =>
            (actual.readFileSync as (...a: unknown[]) => unknown)(...args)
        ),
    };
});

describe('seed-products-handler Lambda (Custom Resource)', () => {
    beforeEach(() => {
        process.env.PRODUCTS_TABLE_NAME = 'PedalHub-Products';
        jest.spyOn(console, 'log').mockImplementation(() => { });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('Lança o erro quando PRODUCTS_TABLE_NAME não está configurada', async () => {
        delete process.env.PRODUCTS_TABLE_NAME;

        await expect(handler({ RequestType: 'Create' })).rejects.toThrow(
            'Variável de ambiente PRODUCTS_TABLE_NAME não configurada.'
        );
    });

    it('Não altera a tabela em eventos Delete', async () => {
        const ddbSpy = jest.spyOn(DynamoDBDocumentClient.prototype, 'send');

        const result = await handler({
            RequestType: 'Delete',
            PhysicalResourceId: 'existing-id',
        });

        expect(ddbSpy).not.toHaveBeenCalled();
        expect(result).toEqual({ PhysicalResourceId: 'existing-id' });
    });

    it('Utiliza o comando UpdateCommand com if_not_exists para preservar o estoque existente', async () => {
        (fs.existsSync as jest.Mock).mockReturnValueOnce(true);
        (fs.readFileSync as jest.Mock).mockReturnValueOnce(
            JSON.stringify([
                {
                    id: 1,
                    name: 'Bicicleta Caloi Explorer Pro 29',
                    description: 'Quadro alumínio',
                    price: 5690,
                    category: 'Bicicletas',
                    image: '/images/products/bicicleta-caloi-explorer.webp',
                },
                {
                    id: 2,
                    name: 'Capacete Specialized',
                    description: 'MIPS',
                    price: 349.9,
                    category: 'Acessórios',
                    image: '/images/products/capacete-specialized-align.webp',
                    stock: 4,
                },
            ])
        );

        const ddbSpy = jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockResolvedValue({} as never);

        const result = await handler({ RequestType: 'Update' });

        expect(result).toEqual({
            PhysicalResourceId: 'pedalhub-products-seed-PedalHub-Products',
            Data: { seededCount: 2 },
        });
        expect(ddbSpy).toHaveBeenCalledTimes(2);

        const firstCmd = ddbSpy.mock.calls[0][0] as UpdateCommand;
        expect(firstCmd).toBeInstanceOf(UpdateCommand);
        expect(firstCmd.input.UpdateExpression).toContain(
            'stock = if_not_exists(stock, :defaultStock)'
        );
        expect(firstCmd.input.ExpressionAttributeValues?.[':defaultStock']).toBe(10);

        const secondCmd = ddbSpy.mock.calls[1][0] as UpdateCommand;
        expect(secondCmd.input.ExpressionAttributeValues?.[':defaultStock']).toBe(4);
    });
});