import type { ApiCartItem, CartItem, Product } from './types';
import { formatCurrency, renderCart, renderOrders, renderOrdersError, renderOrdersLoading, renderProducts, renderProductsError } from './dom';
import { ApiError, clearCart, createOrder, fetchCart, fetchOrders, fetchProducts, saveCart, fetchEnrichedCatalog, searchProducts } from './api';
import { getAuthToken, getCurrentUser, handleAuthCallback, login, logout, type AuthUser } from './auth';
import { initChatWidget } from './chat-widget';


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
  Toast: {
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

const showToast = (message: string): void => {
  const toastEl = document.getElementById('cartToast');
  const toastMessage = document.getElementById('toast-message');
  if (!toastEl || !toastMessage) return;

  toastMessage.textContent = message;

  const bs = getBootstrap();
  if (bs?.Toast) {
    bs.Toast.getOrCreateInstance(toastEl).show();
    return;
  }

  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 3000);
};

// 1. Estado da aplicação
let allProducts: Product[] = [];
let semanticResults: typeof allProducts | null = null;
let activeSearchQuery = '';
let latestSearchId = 0;
let cart: CartItem[] = [];
let currentUser: AuthUser | null = null;
let selectedCategory = 'all';
let isLoadingOrders = false;
let isSyncingCart = false;
let hasPendingCartSync = false;

const PENDING_PRODUCT_KEY = 'pedalhub_pending_product_id';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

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

const handleExpiredSession = async (error?: unknown): Promise<boolean> => {
  const isAuthError = error instanceof ApiError && error.isAuthError === true;
  const token = isAuthError ? null : await getAuthToken();
  if (token) return false;

  currentUser = null;
  cart = [];
  renderAuthUI();
  renderCart(cart);
  hideModal(document.getElementById('checkoutModal'));
  hideModal(document.getElementById('ordersModal'));
  return true;
};

const startLogin = async (): Promise<void> => {
  try {
    await login();
  } catch (error) {
    sessionStorage.removeItem(PENDING_PRODUCT_KEY);
    console.error('Erro ao iniciar login:', error);
    showToast(
      error instanceof Error
        ? error.message
        : 'Não foi possível iniciar o login. Tente novamente em instantes.'
    );
  }
};

const setupAuthListeners = (): void => {
  const loginBtn = document.getElementById('btn-login');
  const logoutBtn = document.getElementById('btn-logout');

  loginBtn?.addEventListener('click', () => {
    void startLogin();
  });

  logoutBtn?.addEventListener('click', () => {
    currentUser = null;
    cart = [];
    renderCart(cart);
    logout();
  });
};

// 3. Conversão e sincronização sequencial do carrinho com a API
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

const syncCartWithBackend = async (silent = false): Promise<void> => {
  if (!currentUser) return;

  if (isSyncingCart) {
    hasPendingCartSync = true;
    return;
  }

  isSyncingCart = true;

  try {
    do {
      hasPendingCartSync = false;
      if (!currentUser) break;

      if (cart.length === 0) {
        await clearCart();
      } else {
        await saveCart(toApiCartItems(cart));
      }
    } while (hasPendingCartSync);
  } catch (error) {
    console.error('Erro ao sincronizar carrinho:', error);
    const expired = await handleExpiredSession(error);
    if (!silent) {
      showToast(
        expired
          ? 'Sua sessão expirou. Faça login novamente para salvar seu carrinho.'
          : 'Não foi possível sincronizar seu carrinho. Tente novamente em instantes.'
      );
    }
  } finally {
    isSyncingCart = false;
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
    const expired = await handleExpiredSession(error);
    cart = [];
    renderCart(cart);
    if (!expired) {
      showToast('Não foi possível carregar seu carrinho. Tente novamente em instantes.');
    }
  }
};

// 4. Lógica de filtragem e busca semântica

const updateSearchStatus = (message: string, variant: 'muted' | 'danger' = 'muted'): void => {
  const statusEl = document.getElementById('search-status');
  if (!statusEl) return;

  statusEl.textContent = message;
  statusEl.classList.toggle('d-none', !message);
  statusEl.classList.toggle('text-danger', variant === 'danger');
  statusEl.classList.toggle('text-muted', variant === 'muted');
};

