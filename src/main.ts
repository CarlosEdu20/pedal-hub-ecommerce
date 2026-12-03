import { ApiCartItem, CartItem, Product } from './types';
import { renderCart, renderProducts } from './dom';
import {
  clearCart,
  createOrder,
  fetchCart,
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

// 1. Estado da aplicação
let allProducts: Product[] = [];
let cart: CartItem[] = [];
let currentUser: AuthUser | null = null;
let selectedCategory: string = 'all';
let searchTerm: string = '';

const PENDING_PRODUCT_KEY = 'pedalhub_pending_product_id';

// Expressão regular para validação do email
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

  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      void login();
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      cart = [];
      renderCart(cart);
      logout();
    });
  }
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
  const filtered = allProducts.filter((product) => {
    const matchesCategory =
      selectedCategory === 'all' ||
      product.category.toLowerCase() === selectedCategory.toLowerCase();

    const term = searchTerm.toLowerCase();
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

  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      searchTerm = target.value.trim();
      applyFilters();
    });
  }

  if (categoryContainer) {
    categoryContainer.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest('button');
      if (!target || !target.dataset.category) return;

      categoryContainer.querySelectorAll('button').forEach((btn) => {
        btn.classList.remove('active');
      });
      target.classList.add('active');

      selectedCategory = target.dataset.category;
      applyFilters();
    });
  }
};

// 5. Regras de negócio do carrinho
const openCartOffcanvas = (): void => {
  const offcanvasElement = document.getElementById('cartOffcanvas');
  if (offcanvasElement && (window as any).bootstrap) {
    const bsOffcanvas = (window as any).bootstrap.Offcanvas.getOrCreateInstance(
      offcanvasElement
    );
    bsOffcanvas.show();
  } else {
    const cartTrigger = document.querySelector(
      '[data-bs-target="#cartOffcanvas"]'
    ) as HTMLElement | null;
    if (cartTrigger) cartTrigger.click();
  }
};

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
  openCartOffcanvas();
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
  } else if (action === 'decrease') {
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

  if (productsGrid) {
    productsGrid.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest(
        '.btn-add-cart'
      ) as HTMLButtonElement | null;
      if (!target || !target.dataset.id) return;

      const productId = Number(target.dataset.id);
      void addToCart(productId);
    });
  }

  if (cartItemsContainer) {
    cartItemsContainer.addEventListener('click', (event) => {
      const actionElement = (event.target as HTMLElement).closest(
        '[data-action]'
      ) as HTMLElement | null;
      if (
        !actionElement ||
        !actionElement.dataset.action ||
        !actionElement.dataset.id
      ) {
        return;
      }

      const productId = Number(actionElement.dataset.id);
      const action = actionElement.dataset.action;

      if (action === 'increase' || action === 'decrease') {
        void updateCartQuantity(productId, action);
      } else if (action === 'remove') {
        void removeFromCart(productId);
      }
    });
  }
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

  // Abertura do modal a partir do carrinho
  if (btnCheckout) {
    btnCheckout.addEventListener('click', () => {
      if (!currentUser) {
        void login();
        return;
      }

      if (cart.length === 0) return;

      // Pré-preenchemento do nome/e-mail com os dados do usuário já logado
      if (emailInput && !emailInput.value.trim() && currentUser.email) {
        emailInput.value = currentUser.email;
        emailInput.classList.remove('is-invalid');
      }
      if (nameInput && !nameInput.value.trim() && currentUser.name) {
        nameInput.value = currentUser.name;
      }

      if (offcanvasElement && (window as any).bootstrap) {
        const bsOffcanvas = (window as any).bootstrap.Offcanvas.getInstance(
          offcanvasElement
        );
        if (bsOffcanvas) bsOffcanvas.hide();
      }

      if (checkoutModalElement && (window as any).bootstrap) {
        const bsModal = (window as any).bootstrap.Modal.getOrCreateInstance(
          checkoutModalElement
        );
        bsModal.show();
      }
    });
  }

  // Validação dinâmica do e-mail ao digitar
  if (emailInput) {
    emailInput.addEventListener('input', () => {
      const isValid = EMAIL_REGEX.test(emailInput.value.trim());
      if (emailInput.value.trim() === '' || isValid) {
        emailInput.classList.remove('is-invalid');
      } else {
        emailInput.classList.add('is-invalid');
      }
    });
  }

  // Submissão do pedido e abertura do card de comprovante
  if (checkoutForm) {
    checkoutForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      if (!currentUser) {
        void login();
        return;
      }

      if (cart.length === 0) return;

      const emailValue = emailInput ? emailInput.value.trim() : '';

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
      const paymentMethod = paymentChecked ? paymentChecked.value : 'PIX';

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

        const formattedTotal = orderResponse.total.toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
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
        if (receiptTotal) receiptTotal.textContent = formattedTotal;

        if (checkoutModalElement && (window as any).bootstrap) {
          const bsCheckoutModal = (window as any).bootstrap.Modal.getInstance(
            checkoutModalElement
          );
          if (bsCheckoutModal) bsCheckoutModal.hide();
        }

        if (receiptModalElement && (window as any).bootstrap) {
          const bsReceiptModal = (
            window as any
          ).bootstrap.Modal.getOrCreateInstance(receiptModalElement);
          bsReceiptModal.show();
        }

        // Limpa o formulário e zera o carrinho local e remoto
        checkoutForm.reset();
        if (emailInput) emailInput.classList.remove('is-invalid');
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
  }
};

// 8. Inicialização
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

    // 3. Carrega o catálogo público
    allProducts = await fetchProducts();
    renderProducts(allProducts);

    // 4. Carrega o carrinho isolado do usuário logado
    await loadUserCart();

    // 5. Se o usuário clicou em "Adicionar" antes de logar, adiciona automaticamente
    const pendingProductId = sessionStorage.getItem(PENDING_PRODUCT_KEY);
    if (currentUser && pendingProductId) {
      sessionStorage.removeItem(PENDING_PRODUCT_KEY);
      await addToCart(Number(pendingProductId));
    }
  } catch (error) {
    console.error('Erro na inicialização do PedalHub:', error);
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void init();
  });
} else {
  void init();
}