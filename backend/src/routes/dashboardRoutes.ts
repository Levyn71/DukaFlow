import { Router } from 'express';

import * as dashboardController from '../controllers/dashboardController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { movementSeriesQuerySchema } from '../validators/dashboard.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/overview', dashboardController.overview);
dashboardRouter.get(
  '/stock-movements',
  validateQuery(movementSeriesQuerySchema),
  dashboardController.movementSeries,
);
dashboardRouter.get('/category-distribution', dashboardController.categoryDistribution);
dashboardRouter.get('/low-stock', dashboardController.lowStock);
