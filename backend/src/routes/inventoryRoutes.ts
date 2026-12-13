import { Router } from 'express';

import * as inventoryController from '../controllers/inventoryController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.js';
import {
  adjustmentSchema,
  listMovementsQuerySchema,
  stockInSchema,
  stockOutSchema,
} from '../validators/inventory.js';

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

// Staff may record movements; only the service is allowed to change stock.
inventoryRouter.post('/stock-in', validateBody(stockInSchema), inventoryController.stockIn);
inventoryRouter.post('/stock-out', validateBody(stockOutSchema), inventoryController.stockOut);
inventoryRouter.post('/adjustment', validateBody(adjustmentSchema), inventoryController.adjustment);

inventoryRouter.get(
  '/movements',
  validateQuery(listMovementsQuerySchema),
  inventoryController.listMovements,
);
inventoryRouter.get(
  '/movements/:id',
  validateParams(idParamSchema),
  inventoryController.getMovement,
);
