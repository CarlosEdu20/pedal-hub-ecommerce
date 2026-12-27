export interface ProductEmbedding {
    id: number;
    vector: number[];
    lexicalPrimary?: string;
    lexicalSecondary?: string;
}

export interface RankedProduct {
    id: number;
    score: number;
}

export interface RankProductsOptions {
    limit?: number;
    minScore?: number;
    query?: string;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_MIN_SCORE = 0.25;
const PRIMARY_BOOST = 0.12;
const SECONDARY_BOOST = 0.06;

const STOPWORDS = new Set([
    'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas',
    'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
    'para', 'pra', 'por', 'pelo', 'pela', 'com', 'sem', 'e', 'ou', 'que',
    'eu', 'me', 'meu', 'minha', 'quero', 'preciso', 'usar', 'ao', 'aos',
]);

export function normalizeSearchText(text: string): string {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function stemToken(token: string): string {
    if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
        return token.slice(0, -1);
    }
    return token;
}

function tokenize(text?: string): string[] {
    if (!text) return [];
    const normalized = normalizeSearchText(text);
    if (!normalized) return [];

    const tokens = normalized
        .split(' ')
        .filter((token) => token.length >= 2 && !STOPWORDS.has(token))
        .map(stemToken);

    return [...new Set(tokens)];
}

function computeLexicalBoost(
    queryTokens: string[],
    item: ProductEmbedding
): number {
    if (queryTokens.length === 0) return 0;
    if (!item.lexicalPrimary && !item.lexicalSecondary) return 0;

    const primaryTokens = new Set(tokenize(item.lexicalPrimary));
    const secondaryTokens = new Set(tokenize(item.lexicalSecondary));

    let primaryHits = 0;
    let secondaryOnlyHits = 0;

    for (const token of queryTokens) {
        if (primaryTokens.has(token)) {
            primaryHits++;
        } else if (secondaryTokens.has(token)) {
            secondaryOnlyHits++;
        }
    }

    return (
        (primaryHits / queryTokens.length) * PRIMARY_BOOST +
        (secondaryOnlyHits / queryTokens.length) * SECONDARY_BOOST
    );
}

export function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length === 0 || a.length !== b.length) return 0;

    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankProducts(
    queryVector: number[],
    index: ProductEmbedding[],
    {
        limit = DEFAULT_LIMIT,
        minScore = DEFAULT_MIN_SCORE,
        query,
    }: RankProductsOptions = {}
): RankedProduct[] {
    const queryTokens = tokenize(query);

    return index
        .map((item) => {
            const vectorScore = cosineSimilarity(queryVector, item.vector);
            const lexicalBoost = computeLexicalBoost(queryTokens, item);
            const score = lexicalBoost > 0 ? Math.min(1, vectorScore + lexicalBoost) : vectorScore;

            return {
                id: item.id,
                score,
            };
        })
        .filter((item) => item.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}