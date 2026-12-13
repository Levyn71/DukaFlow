import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { createTestCategory, createTestProduct, createTestUser, resetDatabase } from './helpers/db.ts';
import { loginAgent } from './helpers/http.ts';

const app = buildApp();

describe('products', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates a product and records its opening stock as a movement', async () => {
    await createTestUser({ email: 'admin@test.local', role: 'ADMIN' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory('Beverages');

    const response = await agent
      .post('/api/products')
      .send({
        name: 'Tea Leaves 250g',
        sku: 'tea-250',
        categoryId: category.id,
        purchasePrice: 210,
        sellingPrice: 280,
        quantity: 40,
        reorderLevel: 10,
        unit: 'packet',
      })
      .expect(201);

    expect(response.body.data).toMatchObject({
      sku: 'TEA-250',
      quantity: 40,
      stockStatus: 'IN_STOCK',
      categoryName: 'Beverages',
    });

    const movements = await prisma.stockMovement.findMany();
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      movementType: 'STOCK_IN',
      quantity: 40,
      previousQuantity: 0,
      newQuantity: 40,
    });
  });

  it('rejects a duplicate SKU with a 409 conflict', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory();

    const payload = {
      name: 'Sugar 2kg',
      sku: 'SUG-2K',
      categoryId: category.id,
      purchasePrice: 300,
      sellingPrice: 370,
    };

    await agent.post('/api/products').send(payload).expect(201);
    const duplicate = await agent
      .post('/api/products')
      .send({ ...payload, sku: 'sug-2k' })
      .expect(409);

    expect(duplicate.body.error.code).toBe('DUPLICATE_SKU');
  });

  it('rejects negative prices and missing required fields', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory();

    const negative = await agent
      .post('/api/products')
      .send({
        name: 'Invalid product',
        sku: 'INV-1',
        categoryId: category.id,
        purchasePrice: -10,
        sellingPrice: 100,
      })
      .expect(400);
    expect(negative.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await agent.post('/api/products').send({ name: 'No category' }).expect(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('prevents staff from creating products', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');
    const category = await createTestCategory();

    await agent
      .post('/api/products')
      .send({
        name: 'Blocked product',
        sku: 'BLK-1',
        categoryId: category.id,
        purchasePrice: 10,
        sellingPrice: 20,
      })
      .expect(403);
  });

  it('updates catalog fields but never quantity through the products endpoint', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 12 });

    const response = await agent
      .patch(`/api/products/${product.id}`)
      .send({ sellingPrice: 199.5, quantity: 999 })
      .expect(200);

    expect(response.body.data.sellingPrice).toBe('199.50');
    expect(response.body.data.quantity).toBe(12);

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.quantity).toBe(12);
  });

  it('paginates, searches and filters by stock status', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory();

    await createTestProduct({ categoryId: category.id, name: 'Low item', quantity: 2, reorderLevel: 5 });
    await createTestProduct({ categoryId: category.id, name: 'Healthy item', quantity: 50, reorderLevel: 5 });
    await createTestProduct({ categoryId: category.id, name: 'Empty item', quantity: 0, reorderLevel: 5 });

    const page = await agent.get('/api/products?page=1&pageSize=2').expect(200);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });

    const search = await agent.get('/api/products?search=healthy').expect(200);
    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0].name).toBe('Healthy item');

    const low = await agent.get('/api/products?status=LOW_STOCK').expect(200);
    expect(low.body.data.map((item: { name: string }) => item.name)).toEqual(['Low item']);
  });

  it('archives instead of deleting so movement history survives', async () => {
    const admin = await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const product = await createTestProduct({ quantity: 5 });

    await prisma.stockMovement.create({
      data: {
        productId: product.id,
        userId: admin.id,
        movementType: 'STOCK_IN',
        quantity: 5,
        previousQuantity: 0,
        newQuantity: 5,
      },
    });

    const response = await agent.delete(`/api/products/${product.id}`).expect(200);
    expect(response.body.data.isArchived).toBe(true);

    const visible = await agent.get('/api/products').expect(200);
    expect(visible.body.data).toHaveLength(0);

    const withArchived = await agent.get('/api/products?includeArchived=true').expect(200);
    expect(withArchived.body.data).toHaveLength(1);

    expect(await prisma.stockMovement.count()).toBe(1);
  });
});
