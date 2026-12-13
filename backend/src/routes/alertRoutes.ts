import { Router } from 'express';

import * as alertController from '../controllers/alertController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { alertQuerySchema } from '../validators/alert.js';

export const alertRouter = Router();

alertRouter.use(requireAuth);

alertRouter.get('/low-stock', validateQuery(alertQuerySchema), alertController.lowStock);
alertRouter.get('/out-of-stock', validateQuery(alertQuerySchema), alertController.outOfStock);
