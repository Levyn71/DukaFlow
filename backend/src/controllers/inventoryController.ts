import type { Request, Response } from 'express';

import { getBody, getParams, getQuery } from '../middleware/validate.js';
import * as inventoryService from '../services/inventoryService.js';
import { sendData } from '../utils/apiResponse.js';
import type {
  AdjustmentInput,
  ListMovementsQuery,
  StockInInput,
  StockOutInput,
} from '../validators/inventory.js';

export async function stockIn(req: Request, res: Response) {
  const input = getBody<StockInInput>(res);
  sendData(res, await inventoryService.recordStockIn(input, req.user!.id), 201);
}

export async function stockOut(req: Request, res: Response) {
  const input = getBody<StockOutInput>(res);
  sendData(res, await inventoryService.recordStockOut(input, req.user!.id), 201);
}

export async function adjustment(req: Request, res: Response) {
  const input = getBody<AdjustmentInput>(res);
  sendData(res, await inventoryService.recordAdjustment(input, req.user!.id), 201);
}

export async function listMovements(_req: Request, res: Response) {
  const query = getQuery<ListMovementsQuery>(res);
  const { items, meta } = await inventoryService.listMovements(query);
  sendData(res, items, 200, meta);
}

export async function getMovement(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  sendData(res, await inventoryService.getMovement(id));
}
