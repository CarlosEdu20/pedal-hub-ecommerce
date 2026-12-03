import { clearLocalSession, getAuthToken } from './auth';
import type {
  ApiCartItem,
  CartResponse,
  CreateOrderRequest,
  CreateOrderResponse,
  Product,
  Order,
  OrdersResponse,
} from './types';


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

export async function fetchProducts(): Promise<Product[]> {
  const response = await fetch('/api/products');

  if (!response.ok) {
    throw new Error(`Falha ao carregar catálogo: ${response.status}`);
  }

  const data: Product[] = await response.json();

  return data.map((product) => ({
    ...product,
    id: Number(product.id),
    price: Number(product.price),
  }));
}

export async function fetchCart(): Promise<ApiCartItem[]> {
  const response = await authFetch('/api/cart', { method: 'GET' });
  const data = (await response.json().catch(() => null)) as CartResponse | null;

  if (!response.ok) {
    throw new Error(
      data?.message || `Falha ao carregar carrinho: ${response.status}`
    );
  }

  return (data?.items ?? []).map((item) => ({
    ...item,
    id: Number(item.id),
    price: Number(item.price),
    quantity: Number(item.quantity),
  }));
}

export async function saveCart(items: ApiCartItem[]): Promise<CartResponse> {
  const response = await authFetch('/api/cart', {
    method: 'PUT',
    body: JSON.stringify({ items }),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message || `Falha ao salvar carrinho: ${response.status}`
    );
  }

  return data as CartResponse;
}

export async function clearCart(): Promise<void> {
  const response = await authFetch('/api/cart', { method: 'DELETE' });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message || `Falha ao limpar carrinho: ${response.status}`
    );
  }
}

export async function createOrder(
  payload: CreateOrderRequest
): Promise<CreateOrderResponse> {
  const response = await authFetch('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      data?.message || `Falha ao enviar pedido: ${response.status}`
    );
  }

  return data as CreateOrderResponse;
}

export async function fetchOrders(): Promise<Order[]> {
  const response = await authFetch('/api/orders', { method: 'GET' });
  const data = (await response.json().catch(() => null)) as OrdersResponse | null;

  if (!response.ok) {
    throw new Error(
      data?.message || `Falha ao carregar pedidos: ${response.status}`
    );
  }

  return (data?.orders ?? []).map((order) => ({
    ...order,
    total: Number(order.total ?? 0),
    items: (order.items ?? []).map((item) => ({
      ...item,
      price: Number(item.price ?? 0),
      quantity: Number(item.quantity ?? 1),
    })),
  }));
}