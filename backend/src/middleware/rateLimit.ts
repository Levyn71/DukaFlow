import { rateLimit } from 'express-rate-limit';

import { env } from '../config/env.js';

const isTest = env.NODE_ENV === 'test';

/** Baseline protection for every API route. */
export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: isTest ? 10_000 : 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res
      .status(429)
      .json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } });
  },
});

// Successful logins are not counted.
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: isTest ? 10_000 : 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many sign-in attempts. Please try again in 15 minutes.',
      },
    });
  },
});
