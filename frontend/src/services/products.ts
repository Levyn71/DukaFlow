import { api, apiGet, buildQuery } from '@/lib/api';
import type { Product, StockStatus } from '@/types/api';

export type ProductListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  categoryId?: string;
  status?: StockStatus;
  includeArchived?: boolean;
  sortBy?: 'name' | 'sku' | 'quantity' | 'sellingPrice' | 'createdAt';
  sortDir?: 'asc' | 'desc';
};

export type ProductPayload = {
  name: string;
  sku: string;
  description?: string | null;
  categoryId: string;
  purchasePrice: number;
  sellingPrice: number;
  quantity?: number;
  reorderLevel: number;
  unit: string;
  imageUrl?: string | null;
  isArchived?: boolean;
};

export function listProducts(params: ProductListParams, signal?: AbortSignal) {
  return apiGet<Product[]>(`/products${buildQuery(params)}`, signal);
}

export async function getProduct(id: string): Promise<Product> {
  const { data } = await api<Product>(`/products/${id}`);
  return data;
}

export async function createProduct(payload: ProductPayload): Promise<Product> {
  const { data } = await api<Product>('/products', { method: 'POST', json: payload });
  return data;
}

export async function updateProduct(
  id: string,
  payload: Partial<Omit<ProductPayload, 'quantity'>>,
): Promise<Product> {
  const { data } = await api<Product>(`/products/${id}`, { method: 'PATCH', json: payload });
  return data;
}

export async function archiveProduct(id: string): Promise<Product> {
  const { data } = await api<Product>(`/products/${id}`, { method: 'DELETE' });
  return data;
}
