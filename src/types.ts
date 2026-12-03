export type ProductCategory = 'Bicicletas' | 'Acessórios' | 'Vestuário';

export interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  category: ProductCategory;
  image: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface ApiCartItem {
  id: number;
  name: string;
  price: number;
  image?: string;
  quantity: number;
}

export interface CartResponse {
  userId: string;
  items: ApiCartItem[];
  updatedAt?: string | null;
  message?: string;
}

export interface OrderItemPayload {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface CreateOrderRequest {
  customerName?: string;
  customerEmail?: string;
  items: OrderItemPayload[];
}

export interface CreateOrderResponse {
  message: string;
  orderId: string;
  userId?: string;
  status: string;
  total: number;
}