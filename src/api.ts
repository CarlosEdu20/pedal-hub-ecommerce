import type {
  CreateOrderRequest,
  CreateOrderResponse,
  Product,
} from './types';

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

export async function createOrder(
  payload: CreateOrderRequest
): Promise<CreateOrderResponse> {
  const response = await fetch('/api/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.message || `Falha ao enviar pedido: ${response.status}`);
  }

  return data as CreateOrderResponse;
}