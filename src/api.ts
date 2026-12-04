import { clearLocalSession, getAuthToken } from './auth';
import type {
  ApiCartItem,
  CartResponse,
  CreateOrderRequest,
  CreateOrderResponse,
  Order,
  OrdersResponse,
  Product,
} from './types';

interface ApiErrorBody {
  message?: string;
}

async function parseJson<T>(response: Response): Promise<T | null> {
  return (await response.json().catch(() => null)) as T | null;
}

async function authFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getAuthToken();

  if (!token) {
    throw new Error('Você precisa estar logado para realizar esta ação.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearLocalSession();
    throw new Error('Sua sessão expirou. Faça login novamente.');
  }

  return response;
}

async function authRequestJson<T>(
  input: string,
  init: RequestInit,
  fallbackError: string
): Promise<T> {
  const response = await authFetch(input, init);
  const data = await parseJson<T & ApiErrorBody>(response);

  if (!response.ok) {
    throw new Error(data?.message || `${fallbackError}: ${response.status}`);
  }

  if (data === null) {
    throw new Error(`${fallbackError}: resposta inválida do servidor.`);
  }

  return data;
}

export async function fetchProducts(): Promise<Product[]> {
  const response = await fetch('/api/products');
  const data = await parseJson<Product[] | ApiErrorBody>(response);

  if (!response.ok) {
    const message = data && !Array.isArray(data) ? data.message : undefined;
    throw new Error(
      message || `Falha ao carregar catálogo: ${response.status}`
    );
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data.map((product) => ({
    ...product,
    id: Number(product.id),
    price: Number(product.price),
  }));
}

export async function fetchCart(): Promise<ApiCartItem[]> {
  const data = await authRequestJson<CartResponse>(
    '/api/cart',
    { method: 'GET' },
    'Falha ao carregar carrinho'
  );

  return (data.items ?? []).map((item) => ({
    ...item,
    id: Number(item.id),
    price: Number(item.price),
    quantity: Number(item.quantity),
  }));
}

export async function saveCart(items: ApiCartItem[]): Promise<CartResponse> {
  return authRequestJson<CartResponse>(
    '/api/cart',
    {
      method: 'PUT',
      body: JSON.stringify({ items }),
    },
    'Falha ao salvar carrinho'
  );
}

export async function clearCart(): Promise<void> {
  const response = await authFetch('/api/cart', { method: 'DELETE' });

  if (!response.ok) {
    const data = await parseJson<ApiErrorBody>(response);
    throw new Error(
      data?.message || `Falha ao limpar carrinho: ${response.status}`
    );
  }
}

export async function createOrder(
  payload: CreateOrderRequest
): Promise<CreateOrderResponse> {
  const data = await authRequestJson<CreateOrderResponse>(
    '/api/orders',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Falha ao enviar pedido'
  );

  return {
    ...data,
    total: Number(data.total ?? 0),
  };
}

export async function fetchOrders(): Promise<Order[]> {
  const data = await authRequestJson<OrdersResponse>(
    '/api/orders',
    { method: 'GET' },
    'Falha ao carregar pedidos'
  );

  return (data.orders ?? []).map((order) => ({
    ...order,
    total: Number(order.total ?? 0),
    items: (order.items ?? []).map((item) => ({
      ...item,
      price: Number(item.price ?? 0),
      quantity: Number(item.quantity ?? 1),
    })),
  }));
}