import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { enrichProduct } from "./client.ts";
import { MODEL_ID, SYSTEM_PROMPT } from "./prompt.ts";
import type { CatalogProduct, EnrichedCatalogFile, EnrichedProductRecord, TokenUsage } from "./types.ts";

const INPUT_PATH = resolve(process.cwd(), "public/data/products.json");
const OUTPUT_PATH = resolve(process.cwd(), "public/data/products-enriched.json");
const MAX_ATTEMPTS = 2;
const DELAY_BETWEEN_CALLS_MS = 300;

function sleep(ms: number): Promise<void> {
    return new Promise((res) => setTimeout(res, ms));
}

function computeSourceHash(product: CatalogProduct): string {
    return createHash("sha256")
        .update(
            JSON.stringify({
                modelId: MODEL_ID,
                prompt: SYSTEM_PROMPT,
                name: product.name,
                category: product.category,
                description: product.description,
            }),
        )
        .digest("hex")
        .slice(0, 16);
}

async function loadExistingRecords(): Promise<Map<number, EnrichedProductRecord>> {
    try {
        const raw = await readFile(OUTPUT_PATH, "utf-8");
        const parsed = JSON.parse(raw) as Partial<EnrichedCatalogFile>;
        const map = new Map<number, EnrichedProductRecord>();

        if (Array.isArray(parsed.items)) {
            for (const item of parsed.items) {
                if (item && typeof item.id === "number") {
                    map.set(item.id, item);
                }
            }
        }

        return map;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return new Map();
        }
        throw error;
    }
}

async function enrichWithRetry(product: CatalogProduct) {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            return await enrichProduct(product);
        } catch (error) {
            lastError = error;
            if (attempt < MAX_ATTEMPTS) {
                console.warn(`[AVISO] Tentativa ${attempt} falhou no produto ${product.id}, tentando novamente...`, error);
                await sleep(1000);
            }
        }
    }

    throw lastError;
}

async function main(): Promise<void> {
    const force = process.argv.includes("--force");
    const rawProducts = await readFile(INPUT_PATH, "utf-8");
    const products = JSON.parse(rawProducts) as CatalogProduct[];
    const existingMap = force ? new Map<number, EnrichedProductRecord>() : await loadExistingRecords();

    const results: EnrichedProductRecord[] = [];
    const failures: Array<{ id: number; name: string; message: string }> = [];
    const totalUsage: TokenUsage = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
    };

    let generatedCount = 0;
    let cachedCount = 0;

    console.log(`\nIniciando enriquecimento de ${products.length} produtos (modelo: ${MODEL_ID}${force ? ", modo --force" : ""})...\n`);

    for (const [index, product] of products.entries()) {
        const progress = `[${index + 1}/${products.length}]`;
        const sourceHash = computeSourceHash(product);
        const cached = existingMap.get(product.id);

        if (cached && cached.sourceHash === sourceHash) {
            results.push(cached);
            cachedCount++;
            console.log(`${progress} [CACHE] ID ${product.id} ${product.name} - sem alterações (0 tokens)`);
            continue;
        }

        try {
            const { publicContent, usage } = await enrichWithRetry(product);

            results.push({
                id: product.id,
                sourceHash,
                updatedAt: new Date().toISOString(),
                ...publicContent,
            });

            totalUsage.inputTokens += usage.inputTokens;
            totalUsage.outputTokens += usage.outputTokens;
            totalUsage.totalTokens += usage.totalTokens;
            generatedCount++;

            console.log(`${progress} [OK] ID ${product.id} ${product.name} (${usage.totalTokens} tokens)`);

            if (index < products.length - 1) {
                await sleep(DELAY_BETWEEN_CALLS_MS);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push({ id: product.id, name: product.name, message });
            console.error(`${progress} [ERRO] ID ${product.id} ${product.name}: ${message}`);

            if (cached) {
                results.push(cached);
            }
        }
    }

    const output: EnrichedCatalogFile = {
        generatedAt: new Date().toISOString(),
        modelId: MODEL_ID,
        items: results,
    };

    await mkdir(dirname(OUTPUT_PATH), { recursive: true });
    await writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, "utf-8");

    console.log("\n=== Resumo ===");
    console.log(`Gerados agora: ${generatedCount}`);
    console.log(`Reaproveitados do cache: ${cachedCount}`);
    console.log(`Falhas: ${failures.length}`);
    console.log("Tokens consumidos:", totalUsage);
    console.log("Arquivo salvo em: public/data/products-enriched.json");

    if (failures.length > 0) {
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error("Erro fatal no enriquecimento:", error);
    process.exitCode = 1;
});