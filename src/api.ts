import { clearLocalSession, getAuthToken } from './auth';
import type { ApiCartItem, CartResponse, CreateOrderRequest, CreateOrderResponse, EnrichedCatalogFile, EnrichedProductRecord, Order, OrdersResponse, Product } from './types';


const RATE_LIMIT_MESSAGE = 'Muitas requisições em sequência. Aguarde alguns segundos e tente novamente.';

export class ApiError extends Error {
  status?: number;
  isAuthError?: boolean;

  constructor(message: string, status?: number, isAuthError?: boolean) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

interface ApiErrorBody {
  message?: string;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function fetchWithTimeout(
  input: string,
  init?: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('Tempo limite excedido ao conectar com o servidor. Tente novamente.');
    }
    throw error;
  }
  finally {
    clearTimeout(timeoutId);
  }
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
    throw new ApiError('Você precisa estar logado para realizar esta ação.', 401, true);
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetchWithTimeout(input, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearLocalSession();
    throw new ApiError('Sua sessão expirou. Faça login novamente.', 401, true);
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

  if (response.status === 429) {
    throw new ApiError(RATE_LIMIT_MESSAGE, 429);
  }

  if (!response.ok) {
    throw new ApiError(data?.message || `${fallbackError}: ${response.status}`, response.status);
  }

  if (data === null) {
    throw new ApiError(`${fallbackError}: resposta inválida do servidor.`, response.status);
  }

  return data;
}

export async function fetchProducts(): Promise<Product[]> {
  const response = await fetchWithTimeout('/api/products');
  const data = await parseJson<Product[] | ApiErrorBody>(response);

  if (response.status === 429) {
    throw new ApiError(RATE_LIMIT_MESSAGE, 429);
  }

  if (!response.ok) {
    const message = data && !Array.isArray(data) ? data.message : undefined;
    throw new ApiError(message || `Falha ao carregar catálogo: ${response.status}`, response.status);
  }

  if (!Array.isArray(data)) {
    throw new ApiError('Resposta inválida ao carregar catálogo.', response.status);
  }

  return data.map((product) => ({
    ...product,
    id: toSafeNumber(product.id),
    price: toSafeNumber(product.price),
  }));
}

export type SemanticSearchProduct = Product & {
  score: number;
};

export async function searchProducts(query: string): Promise<SemanticSearchProduct[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const response = await fetchWithTimeout(`/api/search?q=${encodeURIComponent(trimmed)}`);
  const data = await parseJson<SemanticSearchProduct[] | ApiErrorBody>(response);

  if (response.status === 429) {
    throw new ApiError(RATE_LIMIT_MESSAGE, 429);
  }

  if (!response.ok) {
    const message = data && !Array.isArray(data) ? data.message : undefined;
    throw new ApiError(message || `Falha na busca semântica: ${response.status}`, response.status);
  }

  if (!Array.isArray(data)) {
    throw new ApiError('Resposta inválida na busca semântica.', response.status);
  }

  return data.map((product) => ({
    ...product,
    id: toSafeNumber(product.id),
    price: toSafeNumber(product.price),
    score: toSafeNumber(product.score),
  }));
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatProductCard {
  id: number;
  name: string;
  category: string;
  price: number;
  stock: number;
  image: string;
}

export interface ChatResponse {
  answer: string;
  products: ChatProductCard[];
  grounded: boolean;
}

export async function askAssistant(
  message: string,
  history: ChatHistoryMessage[] = []
): Promise<ChatResponse> {
  const trimmed = message.trim();
  if (!trimmed) {
    throw new ApiError('Informe uma mensagem para o assistente.', 400);
  }

  const response = await fetchWithTimeout(
    '/api/chat',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: trimmed,
        history,
      }),
    },
    25000
  );

  const data = await parseJson<Partial<ChatResponse> & ApiErrorBody>(response);

  if (response.status === 429) {
    throw new ApiError(RATE_LIMIT_MESSAGE, 429);
  }

  if (!response.ok) {
    throw new ApiError(
      data?.message || `Falha ao consultar o assistente: ${response.status}`,
      response.status
    );
  }

  if (!data || typeof data.answer !== 'string') {
    throw new ApiError('Resposta inválida do assistente.', response.status);
  }

  const products: ChatProductCard[] = Array.isArray(data.products)
    ? data.products
        .filter((item): item is ChatProductCard => Boolean(item && typeof item === 'object'))
        .map((product) => ({
          id: toSafeNumber(product.id),
          name: typeof product.name === 'string' ? product.name : '',
          category: typeof product.category === 'string' ? product.category : '',
          price: toSafeNumber(product.price),
          stock: toSafeNumber(product.stock),
          image: typeof product.image === 'string' ? product.image : '',
        }))
        .filter((product) => product.id > 0 && product.name.length > 0)
    : [];

  return {
    answer: data.answer,
    products,
    grounded: Boolean(data.grounded),
  };
}

export async function fetchCart(): Promise<ApiCartItem[]> {
  const data = await authRequestJson<CartResponse>(
    '/api/cart',
    { method: 'GET' },
    'Falha ao carregar carrinho'
  );

  if (!Array.isArray(data.items)) {
    throw new ApiError('Resposta inválida ao carregar carrinho.');
  }

  return data.items.map((item) => ({
    ...item,
    id: toSafeNumber(item.id),
    price: toSafeNumber(item.price),
    quantity: toSafeNumber(item.quantity, 1),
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

  if (response.status === 429) {
    throw new ApiError(RATE_LIMIT_MESSAGE, 429);
  }

  if (!response.ok) {
    const data = await parseJson<ApiErrorBody>(response);
    throw new ApiError(data?.message || `Falha ao limpar carrinho: ${response.status}`, response.status);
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
    total: toSafeNumber(data.total, 0),
  };
}

export async function fetchEnrichedCatalog(): Promise<Map<number, EnrichedProductRecord>> {
  try {
    const response = await fetchWithTimeout('/data/products-enriched.json', undefined, 5000);
    if (!response.ok) {
      return new Map();
    }

    const data = await parseJson<Partial<EnrichedCatalogFile>>(response);
    if (!Array.isArray(data?.items)) {
      return new Map();
    }

    const map = new Map<number, EnrichedProductRecord>();
    for (const item of data.items) {
      if (item && Number.isFinite(item.id)) {
        map.set(item.id, item);
      }
    }

    return map;
  } catch (error) {
    console.warn('Catálogo enriquecido indisponível:', error);
    return new Map();
  }
}

export async function fetchOrders(): Promise<Order[]> {
  const data = await authRequestJson<OrdersResponse>(
    '/api/orders',
    { method: 'GET' },
    'Falha ao carregar pedidos'
  );

  if (!Array.isArray(data.orders)) {
    throw new ApiError('Resposta inválida ao carregar pedidos.');
  }

  return data.orders.map((order) => ({
    ...order,
    total: toSafeNumber(order.total, 0),
    items: Array.isArray(order.items)
      ? order.items.map((item) => ({
        ...item,
        price: toSafeNumber(item.price, 0),
        quantity: toSafeNumber(item.quantity, 1),
      }))
      : [],
  }));
}
