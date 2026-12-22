import * as fs from 'fs';
import * as path from 'path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

interface RawProduct {
  id: number | string;
  name: string;
  description: string;
  price: number | string;
  category: string;
  image: string;
  stock?: number | string;
}

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  stock: number;
}

const TABLE_NAME = process.env.PRODUCTS_TABLE_NAME ?? 'PedalHub-Products';
const REGION = process.env.AWS_REGION ?? 'us-east-1';
const DATA_PATH = path.join(__dirname, '../../public/data/products.json');
const BATCH_SIZE = 25; // DynamoDB batch write limit
const DEFAULT_STOCK = 10;

const client = new DynamoDBClient({ region: REGION });
const docClient = DynamoDBDocumentClient.from(client);

async function seedProducts(): Promise<void> {
  if (!fs.existsSync(DATA_PATH)) {
    throw new Error(`Arquivo de catálogo não encontrado em: ${DATA_PATH}`);
  }
  const rawData = fs.readFileSync(DATA_PATH, 'utf-8');
  const parsed = JSON.parse(rawData) as RawProduct[];

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('O arquivo products.json está vazio ou em formato inválido.');
  }

  const products: Product[] = parsed.map((item) => {
    const parsedStock =
      item.stock !== undefined ? Number(item.stock) : DEFAULT_STOCK;
    const stock =
      Number.isInteger(parsedStock) && parsedStock >= 0
        ? parsedStock
        : DEFAULT_STOCK;

    return {
      ...item,
      id: Number(item.id),
      price: Number(item.price),
      stock,
    };
  });

  console.log(
    `Iniciando seed de ${products.length} produtos na tabela "${TABLE_NAME}" (${REGION})...`
  );

  for (let i = 0; i < products.length; i += BATCH_SIZE) {
    const chunk = products.slice(i, i + BATCH_SIZE);

    const response = await docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE_NAME]: chunk.map((product) => ({
            PutRequest: { Item: product },
          })),
        },
      })
    );

    const unprocessed = response.UnprocessedItems?.[TABLE_NAME]?.length ?? 0;
    if (unprocessed > 0) {
      throw new Error(
        `Falha parcial no lote: ${unprocessed} item(ns) não foram processados pelo DynamoDB.`
      );
    }
  }

  console.log(
    `Seed concluído com sucesso: ${products.length} produtos gravados em "${TABLE_NAME}".`
  );
}

seedProducts().catch((error) => {
  console.error('Erro ao executar seed de produtos:', error);
  process.exit(1);
});