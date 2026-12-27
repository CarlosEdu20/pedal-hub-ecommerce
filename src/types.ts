export type ProductCategory = 'Bicicletas' | 'Acessórios' | 'Vestuário';

export interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  category: ProductCategory;
  image: string;
  enrichment?: EnrichedProductRecord;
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

export interface CreateOrderResponse {
  message: string;
  orderId: string;
  userId?: string;
  status: string;
  total: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface CreateOrderRequest {
  customerName?: string;
  customerEmail?: string;
  items: OrderItem[];
}

export interface Order {
  orderId: string;
  userId?: string;
  customerName?: string;
  customerEmail?: string;
  status?: string;
  total: number;
  createdAt?: string;
  processedAt?: string;
  rejectionReason?: string;
  items: OrderItem[];
}

export interface OrdersResponse {
  userId: string;
  orders: Order[];
  message?: string;
}

export interface ProductFaqItem {
  question: string;
  answer: string;
}

export interface EnrichedProductRecord {
  id: number;
  sourceHash: string;
  updatedAt: string;
  shortSummary: string;
  detailedDescription: string;
  highlights: string[];
  idealFor: string[];
  searchSynonyms: string[];
  faq: ProductFaqItem[];
}

export interface EnrichedCatalogFile {
  generatedAt: string;
  modelId: string;
  items: EnrichedProductRecord[];
}