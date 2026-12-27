import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SITE_URL = (process.env.SITE_URL || 'https://d248kl1fcf06mh.cloudfront.net').replace(/\/+$/, '');
const DIST_INDEX_PATH = resolve('dist/index.html');

const PRODUCTS_PATH = resolve('public/data/products.json');
const ENRICHED_PRODUCTS_PATH = resolve('public/data/products-enriched.json');

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

const nonEmptyList = (value) =>
  Array.isArray(value) ? value.map(cleanText).filter(Boolean) : [];

const cleanFaq = (value) =>
  Array.isArray(value)
    ? value
      .map((item) => ({
        question: cleanText(item?.question),
        answer: cleanText(item?.answer),
      }))
      .filter((item) => item.question && item.answer)
    : [];

const loadEnrichedCatalog = () => {
  if (!existsSync(ENRICHED_PRODUCTS_PATH)) return new Map();

  try {
    const parsed = JSON.parse(readFileSync(ENRICHED_PRODUCTS_PATH, 'utf-8'));
    if (!Array.isArray(parsed?.items)) return new Map();

    const map = new Map();
    for (const item of parsed.items) {
      if (item && Number.isFinite(item.id)) {
        map.set(item.id, item);
      }
    }
    return map;
  } catch (error) {
    console.warn('[GEO] Falha ao ler products-enriched.json, seguindo sem enriquecimento:', error);
    return new Map();
  }
};

const KNOWN_BRANDS = ['Caloi', 'Oggi', 'Specialized', 'Rockbros', 'Marcio May', 'Shimano', 'Ducati'];

const slugify = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const escapeHtml = (text) =>
  String(text ?? '')
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;')
    .replace(/'/g, '&' + '#39;');

const formatCurrency = (value = 0) =>
  Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const normalizeSentence = (text) => {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

const toAbsoluteUrl = (pathOrUrl) => {
  const raw = String(pathOrUrl ?? '').trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return `${SITE_URL}${raw.startsWith('/') ? raw : `/${raw}`}`;
};

const inferBrand = (product) => {
  if (product.brand) return product.brand;
  const text = `${product.name ?? ''} ${product.description ?? ''}`.toLowerCase();
  return KNOWN_BRANDS.find((brand) => text.includes(brand.toLowerCase())) || 'PedalHub';
};

const safeJsonLd = (data) => JSON.stringify(data, null, 2).replace(/</g, '\\u003c');

const renderProductCard = (product) => {
  const name = escapeHtml(product.name);
  const description = escapeHtml(normalizeSentence(cleanText(product.enrichment?.shortSummary) || product.description));
  const category = escapeHtml(product.category || 'Geral');
  const image = escapeHtml(product.image || '');
  const safeId = escapeHtml(String(product.id));
  const href = `/produtos/${product.slug}.html`;

  return `
      <div class="col">
        <article class="card h-100 border-0 shadow-sm rounded-4 overflow-hidden bg-white">
          <div class="position-relative">
            <a href="${href}" class="d-block text-decoration-none">
              <img
                src="${image}"
                class="card-img-top product-card-img object-fit-cover"
                alt="${name}"
                loading="lazy"
                decoding="async"
                width="600"
                height="320"
              />
            </a>
            <span class="position-absolute top-0 start-0 m-3 badge bg-dark bg-opacity-75 text-warning border border-secondary border-opacity-50 rounded-pill px-2 py-1 small">
              ${category}
            </span>
          </div>

          <div class="card-body d-flex flex-column p-4">
            <h2 class="card-title fw-bold text-dark mb-2 fs-6">
              <a href="${href}" class="text-dark text-decoration-none">${name}</a>
            </h2>
            <p class="card-text text-secondary small flex-grow-1 mb-3">${description}</p>

            <div class="d-flex justify-content-between align-items-center mt-auto pt-3 border-top border-light-subtle gap-2">
              <div>
                <small class="text-secondary small-font-75 d-block">Preço</small>
                <span class="fs-5 fw-bold text-dark">${formatCurrency(product.price)}</span>
              </div>
              <div class="d-flex align-items-center gap-2">
                <a href="${href}" class="btn btn-outline-dark btn-sm rounded-pill px-3 py-2 fw-semibold">
                  Detalhes
                </a>
                <button
                  class="btn btn-warning text-dark fw-semibold rounded-pill px-3 py-2 btn-add-cart d-flex align-items-center gap-1 shadow-sm"
                  data-id="${safeId}"
                  type="button">
                  <i class="bi bi-cart-plus" aria-hidden="true"></i>
                  <span>Comprar</span>
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>`;
};

const buildItemListJsonLd = (products) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  '@id': `${SITE_URL}/#catalog`,
  name: 'Catálogo de Produtos PedalHub',
  numberOfItems: products.length,
  itemListElement: products.map((product, index) => {
    const productUrl = `${SITE_URL}/produtos/${product.slug}.html`;
    return {
      '@type': 'ListItem',
      position: index + 1,
      url: productUrl,
      item: {
        '@type': 'Product',
        name: product.name,
        description: normalizeSentence(cleanText(product.enrichment?.shortSummary) || product.description),
        sku: product.sku,
        category: product.category,
        brand: { '@type': 'Brand', name: product.brand },
        image: toAbsoluteUrl(product.image),
        url: productUrl,
        offers: {
          '@type': 'Offer',
          url: productUrl,
          priceCurrency: 'BRL',
          price: Number(product.price).toFixed(2),
          availability: 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@id': `${SITE_URL}/#store` },
        },
      },
    };
  }),
});

