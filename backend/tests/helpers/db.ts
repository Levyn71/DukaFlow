import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';

import { prisma } from '../../src/config/prisma';
import type { Role } from '../../src/generated/prisma/enums';

export const TEST_PASSWORD = 'TestPassword123!';

// Shared test DB: truncate before each test, run suites sequentially.
export async function resetDatabase(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "stock_movements", "products", "categories", "users" RESTART IDENTITY CASCADE',
  );
}

export async function createTestUser(
  options: { role?: Role; email?: string; name?: string; isActive?: boolean } = {},
) {
  const { role = 'ADMIN', email = `user-${randomUUID()}@test.local`, name = 'Test User' } = options;

  // Cost 4 keeps hashing fast in tests; production code uses cost 12.
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);

  return prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role,
      isActive: options.isActive ?? true,
    },
  });
}

export async function createTestCategory(name = `Category ${randomUUID().slice(0, 8)}`) {
  return prisma.category.create({ data: { name, description: 'Test category' } });
}

export async function createTestProduct(
  overrides: {
    categoryId?: string;
    quantity?: number;
    reorderLevel?: number;
    name?: string;
    sku?: string;
    purchasePrice?: number;
    sellingPrice?: number;
  } = {},
) {
  const categoryId = overrides.categoryId ?? (await createTestCategory()).id;

  return prisma.product.create({
    data: {
      name: overrides.name ?? `Product ${randomUUID().slice(0, 8)}`,
      sku: overrides.sku ?? `SKU-${randomUUID().slice(0, 8).toUpperCase()}`,
      categoryId,
      purchasePrice: overrides.purchasePrice ?? 100,
      sellingPrice: overrides.sellingPrice ?? 150,
      quantity: overrides.quantity ?? 10,
      reorderLevel: overrides.reorderLevel ?? 5,
      unit: 'pcs',
    },
  });
}
