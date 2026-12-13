import { api, apiGet, buildQuery } from '@/lib/api';
import type { MovementType, StockMovement } from '@/types/api';

export type MovementParams = {
  page?: number;
  pageSize?: number;
  productId?: string;
  movementType?: MovementType;
  from?: string;
  to?: string;
  search?: string;
};

export type StockInPayload = {
  productId: string;
  quantity: number;
  referenceNumber?: string | null;
  notes?: string | null;
  occurredAt?: string;
};

export type AdjustmentPayload = {
  productId: string;
  newQuantity: number;
  referenceNumber?: string | null;
  notes: string;
};

export async function recordStockIn(payload: StockInPayload): Promise<StockMovement> {
  const { data } = await api<StockMovement>('/inventory/stock-in', {
    method: 'POST',
    json: payload,
  });
  return data;
}

export async function recordStockOut(payload: StockInPayload): Promise<StockMovement> {
  const { data } = await api<StockMovement>('/inventory/stock-out', {
    method: 'POST',
    json: payload,
  });
  return data;
}

export async function recordAdjustment(payload: AdjustmentPayload): Promise<StockMovement> {
  const { data } = await api<StockMovement>('/inventory/adjustment', {
    method: 'POST',
    json: payload,
  });
  return data;
}

export function listMovements(params: MovementParams, signal?: AbortSignal) {
  return apiGet<StockMovement[]>(`/inventory/movements${buildQuery(params)}`, signal);
}

export async function getMovement(id: string): Promise<StockMovement> {
  const { data } = await api<StockMovement>(`/inventory/movements/${id}`);
  return data;
}
