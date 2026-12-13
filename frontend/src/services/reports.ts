import { apiGet, buildQuery, downloadCsv } from '@/lib/api';
import type { InventoryReport, StockMovementReport, ValuationReport } from '@/types/api';

export type ReportParams = {
  search?: string;
  categoryId?: string;
  from?: string;
  to?: string;
};

export async function fetchInventoryReport(params: ReportParams = {}): Promise<InventoryReport> {
  const { data } = await apiGet<InventoryReport>(`/reports/inventory${buildQuery(params)}`);
  return data;
}

export async function fetchValuationReport(): Promise<ValuationReport> {
  const { data } = await apiGet<ValuationReport>('/reports/valuation');
  return data;
}

export async function fetchMovementReport(params: ReportParams = {}): Promise<StockMovementReport> {
  const { data } = await apiGet<StockMovementReport>(`/reports/stock-movements${buildQuery(params)}`);
  return data;
}

export type ExportType = 'inventory' | 'valuation' | 'low-stock' | 'out-of-stock' | 'movements';

export function exportReport(type: ExportType, params: ReportParams = {}): Promise<void> {
  return downloadCsv(
    `/reports/export${buildQuery({ type, ...params })}`,
    `dukaflow-${type}.csv`,
  );
}
