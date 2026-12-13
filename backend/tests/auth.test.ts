import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app';
import { createTestUser, resetDatabase, TEST_PASSWORD } from './helpers/db.ts';
import { loginAgent } from './helpers/http.ts';

const app = buildApp();

describe('authentication', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('sets an HttpOnly session cookie for valid credentials', async () => {
    const user = await createTestUser({ role: 'ADMIN', email: 'admin@test.local' });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: TEST_PASSWORD })
      .expect(200);

    expect(response.body.data.user).toMatchObject({
      id: user.id,
      email: 'admin@test.local',
      role: 'ADMIN',
    });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');

    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('dukaflow_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('rejects an incorrect password with a generic message', async () => {
    await createTestUser({ email: 'admin@test.local' });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'wrong-password' })
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(response.body.error.message).toBe('Invalid email or password');
  });

  it('rejects unknown emails with the same message (no account enumeration)', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@test.local', password: 'whatever123' })
      .expect(401);

    expect(response.body.error.message).toBe('Invalid email or password');
  });

  it('refuses deactivated accounts', async () => {
    await createTestUser({ email: 'inactive@test.local', isActive: false });

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'inactive@test.local', password: TEST_PASSWORD })
      .expect(401);
  });

  it('validates the request body', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unauthenticated access to /api/auth/me', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });

  it('returns the current user for an authenticated session', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF', name: 'Staff Member' });
    const agent = await loginAgent(app, 'staff@test.local');

    const response = await agent.get('/api/auth/me').expect(200);
    expect(response.body.data.user).toMatchObject({ email: 'staff@test.local', role: 'STAFF' });
  });

  it('clears the session on logout', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'admin@test.local', password: TEST_PASSWORD });

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });
});