const applyFilters = (): void => {
  const source = semanticResults ?? allProducts;
  const filtered = source.filter(
    (product) =>
      selectedCategory === 'all' || product.category.toLowerCase() === selectedCategory.toLowerCase()
  );

  if (semanticResults !== null && activeSearchQuery) {
    const categorySuffix = selectedCategory === 'all' ? '' : ` em ${selectedCategory}`;
    const label = filtered.length === 1 ? 'resultado' : 'resultados';
    updateSearchStatus(`${filtered.length} ${label} para "${activeSearchQuery}"${categorySuffix}.`);
  }

  renderProducts(filtered);
};

const resetSearch = (): void => {
  latestSearchId += 1;
  const hadResults = semanticResults !== null;
  semanticResults = null;
  activeSearchQuery = '';

  const submitBtn = document.getElementById('btn-search-submit') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('btn-search-clear');

  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Buscar';
  }
  clearBtn?.classList.add('d-none');
  updateSearchStatus('');

  if (hadResults) {
    applyFilters();
  }
};

const runSemanticSearch = async (rawQuery: string): Promise<void> => {
  const query = rawQuery.trim();
  if (!query) {
    resetSearch();
    return;
  }

  const requestId = ++latestSearchId;
  const submitBtn = document.getElementById('btn-search-submit') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('btn-search-clear');

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Buscando...';
  }
  clearBtn?.classList.remove('d-none');
  updateSearchStatus(`Buscando produtos para "${query}"...`);

  try {
    const results = await searchProducts(query);
    if (requestId !== latestSearchId) return;

    const enrichmentById = new Map(allProducts.map((product) => [product.id, product.enrichment]));

    semanticResults = results.map((item) => {
      const enrichment = enrichmentById.get(item.id);
      return enrichment ? { ...item, enrichment } : item;
    });
    activeSearchQuery = query;
    applyFilters();
  } catch (error) {
    if (requestId !== latestSearchId) return;

    const message =
      error instanceof Error
        ? error.message
        : 'Erro ao realizar busca semântica. Tente novamente.';
    updateSearchStatus(message, 'danger');
  } finally {
    if (requestId === latestSearchId && submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Buscar';
    }
  }
};

const setupFilters = (): void => {
  const searchForm = document.getElementById('search-form') as HTMLFormElement | null;
  const searchInput = document.getElementById('search-input') as HTMLInputElement | null;
  const clearBtn = document.getElementById('btn-search-clear');
  const categoryContainer = document.getElementById('category-filters');

  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    void runSemanticSearch(searchInput?.value ?? '');
  });

  searchInput?.addEventListener('input', () => {
    const hasValue = Boolean(searchInput.value.trim());
    clearBtn?.classList.toggle('d-none', !hasValue);

    if (!hasValue) {
      resetSearch();
    }
  });

  clearBtn?.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    resetSearch();
  });

  categoryContainer?.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
  });

  categoryContainer?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest('button');
    if (!target?.dataset.category) return;

    categoryContainer.querySelectorAll('button').forEach((btn) => {
      const isSelected = btn === target;
      btn.classList.toggle('active', isSelected);
      btn.classList.toggle('btn-warning', isSelected);
      btn.classList.toggle('btn-outline-dark', !isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    selectedCategory = target.dataset.category;
    applyFilters();
  });
};

