import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../generated/prisma/client.js';
import { env } from './env.js';

// One client for the monolith; Prisma 7 uses the pg driver adapter.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

export const prisma = new PrismaClient({
  adapter,
  log:
    env.NODE_ENV === 'development'
      ? ['warn', 'error']
      : env.NODE_ENV === 'test'
        ? []
        : ['error'],
});

export type DatabaseHealth = {
  status: 'up' | 'down';
  latencyMs?: number;
  reason?: string;
};

/** Probe used by GET /api/health — never exposes host, user or credentials. */
export async function checkDatabaseHealth(): Promise<DatabaseHealth> {
  const startedAt = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'up', latencyMs: Math.round(performance.now() - startedAt) };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : String(error);
    let reason = 'query failed';
    if (/password authentication failed/i.test(message) || code === '28P01') {
      reason = 'authentication failed';
    } else if (/database .* does not exist/i.test(message) || code === '3D000') {
      reason = 'database not found';
    } else if (/ECONNREFUSED|can't reach database/i.test(message)) {
      reason = 'not reachable';
    } else if (/timeout|ETIMEDOUT/i.test(message)) {
      reason = 'connection timed out';
    }
    return { status: 'down', reason };
  }
}
