import { apiGet } from '@/lib/api';
import type {
  CategoryDistribution,
  DashboardOverview,
  MovementSeriesPoint,
  Product,
} from '@/types/api';

export async function fetchOverview(): Promise<DashboardOverview> {
  const { data } = await apiGet<DashboardOverview>('/dashboard/overview');
  return data;
}

export async function fetchMovementSeries(days: number): Promise<MovementSeriesPoint[]> {
  const { data } = await apiGet<MovementSeriesPoint[]>(`/dashboard/stock-movements?days=${days}`);
  return data;
}

export async function fetchCategoryDistribution(): Promise<CategoryDistribution[]> {
  const { data } = await apiGet<CategoryDistribution[]>('/dashboard/category-distribution');
  return data;
}

export async function fetchLowStockPreview(): Promise<Product[]> {
  const { data } = await apiGet<Product[]>('/dashboard/low-stock');
  return data;
}
