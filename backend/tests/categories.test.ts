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

describe('categories', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('creates a category and lists it with a product count', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');

    const created = await agent
      .post('/api/categories')
      .send({ name: 'Household', description: 'Cleaning supplies' })
      .expect(201);

    expect(created.body.data).toMatchObject({ name: 'Household', productCount: 0 });

    const list = await agent.get('/api/categories').expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.meta.total).toBe(1);
  });

  it('rejects duplicate names regardless of letter case', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');

    await agent.post('/api/categories').send({ name: 'Snacks' }).expect(201);
    const duplicate = await agent.post('/api/categories').send({ name: 'snacks' }).expect(409);

    expect(duplicate.body.error.code).toBe('CATEGORY_EXISTS');
  });

  it('updates a category', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory('Old name');

    const updated = await agent
      .patch(`/api/categories/${category.id}`)
      .send({ name: 'New name', description: 'Updated' })
      .expect(200);

    expect(updated.body.data).toMatchObject({ name: 'New name', description: 'Updated' });
  });

  it('refuses to delete a category that still has products', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory();
    await createTestProduct({ categoryId: category.id });

    const response = await agent.delete(`/api/categories/${category.id}`).expect(409);
    expect(response.body.error.code).toBe('CATEGORY_IN_USE');
    expect(response.body.error.details.productCount).toBe(1);
  });

  it('deletes an empty category', async () => {
    await createTestUser({ email: 'admin@test.local' });
    const agent = await loginAgent(app, 'admin@test.local');
    const category = await createTestCategory();

    await agent.delete(`/api/categories/${category.id}`).expect(204);
    await agent.get(`/api/categories/${category.id}`).expect(404);
  });

  it('prevents staff from managing categories', async () => {
    await createTestUser({ email: 'staff@test.local', role: 'STAFF' });
    const agent = await loginAgent(app, 'staff@test.local');

    await agent.post('/api/categories').send({ name: 'Blocked' }).expect(403);
  });
});
