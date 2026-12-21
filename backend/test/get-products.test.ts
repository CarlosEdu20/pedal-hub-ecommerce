import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { handler } from "../lambda/get-products";

describe("get-products Lambda", () => {
    beforeEach(() => {
        process.env.PRODUCTS_TABLE_NAME = "PedalHub-Products";
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('retorna os produtos ordenados pelo id', async () => {
        jest
            .spyOn(DynamoDBDocumentClient.prototype, "send")
            .mockResolvedValueOnce({
                Items: [
                    { id: 3, name: 'Capacete Urbano', price: 250 },
                    { id: 1, name: 'Bicicleta Caloi Explorer', price: 3500 },
                    { id: 2, name: 'Cadeado U-Lock', price: 180 },
                ],
            } as never);

        const response = (await handler()) as { statusCode: number; body: string };
        const body = JSON.parse(response.body);

        expect(response.statusCode).toBe(200);
        expect(body.map((item: { id: number }) => item.id)).toEqual([1, 2, 3]);
    });

    it('retorna 500 quando PRODUCTS_TABLE_NAME não está configurada', async () => {
        delete process.env.PRODUCTS_TABLE_NAME;
        jest.spyOn(console, 'error').mockImplementation(() => { });

        const response = (await handler()) as { statusCode: number; body: string };

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe('Erro interno ao buscar catálogo.');

    });

    it('retorna 500 com mensagem genérica se o DynamoDB falhar', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        jest
            .spyOn(DynamoDBDocumentClient.prototype, 'send')
            .mockRejectedValueOnce(new Error('DynamoDB indisponível') as never);

        const response = (await handler()) as { statusCode: number; body: string };

        expect(response.statusCode).toBe(500);
        expect(JSON.parse(response.body).message).toBe('Erro interno ao buscar catálogo.');
    });
});

