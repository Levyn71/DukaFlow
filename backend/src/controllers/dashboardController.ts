import type { Request, Response } from 'express';

import { getQuery } from '../middleware/validate.js';
import * as dashboardService from '../services/dashboardService.js';
import { sendData } from '../utils/apiResponse.js';

export async function overview(_req: Request, res: Response) {
  sendData(res, await dashboardService.getOverview());
}

export async function movementSeries(_req: Request, res: Response) {
  const { days } = getQuery<{ days: number }>(res);
  sendData(res, await dashboardService.getMovementSeries(days));
}

export async function categoryDistribution(_req: Request, res: Response) {
  sendData(res, await dashboardService.getCategoryDistribution());
}

export async function lowStock(_req: Request, res: Response) {
  sendData(res, await dashboardService.getLowStockSummary());
}
