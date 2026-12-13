import { Router } from 'express';

import { alertRouter } from './alertRoutes.js';
import { authRouter } from './authRoutes.js';
import { categoryRouter } from './categoryRoutes.js';
import { dashboardRouter } from './dashboardRoutes.js';
import { inventoryRouter } from './inventoryRoutes.js';
import { productRouter } from './productRoutes.js';
import { reportRouter } from './reportRoutes.js';
import { userRouter } from './userRoutes.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/products', productRouter);
apiRouter.use('/categories', categoryRouter);
apiRouter.use('/inventory', inventoryRouter);
apiRouter.use('/alerts', alertRouter);
apiRouter.use('/reports', reportRouter);
apiRouter.use('/users', userRouter);
