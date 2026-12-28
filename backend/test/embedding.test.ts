import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { clearEmbeddingsCache, DEFAULT_EMBEDDING_MODEL_ID, embedQuery, EXPECTED_EMBEDDING_DIMENSIONS, loadEmbeddings } from '../lambda/shared/embeddings';

const makeVector = (fill = 0.1): number[] =>
    new Array<number>(EXPECTED_EMBEDDING_DIMENSIONS).fill(fill);

const makeBedrockResponse = (payload: unknown) => ({
    body: new TextEncoder().encode(JSON.stringify(payload)),
});

describe('Embeddings shared helpers (embeddings.ts)', () => {
    let tempDir: string;
    let fileCounter = 0;

    const writeTempJson = (content: unknown): string => {
        const filePath = path.join(tempDir, `embeddings-${fileCounter++}.json`);
        fs.writeFileSync(filePath, JSON.stringify(content), 'utf-8');
        return filePath;
    };

    beforeAll(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pedalhub-embeddings-'));
    });

    afterEach(() => {
        clearEmbeddingsCache();
    });

    afterAll(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    describe('loadEmbeddings & clearEmbeddingsCache', () => {
        it('carrega entradas válidas com e sem campos lexicais e reutiliza a cache até ser limpa', () => {
            const validVector = makeVector(0.25);
            const filePath = writeTempJson([
                {
                    id: 1,
                    vector: validVector,
                    lexicalPrimary: 'Bicicleta Caloi Explorer Pro 29',
                    lexicalSecondary: 'trilha shimano deore',
                },
                {
                    id: 2,
                    vector: validVector,
                },
            ]);

            const firstLoad = loadEmbeddings(filePath);
            expect(firstLoad).toHaveLength(2);
            expect(firstLoad[0].id).toBe(1);
            expect(firstLoad[1].lexicalPrimary).toBeUndefined();

            // Substitui o ficheiro em disco: sem limpar a cache, deve devolver a mesma referência
            fs.writeFileSync(
                filePath,
                JSON.stringify([{ id: 99, vector: validVector }]),
                'utf-8'
            );

            const cachedLoad = loadEmbeddings(filePath);
            expect(cachedLoad).toBe(firstLoad);
            expect(cachedLoad).toHaveLength(2);

            clearEmbeddingsCache();

            const reloaded = loadEmbeddings(filePath);
            expect(reloaded).not.toBe(firstLoad);
            expect(reloaded).toHaveLength(1);
            expect(reloaded[0].id).toBe(99);
        });

        it('rejeita ficheiro que não seja um array JSON', () => {
            const filePath = writeTempJson({ items: [] });

            expect(() => loadEmbeddings(filePath)).toThrow(
                'Arquivo de embeddings inválido.'
            );
        });

        it.each([
            ['item null', [null]],
            ['id não numérico', [{ id: '1', vector: makeVector() }]],
            ['vetor que não é array', [{ id: 1, vector: 'invalido' }]],
            ['vetor com dimensão incorreta', [{ id: 1, vector: [0.1, 0.2, 0.3] }]],
            [
                'vetor com elemento não numérico',
                [{ id: 1, vector: [...makeVector().slice(0, -1), 'x'] }],
            ],
            [
                'lexicalPrimary não string',
                [{ id: 1, vector: makeVector(), lexicalPrimary: 123 }],
            ],
            [
                'lexicalSecondary null',
                [{ id: 1, vector: makeVector(), lexicalSecondary: null }],
            ],
        ])('rejeita entrada inválida (%s)', (_label, payload) => {
            const filePath = writeTempJson(payload);

            expect(() => loadEmbeddings(filePath)).toThrow(
                `Entrada de embedding inválida: esperado id numérico, vetor com ${EXPECTED_EMBEDDING_DIMENSIONS} dimensões e campos lexicais opcionais como string.`
            );
        });

        it('carrega corretamente o ficheiro real backend/data/product-embeddings.json', () => {
            const realPath = path.join(__dirname, '../data/product-embeddings.json');
            const embeddings = loadEmbeddings(realPath);

            expect(embeddings).toHaveLength(9);
            for (const item of embeddings) {
                expect(item.vector).toHaveLength(EXPECTED_EMBEDDING_DIMENSIONS);
            }
        });
    });

    describe('embedQuery', () => {
        it('envia o payload Cohere com o modelo padrão e devolve o vetor de 1024 dimensões', async () => {
            const expectedVector = makeVector(0.5);
            const mockSend = jest.fn(async (command: unknown) => {
                expect(command).toBeInstanceOf(InvokeModelCommand);
                const invokeCommand = command as InvokeModelCommand;
                expect(invokeCommand.input.modelId).toBe(DEFAULT_EMBEDDING_MODEL_ID);
                expect(invokeCommand.input.contentType).toBe('application/json');
                expect(invokeCommand.input.accept).toBe('application/json');
                expect(JSON.parse(invokeCommand.input.body as string)).toEqual({
                    texts: ['farol para pedalar à noite'],
                    input_type: 'search_query',
                    truncate: 'END',
                });

                return makeBedrockResponse({ embeddings: [expectedVector] });
            });

            const client = { send: mockSend } as unknown as BedrockRuntimeClient;
            const vector = await embedQuery(client, 'farol para pedalar à noite');

            expect(vector).toEqual(expectedVector);
            expect(mockSend).toHaveBeenCalledTimes(1);
        });

        it('aceita outro modelId compatível com cohere.embed-', async () => {
            const expectedVector = makeVector(0.2);
            const mockSend = jest.fn(async (command: unknown) => {
                expect((command as InvokeModelCommand).input.modelId).toBe(
                    'cohere.embed-english-v3'
                );
                return makeBedrockResponse({ embeddings: [expectedVector] });
            });

            const client = { send: mockSend } as unknown as BedrockRuntimeClient;
            const vector = await embedQuery(
                client,
                'mountain bike',
                'cohere.embed-english-v3'
            );

            expect(vector).toEqual(expectedVector);
        });

        it('rejeita EMBEDDING_MODEL_ID incompatível sem chamar o Bedrock', async () => {
            const mockSend = jest.fn();
            const client = { send: mockSend } as unknown as BedrockRuntimeClient;

            await expect(
                embedQuery(client, 'bicicleta', 'amazon.titan-embed-text-v2:0')
            ).rejects.toThrow(
                `EMBEDDING_MODEL_ID incompatível com o payload Cohere: "amazon.titan-embed-text-v2:0". Use "${DEFAULT_EMBEDDING_MODEL_ID}".`
            );

            expect(mockSend).not.toHaveBeenCalled();
        });

        it.each([
            ['embeddings ausente', {}],
            ['embeddings vazio', { embeddings: [] }],
            ['mais de um embedding', { embeddings: [makeVector(), makeVector()] }],
        ])('rejeita resposta inválida do Bedrock (%s)', async (_label, responsePayload) => {
            const mockSend = jest.fn(async () => makeBedrockResponse(responsePayload));
            const client = { send: mockSend } as unknown as BedrockRuntimeClient;

            await expect(embedQuery(client, 'capacete')).rejects.toThrow(
                'Resposta de embedding inválida do Bedrock.'
            );
        });

        it.each([
            ['dimensão diferente de 1024', [0.1, 0.2]],
            ['elemento não numérico', [...makeVector().slice(0, -1), 'invalido']],
        ])('rejeita vetor devolvido inválido (%s)', async (_label, invalidVector) => {
            const mockSend = jest.fn(async () =>
                makeBedrockResponse({ embeddings: [invalidVector] })
            );
            const client = { send: mockSend } as unknown as BedrockRuntimeClient;

            await expect(embedQuery(client, 'bomba de ar')).rejects.toThrow(
                `Dimensão de embedding inesperada: esperado ${EXPECTED_EMBEDDING_DIMENSIONS} dimensões.`
            );
        });
    });
});