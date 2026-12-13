import { Router } from 'express';

import * as userController from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.js';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from '../validators/user.js';

export const userRouter = Router();

userRouter.use(requireAuth, requireRole('ADMIN'));

userRouter.get('/', validateQuery(listUsersQuerySchema), userController.list);
userRouter.post('/', validateBody(createUserSchema), userController.create);
userRouter.patch(
  '/:id',
  validateParams(idParamSchema),
  validateBody(updateUserSchema),
  userController.update,
);
userRouter.delete('/:id', validateParams(idParamSchema), userController.remove);
