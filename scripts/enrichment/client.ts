import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { MODEL_ID, MODEL_MAX_TOKENS, MODEL_TEMPERATURE, SYSTEM_PROMPT } from "./prompt.ts";
import type { BedrockProductInput, CatalogProduct, FaqItem, PublicEnrichment, TokenUsage} from "./types.ts";

export interface EnrichProductResult {
  publicContent: PublicEnrichment;
  usage: TokenUsage;
}

const bedrockClient = new BedrockRuntimeClient({});

function stripMarkdownFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function asStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`Campo "${field}" inválido na resposta do modelo.`);
  }
  return value.map((item) => item.trim()).filter(Boolean);
}

function validateAndNormalize(parsed: unknown): PublicEnrichment {
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Resposta do modelo não é um objeto JSON.");
  }

  const obj = parsed as Record<string, unknown>;

  if (typeof obj.shortSummary !== "string" || !obj.shortSummary.trim()) {
    throw new Error('Campo "shortSummary" ausente ou inválido.');
  }

  if (typeof obj.detailedDescription !== "string" || !obj.detailedDescription.trim()) {
    throw new Error('Campo "detailedDescription" ausente ou inválido.');
  }

  if (!Array.isArray(obj.faq)) {
    throw new Error('Campo "faq" inválido na resposta do modelo.');
  }

  const faq: FaqItem[] = obj.faq
    .filter(
      (item): item is FaqItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as FaqItem).question === "string" &&
        typeof (item as FaqItem).answer === "string",
    )
    .map((item) => ({
      question: item.question.trim(),
      answer: item.answer.trim(),
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 2);

  const searchSynonyms = [
    ...new Set(
      asStringArray(obj.searchSynonyms, "searchSynonyms").map((term) =>
        term.toLowerCase(),
      ),
    ),
  ].slice(0, 6);

  return {
    shortSummary: obj.shortSummary.trim().slice(0, 160),
    detailedDescription: obj.detailedDescription
      .replace(/[ \t]*\n\n[ \t]*/g, "\n\n")
      .trim(),
    highlights: asStringArray(obj.highlights, "highlights").slice(0, 3),
    idealFor: asStringArray(obj.idealFor, "idealFor").slice(0, 3),
    searchSynonyms,
    faq,
  };
}

export async function enrichProduct(
  product: CatalogProduct,
): Promise<EnrichProductResult> {
  const payload: BedrockProductInput = {
    name: product.name,
    category: product.category,
    description: product.description,
  };

  const command = new ConverseCommand({
    modelId: MODEL_ID,
    system: [{ text: SYSTEM_PROMPT }],
    messages: [
      {
        role: "user",
        content: [{ text: JSON.stringify(payload) }],
      },
    ],
    inferenceConfig: {
      temperature: MODEL_TEMPERATURE,
      maxTokens: MODEL_MAX_TOKENS,
    },
  });

  const response = await bedrockClient.send(command);

  const textBlock = response.output?.message?.content?.find((block) => "text" in block && typeof block.text === "string");

  if (!textBlock?.text) {
    throw new Error(`Resposta vazia do Bedrock para o produto ID ${product.id}.`);
  }

  const cleaned = stripMarkdownFences(textBlock.text);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (error) {
    throw new Error(`JSON inválido retornado para o produto ID ${product.id}: ${(error as Error).message}\nSaída bruta:\n${textBlock.text}`);
  }

  const publicContent = validateAndNormalize(parsed);

  return {
    publicContent,
    usage: {
      inputTokens: response.usage?.inputTokens ?? 0,
      outputTokens: response.usage?.outputTokens ?? 0,
      totalTokens: response.usage?.totalTokens ?? 0,
    },
  };
}