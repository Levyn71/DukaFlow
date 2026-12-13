import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app';
import {
  createTestCategory,
  createTestProduct,
  createTestUser,
  resetDatabase,
} from './helpers/db.ts';
import { loginAgent } from './helpers/http.ts';

const app = buildApp();

async function seedInventory() {
  await createTestUser({ email: 'admin@test.local', role: 'ADMIN' });
  const agent = await loginAgent(app, 'admin@test.local');
  const category = await createTestCategory('Groceries');

  const healthy = await createTestProduct({
    categoryId: category.id,
    name: 'Healthy product',
    quantity: 10,
    reorderLevel: 5,
    purchasePrice: 100,
    sellingPrice: 150,
  });
  const low = await createTestProduct({
    categoryId: category.id,
    name: 'Low product',
    quantity: 3,
    reorderLevel: 5,
    purchasePrice: 200,
    sellingPrice: 260,
  });
  const empty = await createTestProduct({
    categoryId: category.id,
    name: 'Empty product',
    quantity: 0,
    reorderLevel: 5,
    purchasePrice: 50,
    sellingPrice: 80,
  });

  return { agent, category, healthy, low, empty };
}

describe('dashboard, alerts and reports', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('computes dashboard KPIs from the database', async () => {
    const { agent } = await seedInventory();

    const response = await agent.get('/api/dashboard/overview').expect(200);
    expect(response.body.data).toMatchObject({
      totalProducts: 3,
      totalCategories: 1,
      totalStockUnits: 13,
      lowStockProducts: 1,
      outOfStockProducts: 1,
      inventoryValue: '1600.00',
      retailValue: '2280.00',
    });
  });

  it('returns a zero-filled movement series', async () => {
    const { agent } = await seedInventory();

    const response = await agent.get('/api/dashboard/stock-movements?days=7').expect(200);
    expect(response.body.data).toHaveLength(7);
    expect(response.body.data[0]).toHaveProperty('stockIn', 0);
    expect(response.body.data[0]).toHaveProperty('stockOut', 0);
  });

  it('lists low-stock and out-of-stock products separately', async () => {
    const { agent } = await seedInventory();

    const low = await agent.get('/api/alerts/low-stock').expect(200);
    expect(low.body.data).toHaveLength(1);
    expect(low.body.data[0]).toMatchObject({ name: 'Low product', stockStatus: 'LOW_STOCK' });

    const out = await agent.get('/api/alerts/out-of-stock').expect(200);
    expect(out.body.data).toHaveLength(1);
    expect(out.body.data[0]).toMatchObject({ name: 'Empty product', stockStatus: 'OUT_OF_STOCK' });
  });

  it('groups stock by category for the dashboard chart', async () => {
    const { agent } = await seedInventory();

    const response = await agent.get('/api/dashboard/category-distribution').expect(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({
      categoryName: 'Groceries',
      productCount: 3,
      stockUnits: 13,
    });
  });

  it('produces inventory and valuation reports with correct totals', async () => {
    const { agent } = await seedInventory();

    const inventory = await agent.get('/api/reports/inventory').expect(200);
    expect(inventory.body.data.totals).toMatchObject({
      products: 3,
      units: 13,
      costValue: '1600.00',
      retailValue: '2280.00',
    });

    const valuation = await agent.get('/api/reports/valuation').expect(200);
    expect(valuation.body.data.categories[0]).toMatchObject({
      categoryName: 'Groceries',
      productCount: 3,
      stockUnits: 13,
      costValue: '1600.00',
    });
    expect(valuation.body.data.totals).toMatchObject({
      productCount: 3,
      stockUnits: 13,
      costValue: '1600.00',
    });
  });

  it('exports only low-stock products in the low-stock CSV', async () => {
    const { agent } = await seedInventory();

    const response = await agent.get('/api/reports/export?type=low-stock').expect(200);
    expect(response.text).toContain('Low product');
    expect(response.text).not.toContain('Healthy product');
    expect(response.text.split('\r\n')[0]).toContain('SKU,Product,Category');
  });
});
