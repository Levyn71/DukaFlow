import { prisma } from '../config/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../utils/AppError.js';
import { buildMeta, skipTake } from '../utils/pagination.js';
import { serializeProduct } from '../utils/serializers.js';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
} from '../validators/product.js';

const productInclude = { category: { select: { id: true, name: true } } } as const;

/** Low stock: in stock but at or below reorder level. */
export function lowStockWhere(): Prisma.ProductWhereInput {
  return {
    isArchived: false,
    quantity: { gt: 0, lte: prisma.product.fields.reorderLevel },
  };
}

export function outOfStockWhere(): Prisma.ProductWhereInput {
  return { isArchived: false, quantity: 0 };
}

export function inStockWhere(): Prisma.ProductWhereInput {
  return { isArchived: false, quantity: { gt: prisma.product.fields.reorderLevel } };
}

function normalizeSku(sku: string): string {
  return sku.trim().toUpperCase();
}

async function assertCategoryExists(categoryId: string) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });
  if (!category) throw AppError.badRequest('The selected category does not exist');
}

async function assertSkuAvailable(sku: string, excludeId?: string) {
  const existing = await prisma.product.findUnique({ where: { sku }, select: { id: true } });
  if (existing && existing.id !== excludeId) {
    throw AppError.conflict('DUPLICATE_SKU', `SKU "${sku}" is already used by another product`);
  }
}

export async function listProducts(query: ListProductsQuery) {
  const filters: Prisma.ProductWhereInput[] = [];

  if (!query.includeArchived) filters.push({ isArchived: false });
  if (query.categoryId) filters.push({ categoryId: query.categoryId });
  if (query.search) {
    filters.push({
      OR: [
        { name: { contains: query.search, mode: 'insensitive' } },
        { sku: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }

  // Compare columns in SQL so filtering/pagination stay correct.
  if (query.status === 'OUT_OF_STOCK') filters.push(outOfStockWhere());
  if (query.status === 'LOW_STOCK') filters.push(lowStockWhere());
  if (query.status === 'IN_STOCK') filters.push(inStockWhere());

  const where = filters.length > 0 ? { AND: filters } : {};

  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: { [query.sortBy]: query.sortDir } as Prisma.ProductOrderByWithRelationInput,
      ...skipTake(query),
    }),
    prisma.product.count({ where }),
  ]);

  return { items: rows.map(serializeProduct), meta: buildMeta(query, total) };
}

export async function getProduct(id: string) {
  const product = await prisma.product.findUnique({ where: { id }, include: productInclude });
  if (!product) throw AppError.notFound('Product not found');
  return serializeProduct(product);
}

export async function createProduct(input: CreateProductInput, userId: string) {
  const sku = normalizeSku(input.sku);
  await assertCategoryExists(input.categoryId);
  await assertSkuAvailable(sku);

  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        name: input.name,
        sku,
        description: input.description ?? null,
        categoryId: input.categoryId,
        purchasePrice: input.purchasePrice,
        sellingPrice: input.sellingPrice,
        quantity: input.quantity,
        reorderLevel: input.reorderLevel,
        unit: input.unit,
        imageUrl: input.imageUrl ?? null,
      },
      include: productInclude,
    });

    // Opening stock must be auditable like every other quantity change.
    if (input.quantity > 0) {
      await tx.stockMovement.create({
        data: {
          productId: created.id,
          userId,
          movementType: 'STOCK_IN',
          quantity: input.quantity,
          previousQuantity: 0,
          newQuantity: input.quantity,
          notes: 'Opening stock recorded when the product was created',
        },
      });
    }

    return created;
  });

  return serializeProduct(product);
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, sku: true } });
  if (!existing) throw AppError.notFound('Product not found');

  const sku = input.sku ? normalizeSku(input.sku) : undefined;
  if (sku) await assertSkuAvailable(sku, id);
  if (input.categoryId) await assertCategoryExists(input.categoryId);

  const product = await prisma.product.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(sku !== undefined ? { sku } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.purchasePrice !== undefined ? { purchasePrice: input.purchasePrice } : {}),
      ...(input.sellingPrice !== undefined ? { sellingPrice: input.sellingPrice } : {}),
      ...(input.reorderLevel !== undefined ? { reorderLevel: input.reorderLevel } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
    },
    include: productInclude,
  });

  return serializeProduct(product);
}

/** Archives, never deletes: movements reference the row. */
export async function archiveProduct(id: string) {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw AppError.notFound('Product not found');

  const product = await prisma.product.update({
    where: { id },
    data: { isArchived: true },
    include: productInclude,
  });
  return serializeProduct(product);
}
