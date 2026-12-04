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
  text.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);

// Utilitário para formatar moeda com segurança
export const formatCurrency = (value: number = 0): string => {
  const safeValue = Number.isFinite(value) ? value : 0;
  return safeValue.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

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
      const description = escapeHtml(product.description || '');
      const category = escapeHtml(product.category || 'Geral');
      const image = escapeHtml(product.image || FALLBACK_IMAGE);

      return `
      <div class="col">
        <div class="card h-100 border-0 shadow-sm rounded-4 overflow-hidden bg-white">
          <div class="position-relative">
            <img
              src="${image}"
              class="card-img-top object-fit-cover"
              alt="${name}"
              style="height: 320px;"
              loading="lazy"
              decoding="async"
              width="600"
              height="320"
            />
            <span class="position-absolute top-0 start-0 m-3 badge bg-dark bg-opacity-75 text-warning border border-secondary border-opacity-50 rounded-pill px-2 py-1 small">
              ${category}
            </span>
          </div>

          <div class="card-body d-flex flex-column p-4">
            <h5 class="card-title fw-bold text-dark mb-2 fs-6">${name}</h5>
            <p class="card-text text-secondary small flex-grow-1 mb-3">${description}</p>

            <div class="d-flex justify-content-between align-items-center mt-auto pt-3 border-top border-light-subtle">
              <div>
                <small class="text-secondary d-block" style="font-size: 0.75rem;">Preço</small>
                <span class="fs-5 fw-bold text-dark">${formatCurrency(price)}</span>
              </div>
              <button
                class="btn btn-warning text-dark fw-semibold rounded-pill px-3 py-2 btn-add-cart d-flex align-items-center gap-1 shadow-sm"
                data-id="${product.id}"
                type="button"
              >
                <i class="bi bi-cart-plus"></i>
                <span>Comprar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      `;
    })
    .join('');
};

export const renderCart = (cart: CartItem[]): void => {
  const cartItemsContainer = document.getElementById('cart-items');
  const cartTotalElement = document.getElementById('cart-total');
  const cartCountElement = document.getElementById('cart-count');
  const btnCheckout = document.getElementById(
    'btn-checkout'
  ) as HTMLButtonElement | null;
  const modalCheckoutTotal = document.getElementById('modal-checkout-total');

  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cart.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const formattedTotal = formatCurrency(totalPrice);

  // 1. Atualiza badge no cabeçalho
  if (cartCountElement) {
    cartCountElement.textContent = totalCount.toString();
    cartCountElement.classList.toggle('d-none', totalCount === 0);
  }

  // 2. Atualiza os totais (no offcanvas e no modal)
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
        <i class="bi bi-cart-x fs-1 d-block mb-2 text-secondary"></i>
        Seu carrinho está vazio
      </div>
    `;
    return;
  }

  // 5. Renderização dos itens
  cartItemsContainer.innerHTML = cart
    .map(({ product, quantity }) => {
      const name = escapeHtml(product.name);
      const image = escapeHtml(product.image || FALLBACK_IMAGE);

      return `
      <div class="card mb-3 border-0 bg-light w-100">
        <div class="card-body p-2 d-flex align-items-center gap-2">
          <img
            src="${image}"
            alt="${name}"
            class="rounded object-fit-cover flex-shrink-0"
            style="width: 50px; height: 50px;"
            decoding="async"
          >

          <div class="flex-grow-1 min-w-0 overflow-hidden">
            <h6 class="mb-0 text-truncate small fw-bold" title="${name}">${name}</h6>
            <span class="text-muted small">${formatCurrency(product.price)}</span>

            <div class="d-flex align-items-center gap-2 mt-1">
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm px-2 py-0"
                data-action="decrease"
                data-id="${product.id}"
                aria-label="Diminuir quantidade de ${name}"
              >-</button>
              <span class="small fw-bold px-1">${quantity}</span>
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm px-2 py-0"
                data-action="increase"
                data-id="${product.id}"
                aria-label="Aumentar quantidade de ${name}"
              >+</button>
            </div>
          </div>

          <button
            type="button"
            class="btn btn-link text-danger p-1 flex-shrink-0 ms-auto"
            data-action="remove"
            data-id="${product.id}"
            title="Remover item"
            aria-label="Remover ${name} do carrinho"
          >
            <i class="bi bi-trash fs-5 pe-none"></i>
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
  if (
    normalized.includes('CONFIRM') ||
    normalized.includes('PROCESSED') ||
    normalized.includes('PAID')
  ) {
    return {
      label: 'Confirmado',
      badgeClass:
        'bg-success bg-opacity-25 text-success border border-success border-opacity-50',
      icon: 'bi-check-circle-fill',
    };
  }
  if (normalized.includes('FAIL') || normalized.includes('CANCEL')) {
    return {
      label: 'Cancelado',
      badgeClass:
        'bg-danger bg-opacity-25 text-danger border border-danger border-opacity-50',
      icon: 'bi-x-circle-fill',
    };
  }
  return {
    label: status || 'Em processamento',
    badgeClass:
      'bg-warning bg-opacity-25 text-warning border border-warning border-opacity-50',
    icon: 'bi-clock-history',
  };
};

