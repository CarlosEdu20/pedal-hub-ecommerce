import * as path from 'path';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchGetCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import {DEFAULT_EMBEDDING_MODEL_ID, embedQuery,loadEmbeddings} from './shared/embeddings';
import { rankProducts } from './shared/vector-search';

const MAX_QUERY_LENGTH = 200;
const SEARCH_LIMIT = 5;
const MIN_SCORE = 0.42;
const EMBEDDINGS_FILE_PATH = path.join(__dirname, 'product-embeddings.json');

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient);
const bedrockClient = new BedrockRuntimeClient({});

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
        const embeddings = loadEmbeddings(EMBEDDINGS_FILE_PATH);
        const queryVector = await embedQuery(bedrockClient, query, modelId);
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
        const byId = new Map<number, Record<string, unknown>>(items.map((item) => [Number(item.id), item]));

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