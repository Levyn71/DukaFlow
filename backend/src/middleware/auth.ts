import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { prisma } from '../config/prisma.js';
import type { Role } from '../generated/prisma/enums.js';
import { AppError } from '../utils/AppError.js';
import { SESSION_COOKIE, verifySessionToken } from '../utils/session.js';

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();
  return req.cookies?.[SESSION_COOKIE];
}

// Re-read the user per request so deactivation is immediate.
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    next(AppError.unauthorized());
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    next(AppError.unauthorized('Your session has expired. Please sign in again.'));
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    next(AppError.unauthorized('This account is no longer active.'));
    return;
  }

  req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
  next();
}

/** Role gate for administrative endpoints. Always used after requireAuth. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(AppError.unauthorized());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(AppError.forbidden());
      return;
    }
    next();
  };
}
