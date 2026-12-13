import { format, formatDistanceToNowStrict } from 'date-fns';

import type { MovementType, StockStatus } from '@/types/api';

export const CURRENCY = 'KES';

const moneyFormatter = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('en-KE');

export function formatMoney(value: string | number): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  return moneyFormatter.format(Number.isFinite(numeric) ? numeric : 0);
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatDate(value: string): string {
  return format(new Date(value), 'dd MMM yyyy');
}

export function formatDateTime(value: string): string {
  return format(new Date(value), 'dd MMM yyyy, HH:mm');
}

export function formatRelative(value: string): string {
  return `${formatDistanceToNowStrict(new Date(value))} ago`;
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  IN_STOCK: 'In stock',
  LOW_STOCK: 'Low stock',
  OUT_OF_STOCK: 'Out of stock',
};

export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  STOCK_IN: 'Stock in',
  STOCK_OUT: 'Stock out',
  ADJUSTMENT: 'Adjustment',
};

export function signedQuantity(type: MovementType, quantity: number): string {
  if (type === 'STOCK_IN') return `+${quantity}`;
  if (type === 'STOCK_OUT') return `-${quantity}`;
  return quantity > 0 ? `+${quantity}` : `${quantity}`;
}
