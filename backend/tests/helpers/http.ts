import type { Express } from 'express';
import request from 'supertest';

import { TEST_PASSWORD } from './db.ts';

/** Returns a supertest agent that keeps the session cookie between requests. */
export function createAgent(app: Express) {
  return request.agent(app);
}

export async function loginAgent(
  app: Express,
  email: string,
  password: string = TEST_PASSWORD,
) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}