if (!existsSync(DIST_INDEX_PATH)) {
  console.error('Erro: dist/index.html não encontrado. Execute "npm run build" antes.');
  process.exit(1);
}

const rawProducts = JSON.parse(readFileSync(PRODUCTS_PATH, 'utf-8'));
const enrichedById = loadEnrichedCatalog();
const products = rawProducts.map((product) => ({
  ...product,
  slug: product.slug || slugify(product.name),
  brand: inferBrand(product),
  sku: product.sku || `PEDALHUB-${String(product.id).padStart(3, '0')}`,
  enrichment: enrichedById.get(Number(product.id)),
}));

console.log(`[GEO] Enriquecimento carregado: ${enrichedById.size} registro(s).`);


let indexHtml = readFileSync(DIST_INDEX_PATH, 'utf-8');

const gridRegex = /<section([^>]*id=["']products-grid["'][^>]*)>\s*<\/section>/i;
if (!gridRegex.test(indexHtml)) {
  console.error('Erro: <section id="products-grid"> vazio não encontrado em dist/index.html.');
  process.exit(1);
}


indexHtml = indexHtml.replace(gridRegex,(_, attrs) => `<section${attrs}>\n${products.map(renderProductCard).join('\n')}\n    </section>`);

const itemListTag = `  <script type="application/ld+json">\n${safeJsonLd(buildItemListJsonLd(products))}\n  </script>\n</head>`;
indexHtml = indexHtml.replace(/<\/head>/i, () => itemListTag);

writeFileSync(DIST_INDEX_PATH, indexHtml, 'utf-8');
console.log(`[GEO] Home pré-renderizada com ${products.length} produtos + JSON-LD ItemList.`);

const extractViteCssTag = (html) =>
  html.match(/<link\b[^>]*href=["']\.?\/assets\/[^"']+\.css["'][^>]*>/i)?.[0] || '';

const buildProductPageHtml = (product, viteCssTag) => {
  const productUrl = `${SITE_URL}/produtos/${product.slug}.html`;
  const imageUrl = toAbsoluteUrl(product.image);
  const enrichment = product.enrichment;
  const shortDescription = normalizeSentence(cleanText(enrichment?.shortSummary) || product.description);
  const detailedRaw = cleanText(enrichment?.detailedDescription) || product.description;
  const paragraphs = detailedRaw.split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const jsonLdDescription = normalizeSentence(
    detailedRaw.replace(/\s*\n+\s*/g, ' ').trim()
  );
  const highlights = nonEmptyList(enrichment?.highlights);
  const idealFor = nonEmptyList(enrichment?.idealFor);
  const faq = cleanFaq(enrichment?.faq);

  const graph = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: product.category, item: `${SITE_URL}/#products-grid` },
        { '@type': 'ListItem', position: 3, name: product.name, item: productUrl },
      ],
    },
    {
      '@type': 'Product',
      '@id': `${productUrl}#product`,
      name: product.name,
      description: jsonLdDescription,
      sku: product.sku,
      category: product.category,
      brand: { '@type': 'Brand', name: product.brand },
      image: [imageUrl],
      url: productUrl,
      offers: {
        '@type': 'Offer',
        url: productUrl,
        priceCurrency: 'BRL',
        price: Number(product.price).toFixed(2),
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: { '@type': 'Store', '@id': `${SITE_URL}/#store`, name: 'PedalHub', url: `${SITE_URL}/` },
      },
    },
  ];

  if (faq.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faq.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    });
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': graph,
  };

  const descriptionHtml = paragraphs
    .map(
      (paragraph) =>
        `<p class="text-secondary mb-2">${escapeHtml(normalizeSentence(paragraph))}</p>`
    )
    .join('\n          ');

  const highlightsHtml = highlights.length
    ? `
          <h2 class="h5 fw-bold text-dark mt-4 mb-2">Destaques</h2>
          <ul class="text-secondary mb-0 ps-3">
            ${highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n            ')}
          </ul>`
    : '';

  const idealForHtml = idealFor.length
    ? `
          <h2 class="h6 fw-bold text-dark mt-4 mb-2">Ideal para</h2>
          <div class="d-flex flex-wrap gap-2">
            ${idealFor
      .map(
        (item) =>
          `<span class="badge bg-light text-dark border rounded-pill px-3 py-2 fw-normal">${escapeHtml(item)}</span>`
      )
      .join('\n            ')}
          </div>`
    : '';

  const faqHtml = faq.length
    ? `
      <section class="mt-4 pt-4 border-top">
        <h2 class="h5 fw-bold text-dark mb-3">Perguntas frequentes</h2>
        ${faq
      .map(
        ({ question, answer }) => `
        <details class="border rounded-3 p-3 mb-2 bg-light">
          <summary class="fw-semibold text-dark">${escapeHtml(question)}</summary>
          <p class="text-secondary small mb-0 mt-2">${escapeHtml(answer)}</p>
        </details>`
      )
      .join('')}
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(product.name)} | PedalHub</title>
  <meta name="description" content="${escapeHtml(shortDescription)}" />
  <link rel="canonical" href="${escapeHtml(productUrl)}" />

  <meta property="og:type" content="product" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:site_name" content="PedalHub" />
  <meta property="og:title" content="${escapeHtml(product.name)} | PedalHub" />
  <meta property="og:description" content="${escapeHtml(shortDescription)}" />  <meta property="og:url" content="${escapeHtml(productUrl)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:alt" content="${escapeHtml(product.name)}" />
  <meta property="product:price:amount" content="${Number(product.price).toFixed(2)}" />
  <meta property="product:price:currency" content="BRL" />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(product.name)} | PedalHub" />
  <meta name="twitter:description" content="${escapeHtml(shortDescription)}" />  
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />

  <script type="application/ld+json">
  ${safeJsonLd(jsonLd)}
  </script>

  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" crossorigin="anonymous" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" crossorigin="anonymous" />
  ${viteCssTag}
  <link rel="icon" href="/images/icons/favicon.webp" type="image/webp" />
</head>

<body class="bg-light d-flex flex-column min-vh-100">

  <main class="container flex-grow-1 py-4 py-md-5">
    <nav aria-label="Breadcrumb" class="mb-4">
      <ol class="breadcrumb small mb-0">
        <li class="breadcrumb-item"><a href="/" class="text-decoration-none">Início</a></li>
        <li class="breadcrumb-item"><a href="/#products-grid" class="text-decoration-none">${escapeHtml(product.category)}</a></li>
        <li class="breadcrumb-item active" aria-current="page">${escapeHtml(product.name)}</li>
      </ol>
    </nav>

    <article class="card border-0 shadow-sm rounded-4 bg-white p-3 p-md-5">
      <div class="row g-4 align-items-start">
        <div class="col-12 col-lg-6">
          <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" class="img-fluid rounded-4 w-100 object-fit-cover border" width="800" height="600" />
        </div>
        <div class="col-12 col-lg-6">
          <div class="d-flex gap-2 mb-2">
            <span class="badge bg-dark text-warning rounded-pill px-3 py-2">${escapeHtml(product.category)}</span>
            <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-2">Em estoque</span>
          </div>
          <h1 class="h2 fw-bold text-dark mb-2">${escapeHtml(product.name)}</h1>
          <p class="small text-secondary mb-3">
            Marca: <strong class="text-dark">${escapeHtml(product.brand)}</strong> •
            SKU: <span class="font-monospace">${escapeHtml(product.sku)}</span>
          </p>
          <div class="p-3 rounded-4 bg-light border mb-4">
            <div class="small text-secondary">À vista no PIX ou em até 12x sem juros</div>
            <div class="display-6 fw-bold text-dark">${formatCurrency(product.price)}</div>
          </div>
          <h2 class="h5 fw-bold text-dark mb-2">Descrição</h2>
          <div class="mb-3">${descriptionHtml}
          </div>
          ${highlightsHtml}
          ${idealForHtml}
          <a href="/#products-grid" class="btn btn-warning text-dark fw-bold rounded-pill px-4 py-2 shadow-sm mt-4">
            <i class="bi bi-cart-plus me-1" aria-hidden="true"></i>Comprar na loja
          </a>
        </div>
      </div>
      ${faqHtml}
    </article>
  </main>

  <footer class="bg-dark text-light py-4 mt-5">
    <div class="container d-flex justify-content-between small text-secondary">
      <span>© 2026 PedalHub</span>
      <a href="/" class="text-warning text-decoration-none">Página inicial</a>
    </div>
  </footer>
</body>
</html>`;
};

