import { ApiCartItem, CartItem, Order, Product } from './types';
import { renderCart, renderProducts } from './dom';
import {
  clearCart,
  createOrder,
  fetchCart,
  fetchOrders,
  fetchProducts,
  saveCart,
} from './api';
import {
  AuthUser,
  getAuthToken,
  getCurrentUser,
  handleAuthCallback,
  login,
  logout,
} from './auth';

// Tipagem leve para o bundle global do Bootstrap 5
interface BootstrapInstance {
  show: () => void;
  hide: () => void;
}

interface BootstrapNamespace {
  Modal: {
    getInstance: (el: Element) => BootstrapInstance | null;
    getOrCreateInstance: (el: Element) => BootstrapInstance;
  };
  Offcanvas: {
    getInstance: (el: Element) => BootstrapInstance | null;
    getOrCreateInstance: (el: Element) => BootstrapInstance;
  };
}

const getBootstrap = (): BootstrapNamespace | undefined =>
  (window as Window & { bootstrap?: BootstrapNamespace }).bootstrap;

const showModal = (element: HTMLElement | null): void => {
  const bs = getBootstrap();
  if (element && bs) {
    bs.Modal.getOrCreateInstance(element).show();
  }
};

const hideModal = (element: HTMLElement | null): void => {
  const bs = getBootstrap();
  if (element && bs) {
    bs.Modal.getInstance(element)?.hide();
  }
};

const showOffcanvas = (element: HTMLElement | null): void => {
  const bs = getBootstrap();
  if (element && bs) {
    bs.Offcanvas.getOrCreateInstance(element).show();
    return;
  }

  const trigger = document.querySelector(
    '[data-bs-target="#cartOffcanvas"]'
  ) as HTMLElement | null;
  trigger?.click();
};

const hideOffcanvas = (element: HTMLElement | null): void => {
  const bs = getBootstrap();
  if (element && bs) {
    bs.Offcanvas.getInstance(element)?.hide();
  }
};

// Utilitários de formatação e segurança
const formatCurrency = (value: number): string =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatOrderDate = (isoDate?: string): string => {
  if (!isoDate) return 'Data indisponível';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, "'");

// 1. Estado da aplicação
let allProducts: Product[] = [];
let cart: CartItem[] = [];
let currentUser: AuthUser | null = null;
let selectedCategory = 'all';
let searchTerm = '';
let isLoadingOrders = false;

const PENDING_PRODUCT_KEY = 'pedalhub_pending_product_id';

// Expressão regular para validação de e-mail
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// 2. Autenticação e UI da Navbar
const renderAuthUI = (): void => {
  const loginBtn = document.getElementById('btn-login');
  const userMenu = document.getElementById('auth-user-menu');
  const userEmailEl = document.getElementById('auth-user-email');

  if (currentUser) {
    loginBtn?.classList.add('d-none');
    userMenu?.classList.remove('d-none');
    if (userEmailEl) {
      userEmailEl.textContent = currentUser.name || currentUser.email;
      userEmailEl.title = currentUser.email;
    }
  } else {
    loginBtn?.classList.remove('d-none');
    userMenu?.classList.add('d-none');
    if (userEmailEl) userEmailEl.textContent = '';
  }
};

const setupAuthListeners = (): void => {
  const loginBtn = document.getElementById('btn-login');
  const logoutBtn = document.getElementById('btn-logout');

  loginBtn?.addEventListener('click', () => {
    void login();
  });

  logoutBtn?.addEventListener('click', () => {
    cart = [];
    renderCart(cart);
    logout();
  });
};

// 3. Conversão e sincronização do carrinho com a API
const toApiCartItems = (items: CartItem[]): ApiCartItem[] =>
  items.map((item) => ({
    id: item.product.id,
    name: item.product.name,
    price: item.product.price,
    image: item.product.image,
    quantity: item.quantity,
  }));

const fromApiCartItems = (apiItems: ApiCartItem[]): CartItem[] =>
  apiItems.map((apiItem) => {
    const matchedProduct = allProducts.find((p) => p.id === apiItem.id);

    const product: Product = matchedProduct ?? {
      id: apiItem.id,
      name: apiItem.name,
      description: '',
      price: apiItem.price,
      category: 'Acessórios',
      image: apiItem.image ?? '',
    };

    return {
      product,
      quantity: apiItem.quantity,
    };
  });

