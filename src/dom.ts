import type { CartItem, Order, Product } from './types';

const FALLBACK_IMAGE = 'https://placehold.co/600x400?text=Sem+Foto';

// Utilitário para escapar HTML e evitar quebra de atributos ou XSS
const HTML_ENTITIES: Record<string, string> = {
  '&': '&' + 'amp;',
  '<': '&' + 'lt;',
  '>': '&' + 'gt;',
  '"': '&' + 'quot;',
  "'": '&' + '#39;',
};

export const escapeHtml = (text: string): string =>
  String(text ?? '').replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);

// Aceita apenas os caminhos relativos ou URLs http(s), sempre escapando para atributos HTML
const sanitizeImageUrl = (url?: string, fallback: string = FALLBACK_IMAGE): string => {
  const candidate = typeof url === 'string' ? url.trim() : '';
  const isValid =
    candidate.startsWith('/') ||
    candidate.startsWith('http://') ||
    candidate.startsWith('https://');
  return escapeHtml(isValid ? candidate : fallback);
};

// Utilitário para formatar moeda com segurança
export const formatCurrency = (value: number = 0): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  return safeValue.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

const slugify = (text: string): string =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// Renderiza a lista de produtos no grid principal
export const renderProducts = (products: Product[]): void => {
  const grid = document.getElementById('products-grid');
  const emptyState = document.getElementById('empty-state');

  if (!grid) return;

  if (!products || products.length === 0) {
    grid.innerHTML = '';
    emptyState?.classList.remove('d-none');
    return;
  }

  emptyState?.classList.add('d-none');

  grid.innerHTML = products
    .map((product) => {
      const price = product.price ?? 0;
      const name = escapeHtml(product.name);
      const description = escapeHtml(product.enrichment?.shortSummary?.trim() || product.description || ''); 
      const category = escapeHtml(product.category || 'Geral');
      const image = sanitizeImageUrl(product.image);
      const safeProductId = escapeHtml(String(product.id));
      const productHref = `/produtos/${slugify(product.name)}.html`;

      return `
      <div class="col">
        <article class="card h-100 border-0 shadow-sm rounded-4 overflow-hidden bg-white">
          <div class="position-relative">
            <a href="${productHref}" class="d-block text-decoration-none">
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
              <a href="${productHref}" class="text-dark text-decoration-none">${name}</a>
            </h2>
            <p class="card-text text-secondary small flex-grow-1 mb-3">${description}</p>

            <div class="d-flex justify-content-between align-items-center mt-auto pt-3 border-top border-light-subtle gap-2">
              <div>
                <small class="text-secondary small-font-75 d-block">Preço</small>
                <span class="fs-5 fw-bold text-dark">${formatCurrency(price)}</span>
              </div>
              <div class="d-flex align-items-center gap-2">
                <a
                  href="${productHref}"
                  class="btn btn-outline-dark btn-sm rounded-pill px-3 py-2 fw-semibold"
                >
                  Detalhes
                </a>
                <button
                  class="btn btn-warning text-dark fw-semibold rounded-pill px-3 py-2 btn-add-cart d-flex align-items-center gap-1 shadow-sm"
                  data-id="${safeProductId}"
                  type="button"
                >
                  <i class="bi bi-cart-plus" aria-hidden="true"></i>
                  <span>Comprar</span>
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
      `;





    })
    .join('');
};

