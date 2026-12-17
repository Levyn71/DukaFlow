import type { NextFunction, Request, Response } from 'express';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

import { checkDatabaseHealth } from './prisma.js';

// Single registry for the process. Prometheus scrapes it over the compose network
// (Nginx only proxies /api/, so /metrics is not reachable from the internet).
export const registry = new Registry();

collectDefaultMetrics({ register: registry });

const RELEASE_SHA = process.env.RELEASE_SHA ?? 'dev';

new Gauge({
  name: 'dukaflow_build_info',
  help: 'Always 1; the version label identifies the running release.',
  labelNames: ['version'],
  registers: [registry],
}).set({ version: RELEASE_SHA }, 1);

const httpRequests = new Counter({
  name: 'dukaflow_http_requests_total',
  help: 'HTTP requests handled, by method, route template and status code.',
  labelNames: ['method', 'route', 'status'],
  registers: [registry],
});

const httpDuration = new Histogram({
  name: 'dukaflow_http_request_duration_seconds',
  help: 'HTTP request duration in seconds, by method, route template and status code.',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

const dbUp = new Gauge({
  name: 'dukaflow_db_up',
  help: 'PostgreSQL reachable (1) or not (0) at scrape time.',
  registers: [registry],
  async collect() {
    const health = await checkDatabaseHealth();
    this.set(health.status === 'up' ? 1 : 0);
  },
});

new Gauge({
  name: 'dukaflow_db_query_duration_seconds',
  help: 'Latency of the SELECT 1 probe used by /api/health.',
  registers: [registry],
  async collect() {
    const health = await checkDatabaseHealth();
    if (health.status === 'up' && health.latencyMs !== undefined) {
      this.set(health.latencyMs / 1000);
    }
  },
});

// Route templates keep label cardinality bounded: /api/products/:id, never the raw URL.
// Express restores req.baseUrl while unwinding routers, so the fallback normalises the
// original URL instead of trusting baseUrl after the response finished.
const NUMERIC_OR_UUID = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function routeTemplate(req: Request): string {
  const matched = (req.route as { path?: string } | undefined)?.path;
  if (matched) return matched.startsWith('/') ? matched : `/${matched}`;

  const path = (req.originalUrl || req.url || '/').split('?')[0] ?? '/';
  const segments = path
    .split('/')
    .slice(0, 4)
    .map((segment) => (NUMERIC_OR_UUID.test(segment) ? ':id' : segment));

  return segments.join('/') || '/';
}

export function observeHttpMetrics(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/metrics') {
    next();
    return;
  }

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const seconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
    const labels = {
      method: req.method,
      route: routeTemplate(req),
      status: String(res.statusCode),
    };
    httpRequests.inc(labels);
    httpDuration.observe(labels, seconds);
  });

  next();
}

export async function renderMetrics(): Promise<{ body: string; contentType: string }> {
  return { body: await registry.metrics(), contentType: registry.contentType };
}

// Exported for tests that need to assert the gauge exists without scraping twice.
export const databaseGauge = dbUp;