const syncCartWithBackend = async (): Promise<void> => {
  if (!currentUser) return;

  try {
    if (cart.length === 0) {
      await clearCart();
    } else {
      await saveCart(toApiCartItems(cart));
    }
  } catch (error) {
    console.error('Erro ao sincronizar carrinho:', error);
    const token = await getAuthToken();
    if (!token) {
      currentUser = null;
      cart = [];
      renderAuthUI();
      renderCart(cart);
      alert('Sua sessão expirou. Faça login novamente para salvar seu carrinho.');
    }
  }
};

const loadUserCart = async (): Promise<void> => {
  if (!currentUser) {
    cart = [];
    renderCart(cart);
    return;
  }

  try {
    const apiItems = await fetchCart();
    cart = fromApiCartItems(apiItems);
    renderCart(cart);
  } catch (error) {
    console.error('Erro ao carregar carrinho do usuário:', error);
    cart = [];
    renderCart(cart);
  }
};

// 4. Lógica de filtragem e busca
const applyFilters = (): void => {
  const term = searchTerm.toLowerCase();

  const filtered = allProducts.filter((product) => {
    const matchesCategory =
      selectedCategory === 'all' ||
      product.category.toLowerCase() === selectedCategory.toLowerCase();

    const matchesSearch =
      product.name.toLowerCase().includes(term) ||
      product.description.toLowerCase().includes(term);

    return matchesCategory && matchesSearch;
  });

  renderProducts(filtered);
};

const setupFilters = (): void => {
  const searchInput = document.getElementById(
    'search-input'
  ) as HTMLInputElement | null;
  const categoryContainer = document.getElementById('category-filters');

  searchInput?.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    searchTerm = target.value.trim();
    applyFilters();
  });

  categoryContainer?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest('button');
    if (!target || !target.dataset.category) return;

    categoryContainer.querySelectorAll('button').forEach((btn) => {
      btn.classList.remove('active');
    });
    target.classList.add('active');

    selectedCategory = target.dataset.category;
    applyFilters();
  });
};

// 5. Regras de negócio do carrinho
const addToCart = async (productId: number): Promise<void> => {
  if (!currentUser) {
    sessionStorage.setItem(PENDING_PRODUCT_KEY, String(productId));
    await login();
    return;
  }

  const product = allProducts.find((p) => p.id === productId);
  if (!product) return;

  const existingItem = cart.find((item) => item.product.id === productId);

  if (existingItem) {
    existingItem.quantity += 1;
  } else {
    cart.push({ product, quantity: 1 });
  }

  renderCart(cart);
  showOffcanvas(document.getElementById('cartOffcanvas'));
  await syncCartWithBackend();
};

const updateCartQuantity = async (
  productId: number,
  action: 'increase' | 'decrease'
): Promise<void> => {
  const itemIndex = cart.findIndex((item) => item.product.id === productId);
  if (itemIndex === -1) return;

  if (action === 'increase') {
    cart[itemIndex].quantity += 1;
  } else {
    cart[itemIndex].quantity -= 1;
    if (cart[itemIndex].quantity <= 0) {
      cart.splice(itemIndex, 1);
    }
  }

  renderCart(cart);
  await syncCartWithBackend();
};

const removeFromCart = async (productId: number): Promise<void> => {
  cart = cart.filter((item) => item.product.id !== productId);
  renderCart(cart);
  await syncCartWithBackend();
};

// 6. Delegação de eventos do carrinho
const setupCartListeners = (): void => {
  const productsGrid = document.getElementById('products-grid');
  const cartItemsContainer = document.getElementById('cart-items');

  productsGrid?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest(
      '.btn-add-cart'
    ) as HTMLButtonElement | null;
    if (!target?.dataset.id) return;

    const productId = Number(target.dataset.id);
    if (Number.isFinite(productId)) {
      void addToCart(productId);
    }
  });

  cartItemsContainer?.addEventListener('click', (event) => {
    const actionElement = (event.target as HTMLElement).closest(
      '[data-action]'
    ) as HTMLElement | null;
    if (!actionElement?.dataset.action || !actionElement.dataset.id) {
      return;
    }

    const productId = Number(actionElement.dataset.id);
    if (!Number.isFinite(productId)) return;

    const { action } = actionElement.dataset;

    if (action === 'increase' || action === 'decrease') {
      void updateCartQuantity(productId, action);
    } else if (action === 'remove') {
      void removeFromCart(productId);
    }
  });
};

