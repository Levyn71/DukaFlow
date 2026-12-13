import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

// Parsed input lives on res.locals; Express 5 query is read-only.
export function validateBody(schema: ZodType): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      next(result.error);
      return;
    }
    req.body = result.data;
    res.locals.body = result.data;
    next();
  };
}

export function validateQuery(schema: ZodType): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(result.error);
      return;
    }
    res.locals.query = result.data;
    next();
  };
}

export function validateParams(schema: ZodType): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(result.error);
      return;
    }
    res.locals.params = result.data;
    next();
  };
}

export function getBody<T>(res: Response): T {
  return res.locals.body as T;
}

export function getQuery<T>(res: Response): T {
  return res.locals.query as T;
}

export function getParams<T>(res: Response): T {
  return res.locals.params as T;
}