const findProductImage = (
  products: Product[],
  productId: string,
  productName: string
): string => {
  const matched = products.find(
    (p) =>
      String(p.id) === String(productId) ||
      p.name.toLowerCase() === productName.toLowerCase()
  );
  return matched?.image ?? '';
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

  if (orders.length === 0) {
    container.innerHTML = `
      <div class="text-center py-5 text-white-50">
        <i class="bi bi-bag-x fs-1 d-block mb-2 text-warning opacity-75"></i>
        <p class="mb-0 text-light">Você ainda não realizou nenhum pedido.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = orders
    .map((order) => {
      const statusInfo = getOrderStatusInfo(order.status);

      const itemsHtml = order.items
        .map((item) => {
          const imageUrl = findProductImage(products, item.productId, item.name);
          const safeName = escapeHtml(item.name);
          const thumbHtml = imageUrl
            ? `<img src="${escapeHtml(imageUrl)}" alt="${safeName}"
                class="rounded-3 flex-shrink-0 border border-secondary border-opacity-50 bg-white"
                style="width: 56px; height: 56px; object-fit: cover;" loading="lazy">`
            : `<div class="rounded-3 flex-shrink-0 border border-secondary border-opacity-50 d-flex align-items-center justify-content-center bg-secondary bg-opacity-25 text-warning"
                style="width: 56px; height: 56px;">
                <i class="bi bi-bicycle fs-4"></i>
              </div>`;

          return `
            <li class="d-flex align-items-center justify-content-between gap-3 py-2 border-bottom border-secondary border-opacity-25">
              <div class="d-flex align-items-center gap-3 min-w-0">
                ${thumbHtml}
                <div class="min-w-0">
                  <div class="fw-semibold text-white text-truncate">${safeName}</div>
                  <div class="small text-white-50">
                    ${item.quantity}x • ${formatCurrency(item.price)} cada
                  </div>
                </div>
              </div>
              <span class="fw-semibold text-light text-nowrap">
                ${formatCurrency(item.price * item.quantity)}
              </span>
            </li>
          `;
        })
        .join('');

      return `
        <div class="card text-light border border-secondary border-opacity-50 rounded-4 mb-3 overflow-hidden" style="background-color: #1c2128;">
          <div class="card-header border-bottom border-secondary border-opacity-25 d-flex flex-wrap justify-content-between align-items-center gap-2 py-3 px-3 px-sm-4" style="background-color: #222831;">
            <div class="min-w-0">
              <div class="small text-white-50">Protocolo</div>
              <div class="fw-bold text-warning font-monospace small text-break">#${escapeHtml(order.orderId)}</div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="small text-white-50">
                <i class="bi bi-calendar3 me-1"></i>${formatOrderDate(order.createdAt)}
              </span>
              <span class="badge rounded-pill px-3 py-2 d-inline-flex align-items-center gap-1 ${statusInfo.badgeClass}">
                <i class="bi ${statusInfo.icon}"></i>
                ${escapeHtml(statusInfo.label)}
              </span>
            </div>
          </div>
          <div class="card-body px-3 px-sm-4 py-3">
            <ul class="list-unstyled mb-3">
              ${itemsHtml || '<li class="small text-white-50">Sem itens detalhados.</li>'}
            </ul>
            <div class="d-flex justify-content-between align-items-center pt-1">
              <span class="text-white-50 fw-semibold">Total do pedido</span>
              <span class="fs-5 fw-bold text-warning">${formatCurrency(order.total)}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
};