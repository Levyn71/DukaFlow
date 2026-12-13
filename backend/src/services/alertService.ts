import type { ListProductsQuery } from '../validators/product.js';
import { listProducts } from './productService.js';

/** Alerts reuse listProducts so the rule lives once. */
export async function listLowStock(query: Omit<ListProductsQuery, 'status'>) {
  return listProducts({
    ...query,
    status: 'LOW_STOCK',
    includeArchived: false,
    sortBy: 'quantity',
    sortDir: 'asc',
  });
}

export async function listOutOfStock(query: Omit<ListProductsQuery, 'status'>) {
  return listProducts({
    ...query,
    status: 'OUT_OF_STOCK',
    includeArchived: false,
    sortBy: 'name',
    sortDir: 'asc',
  });
}
