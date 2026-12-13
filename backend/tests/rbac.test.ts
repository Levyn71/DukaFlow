import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { createTestProduct, createTestUser, resetDatabase } from './helpers/db.ts';
import { loginAgent } from './helpers/http.ts';

const app = buildApp();

describe('authorization', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('requires authentication for protected endpoints', async () => {
    await request(app).get('/api/products').expect(401);
    await request(app).get('/api/dashboard/overview').expect(401);
    await request(app).get('/api/inventory/movements').expect(401);
  });

  it('lets staff read operational data but not administrative data', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');

    await agent.get('/api/products').expect(200);
    await agent.get('/api/dashboard/overview').expect(200);
    await agent.get('/api/inventory/movements').expect(200);

    await agent.get('/api/users').expect(403);
    await agent.get('/api/reports/inventory').expect(403);
    await agent.get('/api/reports/valuation').expect(403);
    await agent.post('/api/users').send({}).expect(403);
  });

  it('lets administrators manage users and read reports', async () => {
    await createTestUser({ email: 'admin@test.local', role: 'ADMIN' });
    const agent = await loginAgent(app, 'admin@test.local');

    const users = await agent.get('/api/users').expect(200);
    expect(users.body.data).toHaveLength(1);

    const valuation = await agent.get('/api/reports/valuation').expect(200);
    expect(valuation.body.data.totals).toMatchObject({ productCount: 0, stockUnits: 0 });

    const csv = await agent.get('/api/reports/export?type=inventory').expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('attachment; filename="dukaflow-inventory-');
    expect(csv.text.split('\r\n')[0]).toContain('SKU,Product,Category');
  });

  it('prevents an administrator from changing their own role', async () => {
    const admin = await createTestUser({ email: 'admin@test.local', role: 'ADMIN' });
    const agent = await loginAgent(app, 'admin@test.local');

    const response = await agent
      .patch(`/api/users/${admin.id}`)
      .send({ role: 'STAFF' })
      .expect(400);

    expect(response.body.error.code).toBe('INVALID_OPERATION');
  });

  it('deactivates users with movement history instead of deleting them', async () => {
    const admin = await createTestUser({ email: 'admin@test.local', role: 'ADMIN' });
    const staff = await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 5 });

    await prisma.stockMovement.create({
      data: {
        productId: product.id,
        userId: staff.id,
        movementType: 'STOCK_IN',
        quantity: 5,
        previousQuantity: 0,
        newQuantity: 5,
      },
    });

    const response = await agent.delete(`/api/users/${staff.id}`).expect(200);
    expect(response.body.data).toMatchObject({ deleted: false, deactivated: true });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
    expect(stored.isActive).toBe(false);
    expect(admin.id).not.toBe(staff.id);
  });
});
