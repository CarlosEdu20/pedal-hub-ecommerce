import * as fs from 'fs';
import * as path from 'path';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchGetCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { type ProductEmbedding, rankProducts } from './shared/vector-search';

const DEFAULT_EMBEDDING_MODEL_ID = 'cohere.embed-multilingual-v3';
const EXPECTED_DIMENSIONS = 1024;
const MAX_QUERY_LENGTH = 200;
const SEARCH_LIMIT = 5;
const MIN_SCORE = 0.42;

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const bedrockClient = new BedrockRuntimeClient({});

let cachedEmbeddings: ProductEmbedding[] | null = null;

const jsonResponse = (
    statusCode: number,
    body: unknown,
    cacheControl = 'no-store'
): APIGatewayProxyResultV2 => ({
    statusCode,
    headers: {
        'Content-Type': 'application/json',
        'Cache-Control': cacheControl,
    },
    body: JSON.stringify(body),
});

const isNumberArray = (value: unknown): value is number[] =>
    Array.isArray(value) && value.every((n) => typeof n === 'number' && Number.isFinite(n));

const isOptionalString = (value: unknown): value is string | undefined =>
    value === undefined || typeof value === 'string';

const isValidEmbedding = (item: unknown): item is ProductEmbedding => {
    if (typeof item !== 'object' || item === null) return false;
    const candidate = item as Record<string, unknown>;

    return (
        typeof candidate.id === 'number' &&
        Number.isFinite(candidate.id) &&
        isNumberArray(candidate.vector) &&
        candidate.vector.length === EXPECTED_DIMENSIONS &&
        isOptionalString(candidate.lexicalPrimary) &&
        isOptionalString(candidate.lexicalSecondary)
    );
};

const loadEmbeddings = (): ProductEmbedding[] => {
    if (!cachedEmbeddings) {
        const filePath = path.join(__dirname, 'product-embeddings.json');
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;

        if (!Array.isArray(parsed)) {
            throw new Error('Arquivo de embeddings inválido.');
        }

        for (const item of parsed) {
            if (!isValidEmbedding(item)) {
                throw new Error('Entrada de embedding inválida: esperado id numérico, vetor com ${EXPECTED_DIMENSIONS} dimensões e campos lexicais opcionais como string.');
            }
        }

        cachedEmbeddings = parsed;
    }
    return cachedEmbeddings;
};

const embedQuery = async (text: string, modelId: string): Promise<number[]> => {
    if (!modelId.startsWith('cohere.embed-')) {
        throw new Error(`EMBEDDING_MODEL_ID incompatível com o payload Cohere: "${modelId}". Use "${DEFAULT_EMBEDDING_MODEL_ID}".`);
    }

    const response = await bedrockClient.send(
        new InvokeModelCommand({
            modelId,
            contentType: 'application/json',
            accept: 'application/json',
            body: JSON.stringify({
                texts: [text],
                input_type: 'search_query',
                truncate: 'END',
            }),
        })
    );

    const decoded = new TextDecoder().decode(response.body);
    const parsed = JSON.parse(decoded) as { embeddings?: unknown };

    if (!Array.isArray(parsed.embeddings) || parsed.embeddings.length !== 1) {
        throw new Error('Resposta de embedding inválida do Bedrock.');
    }

    const [vector] = parsed.embeddings;
    if (!isNumberArray(vector) || vector.length !== EXPECTED_DIMENSIONS) {
        throw new Error(
            `Dimensão de embedding inesperada: esperado ${EXPECTED_DIMENSIONS} dimensões.`
        );
    }

    return vector;
};

export const handler = async (
    event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> => {
    const tableName = process.env.PRODUCTS_TABLE_NAME;
    const modelId = process.env.EMBEDDING_MODEL_ID || DEFAULT_EMBEDDING_MODEL_ID;

    if (!tableName) {
        console.error('Variável de ambiente PRODUCTS_TABLE_NAME não configurada.');
        return jsonResponse(500, {
            message: 'Erro interno ao realizar busca semântica.',
        });
    }

    const query = event.queryStringParameters?.q?.trim() ?? '';

    if (!query) {
        return jsonResponse(400, {
            message: 'Informe o parâmetro de busca "q".',
        });
    }

    if (query.length > MAX_QUERY_LENGTH) {
        return jsonResponse(400, {
            message: `A busca deve ter no máximo ${MAX_QUERY_LENGTH} caracteres.`,
        });
    }

    try {
        const embeddings = loadEmbeddings();
        const queryVector = await embedQuery(query, modelId);
        const ranked = rankProducts(queryVector, embeddings, {
            limit: SEARCH_LIMIT,
            minScore: MIN_SCORE,
            query,
        });

        if (ranked.length === 0) {
            return jsonResponse(200, []);
        }

        const result = await docClient.send(
            new BatchGetCommand({
                RequestItems: {
                    [tableName]: {
                        Keys: ranked.map(({ id }) => ({ id })),
                    },
                },
            })
        );

        const items = result.Responses?.[tableName] ?? [];
        const byId = new Map<number, Record<string, unknown>>(
            items.map((item) => [Number(item.id), item])
        );

        const products = ranked
            .map(({ id, score }) => {
                const product = byId.get(id);
                return product ? { ...product, score: Number(score.toFixed(4)) } : null;
            })
            .filter(
                (item): item is Record<string, unknown> & { score: number } => item !== null
            );

        return jsonResponse(200, products);
    } catch (error) {
        console.error('Erro ao realizar busca semântica:', error);
        return jsonResponse(500, {
            message: 'Erro interno ao realizar busca semântica.',
        });
    }
};