// 7. Fluxo de checkout e emissão de comprovante
const setupCheckout = (): void => {
  const btnCheckout = document.getElementById('btn-checkout');
  const checkoutForm = document.getElementById(
    'checkout-form'
  ) as HTMLFormElement | null;
  const offcanvasElement = document.getElementById('cartOffcanvas');
  const checkoutModalElement = document.getElementById('checkoutModal');
  const receiptModalElement = document.getElementById('receiptModal');
  const nameInput = document.getElementById(
    'customer-name'
  ) as HTMLInputElement | null;
  const emailInput = document.getElementById(
    'customer-email'
  ) as HTMLInputElement | null;

  btnCheckout?.addEventListener('click', () => {
    if (!currentUser) {
      void login();
      return;
    }

    if (cart.length === 0) return;

    if (emailInput && !emailInput.value.trim() && currentUser.email) {
      emailInput.value = currentUser.email;
      emailInput.classList.remove('is-invalid');
    }
    if (nameInput && !nameInput.value.trim() && currentUser.name) {
      nameInput.value = currentUser.name;
    }

    hideOffcanvas(offcanvasElement);
    showModal(checkoutModalElement);
  });

  emailInput?.addEventListener('input', () => {
    const value = emailInput.value.trim();
    const isValid = value === '' || EMAIL_REGEX.test(value);
    emailInput.classList.toggle('is-invalid', !isValid);
  });

  checkoutForm?.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (!currentUser) {
      void login();
      return;
    }

    if (cart.length === 0) return;

    const emailValue = emailInput?.value.trim() ?? '';

    if (!EMAIL_REGEX.test(emailValue)) {
      if (emailInput) {
        emailInput.classList.add('is-invalid');
        emailInput.focus();
      }
      return;
    }

    const customerName =
      nameInput?.value.trim() || currentUser.name || 'Cliente';
    const paymentChecked = document.querySelector(
      'input[name="payment-method"]:checked'
    ) as HTMLInputElement | null;
    const paymentMethod = paymentChecked?.value ?? 'PIX';

    const submitBtn = checkoutForm.querySelector(
      'button[type="submit"]'
    ) as HTMLButtonElement | null;
    const originalBtnText = submitBtn?.innerHTML ?? '';

    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = 'Processando pedido...';
      }

      const orderResponse = await createOrder({
        customerName,
        customerEmail: emailValue,
        items: cart.map((item) => ({
          productId: String(item.product.id),
          name: item.product.name,
          price: item.product.price,
          quantity: item.quantity,
        })),
      });

      const receiptProtocol = document.getElementById('receipt-protocol');
      const receiptName = document.getElementById('receipt-name');
      const receiptEmail = document.getElementById('receipt-email');
      const receiptPayment = document.getElementById('receipt-payment');
      const receiptTotal = document.getElementById('receipt-total');

      if (receiptProtocol) {
        receiptProtocol.textContent = `#${orderResponse.orderId}`;
      }
      if (receiptName) receiptName.textContent = customerName;
      if (receiptEmail) receiptEmail.textContent = emailValue;
      if (receiptPayment) receiptPayment.textContent = paymentMethod;
      if (receiptTotal) {
        receiptTotal.textContent = formatCurrency(orderResponse.total);
      }

      hideModal(checkoutModalElement);
      showModal(receiptModalElement);

      checkoutForm.reset();
      emailInput?.classList.remove('is-invalid');
      cart = [];
      renderCart(cart);
      void clearCart().catch(() => {});
    } catch (error) {
      console.error('Erro ao enviar pedido:', error);
      alert(
        error instanceof Error
          ? error.message
          : 'Não foi possível finalizar o pedido agora. Tente novamente em instantes.'
      );
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnText;
      }
    }
  });
};

