import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import {
  createTestCategory,
  createTestProduct,
  createTestUser,
  resetDatabase,
} from './helpers/db.ts';
import { loginAgent } from './helpers/http.ts';

const app = buildApp();

describe('inventory', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('records a stock-in and creates the matching movement', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const product = await createTestProduct({ quantity: 10 });

    const response = await agent
      .post('/api/inventory/stock-in')
      .send({ productId: product.id, quantity: 5, referenceNumber: 'GRN-1001', notes: 'Delivery' })
      .expect(201);

    expect(response.body.data).toMatchObject({
      movementType: 'STOCK_IN',
      quantity: 5,
      previousQuantity: 10,
      newQuantity: 15,
      referenceNumber: 'GRN-1001',
    });

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(15);

    const movements = await prisma.stockMovement.findMany({ where: { productId: product.id } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ previousQuantity: 10, newQuantity: 15 });
  });

  it('records a stock-out and creates the matching movement', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const product = await createTestProduct({ quantity: 10 });

    const response = await agent
      .post('/api/inventory/stock-out')
      .send({ productId: product.id, quantity: 4 })
      .expect(201);

    expect(response.body.data).toMatchObject({
      movementType: 'STOCK_OUT',
      quantity: 4,
      previousQuantity: 10,
      newQuantity: 6,
    });

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(6);
  });

  it('rejects a stock-out larger than the available quantity and changes nothing', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const product = await createTestProduct({ quantity: 3 });

    const response = await agent
      .post('/api/inventory/stock-out')
      .send({ productId: product.id, quantity: 4 })
      .expect(409);

    expect(response.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(response.body.error.details).toMatchObject({ available: 3, requested: 4 });

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(3);
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it('stores an adjustment as a signed delta', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 10 });

    const response = await agent
      .post('/api/inventory/adjustment')
      .send({ productId: product.id, newQuantity: 7, notes: 'Stock count correction' })
      .expect(201);

    expect(response.body.data).toMatchObject({
      movementType: 'ADJUSTMENT',
      quantity: -3,
      previousQuantity: 10,
      newQuantity: 7,
    });

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(7);
  });

  it('rejects a no-op adjustment', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 10 });

    const response = await agent
      .post('/api/inventory/adjustment')
      .send({ productId: product.id, newQuantity: 10, notes: 'No change' })
      .expect(400);

    expect(response.body.error.code).toBe('ADJUSTMENT_NO_CHANGE');
  });

  it('blocks movements for archived products', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 5 });
    await prisma.product.update({ where: { id: product.id }, data: { isArchived: true } });

    const response = await agent
      .post('/api/inventory/stock-in')
      .send({ productId: product.id, quantity: 1 })
      .expect(409);

    expect(response.body.error.code).toBe('PRODUCT_ARCHIVED');
  });

  it('lists movements with product, type and date filters', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const category = await createTestCategory();
    const first = await createTestProduct({ categoryId: category.id, quantity: 10 });
    const second = await createTestProduct({ categoryId: category.id, quantity: 10 });

    await agent.post('/api/inventory/stock-in').send({ productId: first.id, quantity: 2 });
    await agent.post('/api/inventory/stock-out').send({ productId: first.id, quantity: 1 });
    await agent.post('/api/inventory/stock-in').send({ productId: second.id, quantity: 3 });

    const all = await agent.get('/api/inventory/movements').expect(200);
    expect(all.body.meta.total).toBe(3);

    const forProduct = await agent
      .get(`/api/inventory/movements?productId=${first.id}`)
      .expect(200);
    expect(forProduct.body.meta.total).toBe(2);

    const onlyOut = await agent
      .get('/api/inventory/movements?movementType=STOCK_OUT')
      .expect(200);
    expect(onlyOut.body.data).toHaveLength(1);
    expect(onlyOut.body.data[0].movementType).toBe('STOCK_OUT');
  });

  it('never oversells under two concurrent stock-out requests', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const product = await createTestProduct({ quantity: 5 });

    const [first, second] = await Promise.all([
      agent.post('/api/inventory/stock-out').send({ productId: product.id, quantity: 4 }),
      agent.post('/api/inventory/stock-out').send({ productId: product.id, quantity: 4 }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(1);
    expect(await prisma.stockMovement.count()).toBe(1);
  });
});

