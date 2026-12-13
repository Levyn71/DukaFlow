import { Router } from 'express';

import * as categoryController from '../controllers/categoryController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { listCategoriesQuerySchema } from '../validators/category.js';
import { createCategorySchema, updateCategorySchema } from '../validators/category.js';
import { idParamSchema } from '../validators/common.js';

export const categoryRouter = Router();

categoryRouter.use(requireAuth);

categoryRouter.get('/', validateQuery(listCategoriesQuerySchema), categoryController.list);
categoryRouter.get('/:id', validateParams(idParamSchema), categoryController.getById);

categoryRouter.post(
  '/',
  requireRole('ADMIN'),
  validateBody(createCategorySchema),
  categoryController.create,
);
categoryRouter.patch(
  '/:id',
  requireRole('ADMIN'),
  validateParams(idParamSchema),
  validateBody(updateCategorySchema),
  categoryController.update,
);
categoryRouter.delete(
  '/:id',
  requireRole('ADMIN'),
  validateParams(idParamSchema),
  categoryController.remove,
);
