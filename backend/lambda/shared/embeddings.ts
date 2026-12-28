import * as fs from 'fs';
import * as path from 'path';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import type { ProductEmbedding } from './vector-search';

export const DEFAULT_EMBEDDING_MODEL_ID = 'cohere.embed-multilingual-v3';
export const EXPECTED_EMBEDDING_DIMENSIONS = 1024;

const embeddingsCache = new Map<string, ProductEmbedding[]>();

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
        candidate.vector.length === EXPECTED_EMBEDDING_DIMENSIONS &&
        isOptionalString(candidate.lexicalPrimary) &&
        isOptionalString(candidate.lexicalSecondary)
    );
};

export const loadEmbeddings = (
    filePath: string = path.join(__dirname, 'product-embeddings.json')
): ProductEmbedding[] => {
    const cached = embeddingsCache.get(filePath);
    if (cached) {
        return cached;
    }

    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;

    if (!Array.isArray(parsed)) {
        throw new Error('Arquivo de embeddings inválido.');
    }

    for (const item of parsed) {
        if (!isValidEmbedding(item)) {
            throw new Error(`Entrada de embedding inválida: esperado id numérico, vetor com ${EXPECTED_EMBEDDING_DIMENSIONS} dimensões e campos lexicais opcionais como string.`);
        }
    }

    embeddingsCache.set(filePath, parsed);
    return parsed;
};

export const clearEmbeddingsCache = (): void => {
    embeddingsCache.clear();
};

export const embedQuery = async (
    bedrockClient: BedrockRuntimeClient,
    text: string,
    modelId: string = DEFAULT_EMBEDDING_MODEL_ID
): Promise<number[]> => {
    if (!modelId.startsWith('cohere.embed-')) {
        throw new Error(`EMBEDDING_MODEL_ID incompatível com o payload Cohere: "${modelId}". Use "${DEFAULT_EMBEDDING_MODEL_ID}".`
        );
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
    if (!isNumberArray(vector) || vector.length !== EXPECTED_EMBEDDING_DIMENSIONS) {
        throw new Error(`Dimensão de embedding inesperada: esperado ${EXPECTED_EMBEDDING_DIMENSIONS} dimensões.`);
    }

    return vector;
};