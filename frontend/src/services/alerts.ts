import { apiGet, buildQuery } from '@/lib/api';
import type { Product } from '@/types/api';

export type AlertParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  categoryId?: string;
};

export function listLowStock(params: AlertParams = {}, signal?: AbortSignal) {
  return apiGet<Product[]>(`/alerts/low-stock${buildQuery(params)}`, signal);
}

export function listOutOfStock(params: AlertParams = {}, signal?: AbortSignal) {
  return apiGet<Product[]>(`/alerts/out-of-stock${buildQuery(params)}`, signal);
}
