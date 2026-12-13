import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { buildMeta, type Pagination, skipTake } from '../utils/pagination.js';
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from '../validators/category.js';

type CategoryWithCount = {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count: { products: number };
};

function serializeCategory(category: CategoryWithCount) {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    productCount: category._count.products,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

const withProductCount = {
  _count: { select: { products: { where: { isArchived: false } } } },
} as const;

export async function listCategories(query: ListCategoriesQuery) {
  const where = query.search
    ? {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' as const } },
          { description: { contains: query.search, mode: 'insensitive' as const } },
        ],
      }
    : {};

  const [rows, total] = await Promise.all([
    prisma.category.findMany({
      where,
      orderBy: { name: 'asc' },
      ...skipTake(query),
      include: withProductCount,
    }),
    prisma.category.count({ where }),
  ]);

  return {
    items: rows.map(serializeCategory),
    meta: buildMeta(query, total),
  };
}

export async function getCategory(id: string) {
  const category = await prisma.category.findUnique({ where: { id }, include: withProductCount });
  if (!category) throw AppError.notFound('Category not found');
  return serializeCategory(category);
}

async function assertNameAvailable(name: string, excludeId?: string) {
  const existing = await prisma.category.findFirst({
    where: {
      name: { equals: name, mode: 'insensitive' },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw AppError.conflict('CATEGORY_EXISTS', `A category named "${name}" already exists`);
  }
}

export async function createCategory(input: CreateCategoryInput) {
  await assertNameAvailable(input.name);
  const category = await prisma.category.create({
    data: { name: input.name, description: input.description ?? null },
    include: withProductCount,
  });
  return serializeCategory(category);
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  const existing = await prisma.category.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw AppError.notFound('Category not found');

  if (input.name) await assertNameAvailable(input.name, id);

  const category = await prisma.category.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    },
    include: withProductCount,
  });
  return serializeCategory(category);
}

/** Blocked while products reference the category. */
export async function deleteCategory(id: string) {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true } } },
  });
  if (!category) throw AppError.notFound('Category not found');

  const productCount = category._count.products;
  if (productCount > 0) {
    throw AppError.conflict(
      'CATEGORY_IN_USE',
      `This category still has ${productCount} product${productCount === 1 ? '' : 's'}. Reassign them before deleting.`,
      { productCount },
    );
  }

  await prisma.category.delete({ where: { id } });
  return { id };
}

export type CategoryListMeta = Pagination;
