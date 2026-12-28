import { cosineSimilarity, normalizeSearchText, rankProducts, type ProductEmbedding } from '../lambda/shared/vector-search';

const UNIT_X = [1, 0, 0];

const vectorWithSimilarity = (similarity: number): number[] => [
  similarity,
  Math.sqrt(1 - similarity * similarity),
  0,
];

describe('normalizeSearchText', () => {
  it('converte para minúsculas, remove acentos e limpa pontuação', () => {
    expect(normalizeSearchText('Óculos de Ciclismo — UV400!')).toBe(
      'oculos de ciclismo uv400'
    );
    expect(normalizeSearchText('  Trilha   Rápida\n')).toBe('trilha rapida');
    expect(normalizeSearchText('   ')).toBe('');
  });
});

describe('cosineSimilarity', () => {
  it('calcula corretamente vetores idênticos, ortogonais e opostos', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 5);
    expect(cosineSimilarity(vectorWithSimilarity(0.4), UNIT_X)).toBeCloseTo(0.4, 5);
  });

  it('retorna 0 para vetores vazios, tamanhos diferentes ou norma zero', () => {
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });
});

describe('rankProducts', () => {
  it('mantém ordenação vetorial pura e defaults (limit 5, minScore 0.25) sem query', () => {
    const index: ProductEmbedding[] = [
      { id: 1, vector: vectorWithSimilarity(0.28) },
      { id: 2, vector: vectorWithSimilarity(0.9) },
      { id: 3, vector: vectorWithSimilarity(0.2) },
      { id: 4, vector: vectorWithSimilarity(0.6) },
      { id: 5, vector: vectorWithSimilarity(1.0) },
      { id: 6, vector: vectorWithSimilarity(0.8) },
      { id: 7, vector: vectorWithSimilarity(0.3) },
    ];

    const ranked = rankProducts(UNIT_X, index);

    expect(ranked.map((item) => item.id)).toEqual([5, 2, 6, 4, 7]);
  });

  it('resgata termos em lexicalSecondary abaixo de 0.42 e aceita plural simples', () => {
    const index: ProductEmbedding[] = [
      {
        id: 1,
        vector: vectorWithSimilarity(0.4),
        lexicalPrimary: 'bicicleta caloi explorer pro 29 bicicletas',
        lexicalSecondary: 'pedal trilha bicicleta',
      },
      {
        id: 8,
        vector: vectorWithSimilarity(0.41),
        lexicalPrimary: 'oculos ciclismo shimano',
        lexicalSecondary: 'ciclismo oculos solar',
      },
    ];

    for (const query of ['trilha', 'trilhas']) {
      const ranked = rankProducts(UNIT_X, index, { minScore: 0.42, query });
      expect(ranked).toHaveLength(1);
      expect(ranked[0].id).toBe(1);
      expect(ranked[0].score).toBeCloseTo(0.46, 5);
    }
  });

  it('aplica bônus primário (+0.12) à frente do secundário (+0.06) sem somar em dobro e ignora acento', () => {
    const index: ProductEmbedding[] = [
      {
        id: 8,
        vector: vectorWithSimilarity(0.4),
        lexicalPrimary: 'oculos ciclismo shimano',
        lexicalSecondary: 'oculos bike',
      },
      {
        id: 10,
        vector: vectorWithSimilarity(0.4),
        lexicalPrimary: 'kit acessorio',
        lexicalSecondary: 'oculos bike',
      },
    ];

    const ranked = rankProducts(UNIT_X, index, { minScore: 0.42, query: 'Óculos' });

    expect(ranked.map((item) => item.id)).toEqual([8, 10]);
    expect(ranked[0].score).toBeCloseTo(0.52, 5);
    expect(ranked[1].score).toBeCloseTo(0.46, 5);
  });

  it('ignora stopwords ao calcular a fração do bônus lexical', () => {
    const index: ProductEmbedding[] = [
      {
        id: 1,
        vector: vectorWithSimilarity(0.4),
        lexicalPrimary: 'bicicleta caloi',
        lexicalSecondary: 'trilha',
      },
    ];

    const ranked = rankProducts(UNIT_X, index, {
      minScore: 0.42,
      query: 'quero começar uma trilha',
    });

    expect(ranked).toHaveLength(1);
    expect(ranked[0].id).toBe(1);
    expect(ranked[0].score).toBeCloseTo(0.43, 5);
  });

  it('não aplica bônus para termos fora do catálogo nem quando há só stopwords', () => {
    const index: ProductEmbedding[] = [
      {
        id: 1,
        vector: vectorWithSimilarity(0.35),
        lexicalPrimary: 'bicicleta caloi',
        lexicalSecondary: 'trilha',
      },
    ];

    expect(
      rankProducts(UNIT_X, index, { minScore: 0.42, query: 'prancha de surf' })
    ).toEqual([]);
    expect(
      rankProducts(UNIT_X, index, { minScore: 0.42, query: 'de para com' })
    ).toEqual([]);
  });

  it('limita o score final a 1 quando o bônus ultrapassa 1', () => {
    const index: ProductEmbedding[] = [
      {
        id: 4,
        vector: vectorWithSimilarity(0.95),
        lexicalPrimary: 'farol rockbros',
      },
    ];

    const ranked = rankProducts(UNIT_X, index, { minScore: 0.42, query: 'farol' });

    expect(ranked).toHaveLength(1);
    expect(ranked[0].score).toBe(1);
  });

  it('mantém compatibilidade com entradas sem campos lexicais mesmo passando query', () => {
    const index: ProductEmbedding[] = [
      { id: 1, vector: vectorWithSimilarity(0.5) },
      { id: 2, vector: vectorWithSimilarity(0.3) },
    ];

    const ranked = rankProducts(UNIT_X, index, { minScore: 0.42, query: 'trilha' });

    expect(ranked).toHaveLength(1);
    expect(ranked[0].id).toBe(1);
    expect(ranked[0].score).toBeCloseTo(0.5, 5);
  });
});