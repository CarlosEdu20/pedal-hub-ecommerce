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

export interface OrderItemPayload {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface CreateOrderRequest {
  customerName: string;
  customerEmail: string;
  items: OrderItemPayload[];
}

export interface CreateOrderResponse {
  message: string;
  orderId: string;
  status: string;
  total: number;
}