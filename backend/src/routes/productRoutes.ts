import { Router } from 'express';

import * as productController from '../controllers/productController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.js';
import { createProductSchema, listProductsQuerySchema, updateProductSchema } from '../validators/product.js';

export const productRouter = Router();

productRouter.use(requireAuth);

productRouter.get('/', validateQuery(listProductsQuerySchema), productController.list);
productRouter.get('/:id', validateParams(idParamSchema), productController.getById);

productRouter.post(
  '/',
  requireRole('ADMIN'),
  validateBody(createProductSchema),
  productController.create,
);
productRouter.patch(
  '/:id',
  requireRole('ADMIN'),
  validateParams(idParamSchema),
  validateBody(updateProductSchema),
  productController.update,
);
productRouter.delete(
  '/:id',
  requireRole('ADMIN'),
  validateParams(idParamSchema),
  productController.archive,
);
