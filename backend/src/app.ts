import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { observeHttpMetrics, renderMetrics } from './config/metrics.js';
import { checkDatabaseHealth } from './config/prisma.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { verifyRequestOrigin } from './middleware/originCheck.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/index.js';

export function buildApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: env.NODE_ENV !== 'test',
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  app.use(observeHttpMetrics);

  // Scraped by Prometheus inside the compose network; never exposed through Nginx.
  app.get('/metrics', async (_req, res) => {
    const { body, contentType } = await renderMetrics();
    res.setHeader('Content-Type', contentType);
    res.send(body);
  });

  app.get('/api/health', async (_req, res) => {
    const database = await checkDatabaseHealth();
    const healthy = database.status === 'up';
    res.status(healthy ? 200 : 503).json({
      data: {
        status: healthy ? 'ok' : 'degraded',
        uptimeSeconds: Math.round(process.uptime()),
        database: database.status,
        ...(database.latencyMs !== undefined ? { databaseLatencyMs: database.latencyMs } : {}),
        ...(database.reason ? { databaseReason: database.reason } : {}),
      },
    });
  });

  app.use('/api', apiRateLimiter, verifyRequestOrigin, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