export const renderCart = (cart: CartItem[]): void => {
  const cartItemsContainer = document.getElementById('cart-items');
  const cartTotalElement = document.getElementById('cart-total');
  const cartCountElement = document.getElementById('cart-count');
  const btnCheckout = document.getElementById('btn-checkout') as HTMLButtonElement | null;
  const modalCheckoutTotal = document.getElementById('modal-checkout-total');

  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const formattedTotal = formatCurrency(totalPrice);

  // 1. Atualiza o badge no cabeçalho
  if (cartCountElement) {
    cartCountElement.textContent = totalCount.toString();
    cartCountElement.classList.toggle('d-none', totalCount === 0);
  }

  // 2. Atualiza os totais no offcanvas e no modal
  if (cartTotalElement) cartTotalElement.textContent = formattedTotal;
  if (modalCheckoutTotal) modalCheckoutTotal.textContent = formattedTotal;

  // 3. Bloqueia o botão se o carrinho estiver vazio
  if (btnCheckout) {
    btnCheckout.disabled = cart.length === 0;
  }

  if (!cartItemsContainer) return;

  // 4. Estado vazio
  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `
      <div class="cart-empty-message text-center py-5 text-muted">
        <i class="bi bi-cart-x fs-1 d-block mb-2 text-secondary" aria-hidden="true"></i>
        Seu carrinho está vazio
      </div>
    `;
    return;
  }

  // 5. Renderização dos itens
  cartItemsContainer.innerHTML = cart
    .map(({ product, quantity }) => {
      const name = escapeHtml(product.name);
      const image = sanitizeImageUrl(product.image);
      const safeProductId = escapeHtml(String(product.id));

      return `
      <div class="card mb-3 border-0 bg-light w-100">
        <div class="card-body p-2 d-flex align-items-center gap-2">
          <img
            src="${image}"
            alt="${name}"
            class="cart-item-thumb rounded object-fit-cover flex-shrink-0"
            width="50"
            height="50"
            decoding="async"
          >

          <div class="flex-grow-1 min-w-0 overflow-hidden">
            <div class="mb-0 text-truncate small fw-bold" title="${name}">${name}</div>
            <span class="text-muted small">${formatCurrency(product.price)}</span>

            <div class="d-flex align-items-center gap-2 mt-1">
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm px-2 py-0"
                data-action="decrease"
                data-id="${safeProductId}"
                aria-label="Diminuir quantidade de ${name}"
              >-</button>
              <span class="small fw-bold px-1">${quantity}</span>
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm px-2 py-0"
                data-action="increase"
                data-id="${safeProductId}"
                aria-label="Aumentar quantidade de ${name}"
              >+</button>
            </div>
          </div>

          <button
            type="button"
            class="btn btn-link text-danger p-1 flex-shrink-0 ms-auto"
            data-action="remove"
            data-id="${safeProductId}"
            title="Remover item"
            aria-label="Remover ${name} do carrinho"
          >
            <i class="bi bi-trash fs-5 pe-none" aria-hidden="true"></i>
          </button>
        </div>
      </div>
    `;
    })
    .join('');
};

const formatOrderDate = (isoDate?: string): string => {
  if (!isoDate) return 'Data indisponível';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
};

const getOrderStatusInfo = (
  status?: string
): { label: string; badgeClass: string; icon: string } => {
  const normalized = (status ?? '').toUpperCase();
  if (normalized === 'REJECTED_OUT_OF_STOCK' || normalized.includes('OUT_OF_STOCK')) {
    return {
      label: 'Sem estoque',
      badgeClass:
        'bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50',
      icon: 'bi-exclamation-triangle-fill',
    };
  }
  if (normalized.includes('CONFIRM') || normalized.includes('PROCESSED') || normalized.includes('PAID')) {
    return {
      label: 'Confirmado',
      badgeClass:
        'bg-success bg-opacity-25 text-success border border-success border-opacity-50',
      icon: 'bi-check-circle-fill',
    };
  }
  if (
    normalized.includes('FAIL') ||
    normalized.includes('CANCEL') ||
    normalized.includes('REJECT')
  ) {
    return {
      label: 'Cancelado',
      badgeClass:
        'bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50',
      icon: 'bi-x-circle-fill',
    };
  }
  if (normalized === 'PENDING' || normalized === '') {
    return {
      label: 'Em processamento',
      badgeClass:
        'bg-warning bg-opacity-25 text-warning border border-warning border-opacity-50',
      icon: 'bi-clock-history',
    };
  }
  return {
    label: status || 'Em processamento',
    badgeClass:
      'bg-warning bg-opacity-25 text-warning border border-warning border-opacity-50',
    icon: 'bi-clock-history',
  };
};

export const renderProductsError = (message: string): void => {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  grid.innerHTML = `
    <div class="col-12">
      <div class="alert alert-warning text-center mb-0" role="alert">
        ${escapeHtml(message)}
      </div>
    </div>
  `;
};

export const renderOrdersLoading = (): void => {
  const container = document.getElementById('orders-list');
  if (!container) return;

  container.innerHTML = `
    <div class="text-center py-5 text-white-50">
      <div class="spinner-border text-warning mb-2" role="status">
        <span class="visually-hidden">Carregando...</span>
      </div>
      <p class="mb-0">Buscando seus pedidos...</p>
    </div>
  `;
};

export const renderOrdersError = (message: string): void => {
  const container = document.getElementById('orders-list');
  if (!container) return;

  container.innerHTML = `
    <div class="alert alert-danger mb-0" role="alert">
      ${escapeHtml(message)}
    </div>
  `;
};

