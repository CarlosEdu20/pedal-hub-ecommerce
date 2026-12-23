import * as fs from 'fs';
import * as path from 'path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';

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

interface CustomResourceEvent {
    RequestType: 'Create' | 'Update' | 'Delete';
    PhysicalResourceId?: string;
}

interface CustomResourceResult {
    PhysicalResourceId: string;
    Data?: Record<string, string | number>;
}

const DEFAULT_STOCK = 10;

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const loadCatalog = (): Product[] => {
    const catalogPath = path.join(__dirname, 'products.json');
    if (!fs.existsSync(catalogPath)) {
        throw new Error(`Arquivo de catálogo não encontrado em: ${catalogPath}`);
    }

    const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as RawProduct[];
    if ((!Array.isArray(raw) || raw.length === 0)) {
        throw new Error(
            'O arquivo products.json está vazio ou o formato está inválido.'
        );
    }

    return raw.map((item) => {
        const id = Number(item.id);
        const price = Number(item.price);

        if ((!Number.isSafeInteger(id) || id <= 0) || (!Number.isFinite(price) || price < 0) || (typeof item.name !== 'string' || !item.name.trim())) {
            throw new Error(`Produto inválido no catálogo: ${JSON.stringify(item)}`);
        }

        const parsedStock = item.stock !== undefined ? Number(item.stock) : DEFAULT_STOCK;
        const stock = Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : DEFAULT_STOCK;

        return {
            id,
            name: item.name.trim(),
            description: typeof item.description === 'string' ? item.description : '',
            price,
            category: typeof item.category === 'string' ? item.category : '',
            image: typeof item.image === 'string' ? item.image : '',
            stock,
        };

    });
};


export const handler = async (
    event: CustomResourceEvent
): Promise<CustomResourceResult> => {
    const tableName = process.env.PRODUCTS_TABLE_NAME;
    if (!tableName) {
        throw new Error('Variável de ambiente PRODUCTS_TABLE_NAME não configurada.');
    }

    const physicalResourceId = `pedalhub-products-seed-${tableName}`;

    if (event.RequestType === 'Delete') {
        console.log('Evento Delete recebido: mantendo dados da tabela sem alterações.'

        );
        return {
            PhysicalResourceId: event.PhysicalResourceId ?? physicalResourceId,
        };
    }

    const products = loadCatalog();

    for (const product of products) {
        await docClient.send(
            new UpdateCommand({
                TableName: tableName,
                Key: { id: product.id },
                UpdateExpression:'SET #n = :name, description = :description, price = :price, category = :category, image = :image, stock = if_not_exists(stock, :defaultStock)',
                ExpressionAttributeNames: {
                    '#n': 'name',
                },
                ExpressionAttributeValues: {
                    ':name': product.name,
                    ':description': product.description,
                    ':price': product.price,
                    ':category': product.category,
                    ':image': product.image,
                    ':defaultStock': product.stock,
                },
            })
        );
    }


    console.log(`Seed automático concluído: ${products.length} produtos sincronizados em "${tableName}".`);

    return {
        PhysicalResourceId: physicalResourceId,
        Data: { seededCount: products.length },
    };
};



