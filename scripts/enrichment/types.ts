export interface CatalogProduct {
  id: number;
  name: string;
  category: string;
  description: string;
  price?: number;
  image?: string;
}

export interface BedrockProductInput {
  name: string;
  category: string;
  description: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PublicEnrichment {
  shortSummary: string;
  detailedDescription: string;
  highlights: string[];
  idealFor: string[];
  searchSynonyms: string[];
  faq: FaqItem[];
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface EnrichedProductRecord extends PublicEnrichment {
  id: number;
  sourceHash: string;
  updatedAt: string;
}

export interface EnrichedCatalogFile {
  generatedAt: string;
  modelId: string;
  items: EnrichedProductRecord[];
}