export const renderOrders = (orders: Order[], products: Product[]): void => {
  const container = document.getElementById('orders-list');
  if (!container) return;

  if (!orders || orders.length === 0) {
    container.innerHTML = `
      <div class="text-center py-5 text-white-50">
        <i class="bi bi-bag-x fs-1 d-block mb-2 text-warning opacity-75" aria-hidden="true"></i>
        <p class="mb-0 text-light">Você ainda não realizou nenhum pedido.</p>
      </div>
    `;
    return;
  }

  const imageById = new Map<string, string>();
  const imageByName = new Map<string, string>();
  (Array.isArray(products) ? products : []).forEach((product) => {
    const image = product.image ?? '';
    imageById.set(String(product.id), image);
    imageByName.set(product.name.toLowerCase(), image);
  });

  container.innerHTML = orders
    .map((order) => {
      const statusInfo = getOrderStatusInfo(order.status);
      const rawOrderId = String(order.orderId ?? '');
      const safeOrderId = escapeHtml(rawOrderId);
      const shortId = escapeHtml(rawOrderId.slice(0, 8).toUpperCase());
      const items = Array.isArray(order.items) ? order.items : [];
      const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
      const isSingleItemOrder =
        items.length === 1 &&
        Math.abs((order.total ?? 0) - items[0].price * items[0].quantity) < 0.01;

      const itemsHtml = items
        .map((item) => {
          const imageUrl =
            imageById.get(String(item.productId)) ??
            imageByName.get(item.name.toLowerCase()) ??
            '';
          const thumbImage = sanitizeImageUrl(imageUrl, '');
          const safeName = escapeHtml(item.name);
          const thumbHtml = thumbImage
            ? `<img src="${thumbImage}" alt="${safeName}"
                class="order-item-thumb rounded-3 flex-shrink-0 border border-secondary border-opacity-50 bg-white" loading="lazy">`
            : `<div class="order-item-thumb rounded-3 flex-shrink-0 border border-secondary border-opacity-50 d-flex align-items-center justify-content-center bg-secondary bg-opacity-25 text-warning">
                <i class="bi bi-bicycle fs-4" aria-hidden="true"></i>
              </div>`;

          const quantityDetail =
            item.quantity === 1
              ? '1 unidade'
              : item.quantity > 1
                ? `${item.quantity}x • ${formatCurrency(item.price)} cada`
                : '';
          const itemRowClass = isSingleItemOrder
            ? 'd-flex align-items-center justify-content-between gap-3 py-1'
            : 'd-flex align-items-center justify-content-between gap-3 py-2 border-bottom border-secondary border-opacity-25';
          const itemPriceHtml = isSingleItemOrder
            ? `<span class="fs-5 fw-bold text-warning text-nowrap">${formatCurrency(order.total)}</span>`
            : `<span class="fw-semibold text-light text-nowrap">${formatCurrency(item.price * item.quantity)}</span>`;

          return `
            <li class="${itemRowClass}">
              <div class="d-flex align-items-center gap-3 min-w-0">
                ${thumbHtml}
                <div class="min-w-0">
                  <div class="fw-semibold text-white text-truncate">${safeName}</div>
                  ${quantityDetail ? `<div class="small text-white-50">${quantityDetail}</div>` : ''}
                </div>
              </div>
              ${itemPriceHtml}
            </li>
          `;
        })
        .join('');

      const footerHtml = isSingleItemOrder
        ? ''
        : `
            <div class="d-flex justify-content-between align-items-center pt-1">
              <span class="text-white-50 fw-semibold">Total (${totalUnits} ${totalUnits === 1 ? 'item' : 'itens'})</span>
              <span class="fs-5 fw-bold text-warning">${formatCurrency(order.total)}</span>
            </div>
          `;

      const rejectionReason =
        typeof order.rejectionReason === 'string'
          ? order.rejectionReason.trim()
          : '';
      const rejectionReasonHtml = rejectionReason
        ? `<div class="alert alert-danger bg-danger bg-opacity-10 border-danger border-opacity-25 text-danger-emphasis small py-2 px-3 mb-3" role="alert">
            <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>${escapeHtml(rejectionReason)}
          </div>`
        : '';

      return `
        <div class="card order-card text-light border border-secondary border-opacity-50 rounded-4 mb-3 overflow-hidden">
          <div class="card-header order-card-header border-bottom border-secondary border-opacity-25 d-flex flex-wrap justify-content-between align-items-center gap-2 py-3 px-3 px-sm-4">
            <div class="min-w-0">
              <div class="small text-white-50">Protocolo</div>
              <div class="fw-bold text-warning font-monospace small text-break" title="#${safeOrderId}">#${shortId}</div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="small text-white-50">
                <i class="bi bi-calendar3 me-1" aria-hidden="true"></i>${escapeHtml(formatOrderDate(order.createdAt))}
              </span>
              <span class="badge rounded-pill px-3 py-2 d-inline-flex align-items-center gap-1 ${statusInfo.badgeClass}">
                <i class="bi ${statusInfo.icon}" aria-hidden="true"></i>
                ${escapeHtml(statusInfo.label)}
              </span>
            </div>
          </div>
          <div class="card-body px-3 px-sm-4 py-3">
            ${rejectionReasonHtml}
            <ul class="list-unstyled ${isSingleItemOrder ? 'mb-0' : 'mb-3'}">
              ${itemsHtml || '<li class="small text-white-50">Sem itens detalhados.</li>'}
            </ul>
            ${footerHtml}
          </div>
        </div>
      `;
    })
    .join('');
};