// 8. Histórico de Pedidos (Meus Pedidos)
const getStatusInfo = (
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

const findProductImage = (productId: string, productName: string): string => {
  const matched = allProducts.find(
    (p) =>
      String(p.id) === String(productId) ||
      p.name.toLowerCase() === productName.toLowerCase()
  );
  return matched?.image ?? '';
};

const renderOrders = (orders: Order[]): void => {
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
      const statusInfo = getStatusInfo(order.status);

      const itemsHtml = order.items
        .map((item) => {
          const imageUrl = findProductImage(item.productId, item.name);
          const thumbHtml = imageUrl
            ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(item.name)}"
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
                  <div class="fw-semibold text-white text-truncate">${escapeHtml(item.name)}</div>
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

const loadUserOrders = async (): Promise<void> => {
  if (isLoadingOrders) return;

  const container = document.getElementById('orders-list');
  const refreshBtn = document.getElementById(
    'btn-refresh-orders'
  ) as HTMLButtonElement | null;
  if (!container) return;

  isLoadingOrders = true;
  if (refreshBtn) refreshBtn.disabled = true;

  container.innerHTML = `
    <div class="text-center py-5 text-white-50">
      <div class="spinner-border text-warning mb-2" role="status">
        <span class="visually-hidden">Carregando...</span>
      </div>
      <p class="mb-0">Buscando seus pedidos...</p>
    </div>
  `;

  try {
    const orders = await fetchOrders();
    renderOrders(orders);
  } catch (error) {
    console.error('Erro ao carregar pedidos:', error);
    container.innerHTML = `
      <div class="alert alert-danger mb-0" role="alert">
        ${escapeHtml(
          error instanceof Error
            ? error.message
            : 'Não foi possível carregar seu histórico de pedidos.'
        )}
      </div>
    `;
  } finally {
    isLoadingOrders = false;
    if (refreshBtn) refreshBtn.disabled = false;
  }
};

const setupOrders = (): void => {
  const ordersBtn = document.getElementById('btn-orders');
  const refreshBtn = document.getElementById('btn-refresh-orders');
  const ordersModalElement = document.getElementById('ordersModal');

  ordersBtn?.addEventListener('click', () => {
    if (!currentUser) {
      void login();
      return;
    }

    showModal(ordersModalElement);
    void loadUserOrders();
  });

  refreshBtn?.addEventListener('click', () => {
    void loadUserOrders();
  });
};

// 9. Inicialização
const init = async (): Promise<void> => {
  try {
    // 1. Processa retorno OAuth2 (?code=...) caso o usuário tenha acabado de logar
    await handleAuthCallback();

    // 2. Valida sessão ativa (e renova o token se necessário)
    const token = await getAuthToken();
    currentUser = token ? getCurrentUser() : null;

    renderAuthUI();
    setupAuthListeners();
    setupFilters();
    setupCartListeners();
    setupCheckout();
    setupOrders();

    // 3. Carrega o catálogo público
    allProducts = await fetchProducts();
    renderProducts(allProducts);

    // 4. Carrega o carrinho isolado do usuário logado
    await loadUserCart();

    // 5. Se o usuário clicou em "Adicionar" antes de logar, adiciona automaticamente
    const pendingProductId = sessionStorage.getItem(PENDING_PRODUCT_KEY);
    if (currentUser && pendingProductId) {
      sessionStorage.removeItem(PENDING_PRODUCT_KEY);
      const parsedId = Number(pendingProductId);
      if (Number.isFinite(parsedId)) {
        await addToCart(parsedId);
      }
    }
  } catch (error) {
    console.error('Erro na inicialização do PedalHub:', error);
    const productsGrid = document.getElementById('products-grid');
    if (productsGrid && allProducts.length === 0) {
      productsGrid.innerHTML = `
        <div class="col-12">
          <div class="alert alert-warning text-center mb-0" role="alert">
            Não foi possível carregar o catálogo agora. Recarregue a página em instantes.
          </div>
        </div>
      `;
    }
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void init();
  });
} else {
  void init();
}