const viteCssTag = extractViteCssTag(indexHtml);
const productsDir = resolve('dist/produtos');
mkdirSync(productsDir, { recursive: true });

for (const product of products) {
  writeFileSync(resolve(productsDir, `${product.slug}.html`), buildProductPageHtml(product, viteCssTag), 'utf-8');
}

console.log(`[GEO] ${products.length} páginas geradas em dist/produtos/.`);

const escapeXml = (text) =>
  String(text ?? '')
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;')
    .replace(/'/g, '&' + 'apos;');

// 1. Garante a diretiva Sitemap no dist/robots.txt preservando as regras do public/robots.txt
const robotsSource = resolve('public/robots.txt');
let robotsTxt = existsSync(robotsSource)
  ? readFileSync(robotsSource, 'utf-8').trimEnd()
  : 'User-agent: *\nAllow: /\nDisallow: /api/';

if (!/^Sitemap:/im.test(robotsTxt)) {
  robotsTxt += `\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
} else {
  robotsTxt += '\n';
}
writeFileSync(resolve('dist/robots.txt'), robotsTxt, 'utf-8');

// 2. Gera dist/sitemap.xml com home
const today = new Date().toISOString().split('T')[0];
const sitemapEntries = [
  { loc: `${SITE_URL}/`, changefreq: 'weekly', priority: '1.0' },
  ...(existsSync(resolve('dist/como-fiz.html'))
    ? [{ loc: `${SITE_URL}/como-fiz.html`, changefreq: 'monthly', priority: '0.5' }]
    : []),
  ...products.map((product) => ({
    loc: `${SITE_URL}/produtos/${product.slug}.html`,
    changefreq: 'weekly',
    priority: '0.9',
  })),
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n')}
</urlset>
`;
writeFileSync(resolve('dist/sitemap.xml'), sitemapXml, 'utf-8');

// 3. Gera dist/llms.txt em Markdown limpo para os agentes de IA
const byCategory = new Map();
for (const product of products) {
  const list = byCategory.get(product.category) || [];
  list.push(product);
  byCategory.set(product.category, list);
}

const catalogMarkdown = [...byCategory.entries()]
  .map(([category, items]) => {
    const lines = items.map((item) => {
      const summary = normalizeSentence(
        cleanText(item.enrichment?.shortSummary) || item.description
      );
      const highlights = nonEmptyList(item.enrichment?.highlights);
      const faq = cleanFaq(item.enrichment?.faq);
      const extra = [];

      if (highlights.length > 0) {
        extra.push(`  - Destaques: ${highlights.join('; ')}`);
      }
      for (const { question, answer } of faq) {
        extra.push(`  - ${question} ${answer}`);
      }

      const base = `- [${item.name}](${SITE_URL}/produtos/${item.slug}.html) — ${formatCurrency(item.price)} (Marca: ${item.brand}, SKU: ${item.sku}): ${summary}`;
      return extra.length > 0 ? `${base}\n${extra.join('\n')}` : base;
    });
    return `### ${category}\n${lines.join('\n')}`;
  })
  .join('\n\n');

const llmsTxt = `# PedalHub

> E-commerce brasileiro de bicicletas de alta performance, acessórios essenciais e vestuário técnico para ciclismo.

## Informações da Loja
- Site oficial: ${SITE_URL}/
- Sitemap: ${SITE_URL}/sitemap.xml
- Moeda: BRL (Real Brasileiro)
- Pagamento: PIX (aprovação imediata) ou Cartão de Crédito em até 12x sem juros
- Envio: Todo o Brasil com embalagem reforçada e seguro anti-impacto
- Diferenciais: Bikes enviadas pré-montadas e revisadas; peças 100% originais; até 30 dias para troca e devolução

## Catálogo de Produtos

${catalogMarkdown}
`;
writeFileSync(resolve('dist/llms.txt'), llmsTxt, 'utf-8');

console.log('[GEO] Gerados dist/robots.txt, dist/sitemap.xml e dist/llms.txt.');