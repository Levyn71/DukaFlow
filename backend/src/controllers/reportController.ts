import type { Request, Response } from 'express';

import { getQuery } from '../middleware/validate.js';
import * as reportService from '../services/reportService.js';
import { sendData } from '../utils/apiResponse.js';
import type { ExportQuery, ReportQuery } from '../validators/report.js';

export async function inventory(_req: Request, res: Response) {
  sendData(res, await reportService.getInventoryReport(getQuery<ReportQuery>(res)));
}

export async function stockMovements(_req: Request, res: Response) {
  sendData(res, await reportService.getStockMovementReport(getQuery<ReportQuery>(res)));
}

export async function valuation(_req: Request, res: Response) {
  sendData(res, await reportService.getValuationReport());
}

export async function exportCsv(_req: Request, res: Response) {
  const query = getQuery<ExportQuery>(res);
  const { filename, csv } = await reportService.buildCsvExport(query.type, query);

  res
    .status(200)
    .setHeader('Content-Type', 'text/csv; charset=utf-8')
    .setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    .send(csv);
}
