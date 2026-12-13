import { Router } from 'express';

import * as reportController from '../controllers/reportController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { exportQuerySchema, reportQuerySchema } from '../validators/report.js';

export const reportRouter = Router();

// Reports expose cost/margin information, so they are administrator-only.
reportRouter.use(requireAuth, requireRole('ADMIN'));

reportRouter.get('/inventory', validateQuery(reportQuerySchema), reportController.inventory);
reportRouter.get(
  '/stock-movements',
  validateQuery(reportQuerySchema),
  reportController.stockMovements,
);
reportRouter.get('/valuation', reportController.valuation);
reportRouter.get('/export', validateQuery(exportQuerySchema), reportController.exportCsv);
