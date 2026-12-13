import { api, apiGet, buildQuery } from '@/lib/api';
import type { Category } from '@/types/api';

export type CategoryPayload = { name: string; description?: string | null };

export function listCategories(
  params: { page?: number; pageSize?: number; search?: string } = {},
  signal?: AbortSignal,
) {
  return apiGet<Category[]>(`/categories${buildQuery(params)}`, signal);
}

export async function createCategory(payload: CategoryPayload): Promise<Category> {
  const { data } = await api<Category>('/categories', { method: 'POST', json: payload });
  return data;
}

export async function updateCategory(id: string, payload: CategoryPayload): Promise<Category> {
  const { data } = await api<Category>(`/categories/${id}`, { method: 'PATCH', json: payload });
  return data;
}

export async function deleteCategory(id: string): Promise<void> {
  await api<void>(`/categories/${id}`, { method: 'DELETE' });
}
