import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { normalizeSearchText, type ProductEmbedding } from '../lambda/shared/vector-search';

interface BaseProduct {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
}

interface EnrichedItem {
  id: number;
  shortSummary?: string;
  highlights: string[];
  idealFor: string[];
  searchSynonyms: string[];
  faq?: Array<{ question: string; answer: string }>;
}

interface EnrichedCatalog {
  items: EnrichedItem[];
}

const DEFAULT_MODEL_ID = 'cohere.embed-multilingual-v3';
const MODEL_ID = process.env.EMBEDDING_MODEL_ID || DEFAULT_MODEL_ID;
const EXPECTED_DIMENSIONS = 1024;
const REGION = process.env.AWS_REGION || 'us-east-1';

const productsPath = path.join(__dirname, '../../public/data/products.json');
const enrichedPath = path.join(__dirname, '../../public/data/products-enriched.json');
const outputPath = path.join(__dirname, '../data/product-embeddings.json');

const bedrockClient = new BedrockRuntimeClient({ region: REGION });

const cleanList = (values?: string[]): string[] =>
  (values ?? []).map((value) => value.trim()).filter(Boolean);

const buildSemanticText = (
  product: BaseProduct,
  enriched?: EnrichedItem
): string => {
  const summary = enriched?.shortSummary?.trim() || product.description.trim();
  const lines = [
    `Produto: ${product.name.trim()}`,
    `Categoria: ${product.category.trim()}`,
  ];

  const idealFor = cleanList(enriched?.idealFor);
  if (idealFor.length > 0) {
    lines.push(`Ideal para: ${idealFor.join(', ')}`);
  }

  const synonyms = cleanList(enriched?.searchSynonyms);
  if (synonyms.length > 0) {
    lines.push(`Termos relacionados: ${synonyms.join(', ')}`);
  }

  if (summary) {
    lines.push(`Resumo: ${summary}`);
  }

  const highlights = cleanList(enriched?.highlights);
  if (highlights.length > 0) {
    lines.push(`Destaques: ${highlights.join('; ')}`);
  }

  return lines.join('\n');
};

const buildLexicalFields = (
  product: BaseProduct,
  enriched?: EnrichedItem
): Pick<ProductEmbedding, 'lexicalPrimary' | 'lexicalSecondary'> => {
  const lexicalPrimary = normalizeSearchText(`${product.name} ${product.category}`);
  const lexicalSecondary = normalizeSearchText(
    [...cleanList(enriched?.idealFor), ...cleanList(enriched?.searchSynonyms)].join(' ')
  );

  return {
    ...(lexicalPrimary ? { lexicalPrimary } : {}),
    ...(lexicalSecondary ? { lexicalSecondary } : {}),
  };
};

const isNumberArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((n) => typeof n === 'number' && Number.isFinite(n));

const embedDocuments = async (texts: string[]): Promise<number[][]> => {
  if (texts.length === 0) return [];

  if (!MODEL_ID.startsWith('cohere.embed-')) {
    throw new Error(
      `EMBEDDING_MODEL_ID incompatível com o payload Cohere: "${MODEL_ID}". Use "${DEFAULT_MODEL_ID}".`
    );
  }

  const response = await bedrockClient.send(
    new InvokeModelCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        texts,
        input_type: 'search_document',
        truncate: 'END',
      }),
    })
  );

  const decoded = new TextDecoder().decode(response.body);
  const parsed = JSON.parse(decoded) as { embeddings?: unknown };

  if (!Array.isArray(parsed.embeddings) || parsed.embeddings.length !== texts.length) {
    throw new Error('Resposta de embeddings inválida do Bedrock.');
  }

  return parsed.embeddings.map((vector, index) => {
    if (!isNumberArray(vector)) {
      throw new Error(`Embedding inválido no índice ${index}.`);
    }
    if (vector.length !== EXPECTED_DIMENSIONS) {
      throw new Error(
        `Dimensão inesperada no índice ${index}: recebido ${vector.length}, esperado ${EXPECTED_DIMENSIONS}.`
      );
    }
    return vector;
  });
};

const main = async (): Promise<void> => {
  const products = JSON.parse(fs.readFileSync(productsPath, 'utf-8')) as BaseProduct[];
  const enrichedCatalog = JSON.parse(fs.readFileSync(enrichedPath, 'utf-8')) as EnrichedCatalog;

  if (products.length === 0) {
    throw new Error('Catálogo de produtos vazio.');
  }

  const enrichedById = new Map<number, EnrichedItem>(
    enrichedCatalog.items.map((item) => [item.id, item])
  );

  const texts = products.map((product) =>
    buildSemanticText(product, enrichedById.get(product.id))
  );

  const vectors = await embedDocuments(texts);
  const embeddings: ProductEmbedding[] = products.map((product, index) => ({
    id: product.id,
    vector: vectors[index],
    ...buildLexicalFields(product, enrichedById.get(product.id)),
  }));

  for (const product of products) {
    console.log(
      `Embedding gerado para #${product.id} (${product.name}) — ${EXPECTED_DIMENSIONS} dims`
    );
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(embeddings), 'utf-8');
  console.log(`Salvos ${embeddings.length} vetores (${MODEL_ID}) em ${outputPath}`);
};

main().catch((error) => {
  console.error('Erro ao gerar embeddings:', error);
  process.exitCode = 1;
});