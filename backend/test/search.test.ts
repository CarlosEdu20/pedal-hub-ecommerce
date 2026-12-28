import { BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { handler } from '../lambda/search';
import { embedQuery, loadEmbeddings } from '../lambda/shared/embeddings';
import type { ProductEmbedding } from '../lambda/shared/vector-search';

const mockDocSend = jest.fn();

jest.mock('@aws-sdk/lib-dynamodb', () => {
    const actual =
        jest.requireActual<typeof import('@aws-sdk/lib-dynamodb')>(
            '@aws-sdk/lib-dynamodb'
        );
    return {
        ...actual,
        DynamoDBDocumentClient: {
            from: jest.fn(() => ({
                send: (...args: unknown[]) => mockDocSend(...args),
            })),
        },
    };
});

jest.mock('../lambda/shared/embeddings', () => ({
    DEFAULT_EMBEDDING_MODEL_ID: 'cohere.embed-multilingual-v3',
    loadEmbeddings: jest.fn(),
    embedQuery: jest.fn(),
}));

const mockLoadEmbeddings = loadEmbeddings as jest.MockedFunction<typeof loadEmbeddings>;
const mockEmbedQuery = embedQuery as jest.MockedFunction<typeof embedQuery>;

const makeVectorWithCosine = (cosine: number): number[] => {
    const vector = new Array<number>(1024).fill(0);
    vector[0] = cosine;
    vector[1] = Math.sqrt(Math.max(0, 1 - cosine * cosine));
    return vector;
};

const QUERY_VECTOR = makeVectorWithCosine(1);

const makeProduct = (id: number) => ({
    id,
    name: `Produto ${id}`,
    description: `Descrição do produto ${id}`,
    category: 'Acessórios',
    price: 100 + id,
    stock: 10,
    image: `/images/products/produto-${id}.webp`,
});

const makeEvent = (
    queryStringParameters?: Record<string, string>
): APIGatewayProxyEventV2 =>
    ({
        queryStringParameters,
    }) as APIGatewayProxyEventV2;

describe('Search Lambda handler (GET /api/search)', () => {
    const originalEnv = process.env;
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
        process.env = {
            ...originalEnv,
            PRODUCTS_TABLE_NAME: 'PedalHub-Products',
            EMBEDDING_MODEL_ID: 'cohere.embed-multilingual-v3',
        };
        mockDocSend.mockReset();
        mockLoadEmbeddings.mockReset();
        mockEmbedQuery.mockReset();
        consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleErrorSpy.mockRestore();
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it('retorna 500 quando PRODUCTS_TABLE_NAME não está configurada', async () => {
        delete process.env.PRODUCTS_TABLE_NAME;

        const response = (await handler(
            makeEvent({ q: 'bicicleta' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(response.statusCode).toBe(500);
        expect(response.headers?.['Cache-Control']).toBe('no-store');
        expect(JSON.parse(response.body ?? '{}')).toEqual({message: 'Erro interno ao realizar busca semântica.',});
        expect(mockLoadEmbeddings).not.toHaveBeenCalled();
        expect(mockEmbedQuery).not.toHaveBeenCalled();
        expect(mockDocSend).not.toHaveBeenCalled();
    });

    it('retorna 400 para parâmetro q ausente, vazio ou acima de 200 caracteres', async () => {
        const missing = (await handler( makeEvent(undefined))) as APIGatewayProxyStructuredResultV2;
        expect(missing.statusCode).toBe(400);
        expect(missing.headers?.['Cache-Control']).toBe('no-store');
        expect(JSON.parse(missing.body ?? '{}')).toEqual({ message: 'Informe o parâmetro de busca "q".',});

        const blank = (await handler(
            makeEvent({ q: '   ' })
        )) as APIGatewayProxyStructuredResultV2;
        expect(blank.statusCode).toBe(400);

        const tooLong = (await handler(
            makeEvent({ q: 'a'.repeat(201) })
        )) as APIGatewayProxyStructuredResultV2;
        expect(tooLong.statusCode).toBe(400);
        expect(JSON.parse(tooLong.body ?? '{}')).toEqual({
            message: 'A busca deve ter no máximo 200 caracteres.',
        });

        expect(mockLoadEmbeddings).not.toHaveBeenCalled();
        expect(mockEmbedQuery).not.toHaveBeenCalled();
        expect(mockDocSend).not.toHaveBeenCalled();
    });

    it('faz short-circuit com lista vazia quando nenhum item atinge MIN_SCORE (0.42)', async () => {
        const embeddings: ProductEmbedding[] = [
            { id: 1, vector: makeVectorWithCosine(0.41) },
        ];
        mockLoadEmbeddings.mockReturnValue(embeddings);
        mockEmbedQuery.mockResolvedValue(QUERY_VECTOR);

        const response = (await handler(
            makeEvent({ q: 'prancha' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(response.statusCode).toBe(200);
        expect(response.headers?.['Cache-Control']).toBe('no-store');
        expect(JSON.parse(response.body ?? 'null')).toEqual([]);
        expect(mockLoadEmbeddings).toHaveBeenCalledWith(
            expect.stringContaining('product-embeddings.json')
        );
        expect(mockDocSend).not.toHaveBeenCalled();
    });

    it('ordena pelo score, arredonda para 4 casas, ignora ids ausentes no DynamoDB e usa EMBEDDING_MODEL_ID', async () => {
        process.env.EMBEDDING_MODEL_ID = 'custom-embed-model';
        const embeddings: ProductEmbedding[] = [
            { id: 1, vector: makeVectorWithCosine(0.43219) },
            { id: 2, vector: makeVectorWithCosine(0.95) },
            { id: 3, vector: makeVectorWithCosine(0.8) },
        ];
        mockLoadEmbeddings.mockReturnValue(embeddings);
        mockEmbedQuery.mockResolvedValue(QUERY_VECTOR);
        mockDocSend.mockResolvedValue({
            Responses: {
                'PedalHub-Products': [makeProduct(1), makeProduct(2)],
            },
        });

        const response = (await handler(
            makeEvent({ q: '  farol  ' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(response.statusCode).toBe(200);
        expect(response.headers?.['Cache-Control']).toBe('no-store');
        expect(mockEmbedQuery).toHaveBeenCalledWith(
            expect.anything(),
            'farol',
            'custom-embed-model'
        );

        const sentCommand = mockDocSend.mock.calls[0][0] as BatchGetCommand;
        expect(sentCommand).toBeInstanceOf(BatchGetCommand);
        expect(sentCommand.input).toEqual({
            RequestItems: {
                'PedalHub-Products': {
                    Keys: [{ id: 2 }, { id: 3 }, { id: 1 }],
                },
            },
        });

        expect(JSON.parse(response.body ?? '[]')).toEqual([
            { ...makeProduct(2), score: 0.95 },
            { ...makeProduct(1), score: 0.4322 },
        ]);
    });

    it('usa o modelo padrão quando EMBEDDING_MODEL_ID não está definido e limita a 5 resultados', async () => {
        delete process.env.EMBEDDING_MODEL_ID;
        const scores = [0.7, 0.95, 0.85, 0.75, 0.9, 0.8];
        const embeddings: ProductEmbedding[] = scores.map((score, idx) => ({
            id: idx + 1,
            vector: makeVectorWithCosine(score),
        }));
        mockLoadEmbeddings.mockReturnValue(embeddings);
        mockEmbedQuery.mockResolvedValue(QUERY_VECTOR);
        mockDocSend.mockResolvedValue({
            Responses: {
                'PedalHub-Products': [1, 2, 3, 4, 5, 6].map(makeProduct),
            },
        });

        const response = (await handler(
            makeEvent({ q: 'bicicleta' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(response.statusCode).toBe(200);
        expect(mockEmbedQuery).toHaveBeenCalledWith(
            expect.anything(),
            'bicicleta',
            'cohere.embed-multilingual-v3'
        );

        const body = JSON.parse(response.body ?? '[]') as Array<{ id: number; score: number }>;
        expect(body.map((item) => item.id)).toEqual([2, 5, 3, 6, 4]);
    });

    it('retorna lista vazia quando Responses do DynamoDB vem indefinido', async () => {
        mockLoadEmbeddings.mockReturnValue([{ id: 1, vector: makeVectorWithCosine(0.9) }]);
        mockEmbedQuery.mockResolvedValue(QUERY_VECTOR);
        mockDocSend.mockResolvedValue({});

        const response = (await handler(
            makeEvent({ q: 'bomba' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(response.statusCode).toBe(200);
        expect(JSON.parse(response.body ?? 'null')).toEqual([]);
    });

    it('retorna 500 genérico quando Bedrock ou DynamoDB falham', async () => {
        mockLoadEmbeddings.mockReturnValue([{ id: 1, vector: makeVectorWithCosine(0.9) }]);
        mockEmbedQuery.mockRejectedValue(new Error('Bedrock timeout'));

        const bedrockErrorRes = (await handler(
            makeEvent({ q: 'capacete' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(bedrockErrorRes.statusCode).toBe(500);
        expect(JSON.parse(bedrockErrorRes.body ?? '{}')).toEqual({
            message: 'Erro interno ao realizar busca semântica.',
        });

        mockEmbedQuery.mockResolvedValue(QUERY_VECTOR);
        mockDocSend.mockRejectedValue(new Error('DynamoDB throttling'));

        const dynamoErrorRes = (await handler(
            makeEvent({ q: 'capacete' })
        )) as APIGatewayProxyStructuredResultV2;

        expect(dynamoErrorRes.statusCode).toBe(500);
        expect(JSON.parse(dynamoErrorRes.body ?? '{}')).toEqual({
            message: 'Erro interno ao realizar busca semântica.',
        });
    });
});