// 5. Regras de negócio do carrinho
const addToCart = async (productId: number): Promise<void> => {
  if (!currentUser) {
    sessionStorage.setItem(PENDING_PRODUCT_KEY, String(productId));
    await startLogin();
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
    const target = (event.target as HTMLElement).closest('.btn-add-cart') as HTMLButtonElement | null;
    if (!target?.dataset.id) return;

    const productId = Number(target.dataset.id);
    if (Number.isFinite(productId)) {
      void addToCart(productId);
    }
  });

  cartItemsContainer?.addEventListener('click', (event) => {
    const actionElement = (event.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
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
  const checkoutForm = document.getElementById('checkout-form') as HTMLFormElement | null;
  const offcanvasElement = document.getElementById('cartOffcanvas');
  const checkoutModalElement = document.getElementById('checkoutModal');
  const receiptModalElement = document.getElementById('receiptModal');
  const nameInput = document.getElementById('customer-name') as HTMLInputElement | null;
  const emailInput = document.getElementById('customer-email') as HTMLInputElement | null;
  const payCard = document.getElementById('pay-card') as HTMLInputElement | null;
  const payPix = document.getElementById('pay-pix') as HTMLInputElement | null;
  const pixFields = document.getElementById('pix-fields');
  const cardFields = document.getElementById('card-fields');
  const cardNumber = document.getElementById('card-number') as HTMLInputElement | null;
  const cardExpiry = document.getElementById('card-expiry') as HTMLInputElement | null;
  const cardCvv = document.getElementById('card-cvv') as HTMLInputElement | null;

  const syncPaymentFields = (): void => {
    const isCard = payCard?.checked === true;
    const isPix = payPix?.checked === true;

    pixFields?.classList.toggle('d-none', isCard);
    cardFields?.classList.toggle('d-none', !isCard);

    const required = isCard && !isPix;
    if (cardNumber) cardNumber.required = required;
    if (cardExpiry) cardExpiry.required = required;
    if (cardCvv) cardCvv.required = required;
  };

  document.querySelectorAll('input[name="payment-method"]').forEach((radio) => {
    radio.addEventListener('change', syncPaymentFields);
  });
  syncPaymentFields();

  btnCheckout?.addEventListener('click', () => {
    if (!currentUser) {
      void startLogin();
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
      void startLogin();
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

    const customerName = nameInput?.value.trim() || currentUser.name || 'Cliente';
    const paymentChecked = document.querySelector('input[name="payment-method"]:checked') as HTMLInputElement | null;
    const paymentMethod = paymentChecked?.value ?? 'PIX';

    const submitBtn = checkoutForm.querySelector('button[type="submit"]') as HTMLButtonElement | null;
    const originalBtnText = submitBtn?.textContent ?? '';

    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Processando pedido...';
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
      syncPaymentFields();
      emailInput?.classList.remove('is-invalid');
      cart = [];
      renderCart(cart);
      void syncCartWithBackend(true);
    } catch (error) {
      console.error('Erro ao enviar pedido:', error);
      await handleExpiredSession(error);
      showToast(
        error instanceof Error
          ? error.message
          : 'Não foi possível finalizar o pedido agora. Tente novamente em instantes.'
      );
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    }
  });
};

// 8. Histórico de Pedidos (Meus Pedidos)
const loadUserOrders = async (): Promise<void> => {
  if (isLoadingOrders) return;

  const refreshBtn = document.getElementById('btn-refresh-orders') as HTMLButtonElement | null;

  isLoadingOrders = true;
  if (refreshBtn) refreshBtn.disabled = true;
  renderOrdersLoading();

  try {
    const orders = await fetchOrders();
    renderOrders(orders, allProducts);
  } catch (error) {
    console.error('Erro ao carregar pedidos:', error);
    await handleExpiredSession(error);
    renderOrdersError(
      error instanceof Error
        ? error.message
        : 'Não foi possível carregar seu histórico de pedidos.'
    );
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
      void startLogin();
      return;
    }

    showModal(ordersModalElement);
    void loadUserOrders();
  });

  refreshBtn?.addEventListener('click', () => {
    void loadUserOrders();
  });
};

const toProductSlug = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// 9. Inicialização
const init = async (): Promise<void> => {
  try {

    initChatWidget({
      getProductHref: (product) => `/produtos/${toProductSlug(product.name)}.html`,
    });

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
    const loadingSpinner = document.getElementById('loading-spinner');
    loadingSpinner?.classList.remove('d-none');
    try {
      const [products, enrichmentMap] = await Promise.all([
        fetchProducts(),
        fetchEnrichedCatalog(),
      ]);

      allProducts = products.map((product) => {
        const enrichment = enrichmentMap.get(product.id);
        return enrichment ? { ...product, enrichment } : product;
      });

      renderProducts(allProducts);
    } finally {
      loadingSpinner?.classList.add('d-none');
    }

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
    if (allProducts.length === 0) {
      renderProductsError('Não foi possível carregar o catálogo agora. Recarregue a página em instantes.');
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