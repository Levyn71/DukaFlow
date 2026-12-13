import type { Response } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';

import { env } from '../config/env.js';
import type { Role } from '../generated/prisma/enums.js';

export const SESSION_COOKIE = 'dukaflow_session';

const TOKEN_ISSUER = 'dukaflow-api';
const TOKEN_AUDIENCE = 'dukaflow-web';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type SessionPayload = {
  sub: string;
  name: string;
  email: string;
  role: Role;
};

export function signSessionToken(user: SessionUser): string {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    },
  );
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    if (typeof payload === 'string' || !payload.sub) return null;
    if (payload.role !== 'ADMIN' && payload.role !== 'STAFF') return null;
    return {
      sub: String(payload.sub),
      name: String(payload.name ?? ''),
      email: String(payload.email ?? ''),
      role: payload.role,
    };
  } catch {
    return null;
  }
}

/** Supports the `s`, `m`, `h` and `d` units used by JWT_EXPIRES_IN. */
function parseDurationMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return 8 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * (multipliers[unit ?? 'h'] ?? 3_600_000);
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: parseDurationMs(env.JWT_EXPIRES_IN),
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
  });
}
