import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

type PrismaLikeError = { code?: string; meta?: { target?: string[] } };

// One error envelope: { error: { code, message, details? } }.
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  const prismaError = error as PrismaLikeError;
  const message = error instanceof Error ? error.message : '';
  const databaseUnavailable =
    ['P1000', 'P1001', 'P1002', 'P1008', 'P1017'].includes(prismaError?.code ?? '') ||
    /can't reach database|authentication failed|ECONNREFUSED/i.test(message);

  if (databaseUnavailable) {
    logger.error({ err: error, method: req.method, url: req.originalUrl }, 'Database unavailable');
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'The database is unavailable. Check the server and DATABASE_URL, then retry.',
      },
    });
    return;
  }

  if (prismaError?.code === 'P2002') {
    res.status(409).json({
      error: {
        code: 'DUPLICATE_VALUE',
        message: 'A record with this value already exists',
        details: { fields: prismaError.meta?.target ?? [] },
      },
    });
    return;
  }
  if (prismaError?.code === 'P2025') {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resource not found' } });
    return;
  }

  logger.error({ err: error, method: req.method, url: req.originalUrl }, 'Unhandled error');
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
}
