import type { NextFunction, Request, Response } from 'express';

import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Reject cross-origin cookie-auth writes (CSRF defence-in-depth). */
export function verifyRequestOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (env.NODE_ENV === 'test' || !MUTATING_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }

  const allowedOrigins = env.FRONTEND_URL.split(',').map((value) => value.trim());
  if (!allowedOrigins.includes(origin)) {
    next(new AppError(403, 'CSRF_REJECTED', 'Requests from this origin are not allowed'));
    return;
  }

  next();
}
