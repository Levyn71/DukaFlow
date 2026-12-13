import type { Request, Response } from 'express';

import { getQuery } from '../middleware/validate.js';
import { listLowStock, listOutOfStock } from '../services/alertService.js';
import { sendData } from '../utils/apiResponse.js';
import type { ListProductsQuery } from '../validators/product.js';

export async function lowStock(_req: Request, res: Response) {
  const query = getQuery<Omit<ListProductsQuery, 'status'>>(res);
  const { items, meta } = await listLowStock(query);
  sendData(res, items, 200, meta);
}

export async function outOfStock(_req: Request, res: Response) {
  const query = getQuery<Omit<ListProductsQuery, 'status'>>(res);
  const { items, meta } = await listOutOfStock(query);
  sendData(res, items, 200, meta);
}
