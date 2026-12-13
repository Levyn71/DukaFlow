import { prisma } from '../config/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../utils/AppError.js';
import { buildMeta, skipTake } from '../utils/pagination.js';
import type {
  AdjustmentInput,
  ListMovementsQuery,
  StockInInput,
  StockOutInput,
} from '../validators/inventory.js';

const MAX_ATTEMPTS = 3;

/** PostgreSQL serialisation failure (40001) or Prisma's mapped P2034. */
function isSerializationFailure(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === 'P2034' || code === '40001';
}

// Serializable + retry: concurrent stock-outs cannot oversell.
async function runSerializable<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: 'Serializable',
        timeout: 15_000,
      });
    } catch (error) {
      if (isSerializationFailure(error) && attempt < MAX_ATTEMPTS) continue;
      if (isSerializationFailure(error)) {
        throw AppError.conflict(
          'CONCURRENT_UPDATE',
          'Stock was updated by another operation. Please retry.',
        );
      }
      throw error;
    }
  }
}

export const movementInclude = {
  product: { select: { id: true, name: true, sku: true, unit: true } },
  user: { select: { id: true, name: true } },
} as const;

type MovementRecord = Prisma.StockMovementGetPayload<{ include: typeof movementInclude }>;

export function serializeMovement(movement: MovementRecord) {
  return {
    id: movement.id,
    productId: movement.productId,
    productName: movement.product.name,
    productSku: movement.product.sku,
    unit: movement.product.unit,
    movementType: movement.movementType,
    quantity: movement.quantity,
    previousQuantity: movement.previousQuantity,
    newQuantity: movement.newQuantity,
    referenceNumber: movement.referenceNumber,
    notes: movement.notes,
    recordedBy: { id: movement.user.id, name: movement.user.name },
    createdAt: movement.createdAt.toISOString(),
  };
}

async function loadProductForUpdate(tx: Prisma.TransactionClient, productId: string) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: { id: true, quantity: true, isArchived: true, unit: true },
  });
  if (!product) throw AppError.notFound('Product not found');
  if (product.isArchived) {
    throw AppError.conflict('PRODUCT_ARCHIVED', 'Archived products cannot receive stock movements');
  }
  return product;
}

export async function recordStockIn(input: StockInInput, userId: string) {
  return runSerializable(async (tx) => {
    const product = await loadProductForUpdate(tx, input.productId);
    const previousQuantity = product.quantity;
    const newQuantity = previousQuantity + input.quantity;

    // Quantity and movement commit together, or not at all.
    await tx.product.update({ where: { id: product.id }, data: { quantity: newQuantity } });

    const movement = await tx.stockMovement.create({
      data: {
        productId: product.id,
        userId,
        movementType: 'STOCK_IN',
        quantity: input.quantity,
        previousQuantity,
        newQuantity,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
        createdAt: input.occurredAt ?? new Date(),
      },
      include: movementInclude,
    });

    return serializeMovement(movement);
  });
}

export async function recordStockOut(input: StockOutInput, userId: string) {
  return runSerializable(async (tx) => {
    const product = await loadProductForUpdate(tx, input.productId);
    const previousQuantity = product.quantity;

    if (previousQuantity < input.quantity) {
      throw AppError.conflict(
        'INSUFFICIENT_STOCK',
        `Only ${previousQuantity} ${product.unit} available; ${input.quantity} requested.`,
        { available: previousQuantity, requested: input.quantity },
      );
    }

    // Guarded update: quantity can never go below zero.
    const guarded = await tx.product.updateMany({
      where: { id: product.id, quantity: { gte: input.quantity } },
      data: { quantity: { decrement: input.quantity } },
    });

    if (guarded.count === 0) {
      throw AppError.conflict(
        'INSUFFICIENT_STOCK',
        'Stock changed while the request was processed. Refresh and try again.',
      );
    }

    const newQuantity = previousQuantity - input.quantity;
    const movement = await tx.stockMovement.create({
      data: {
        productId: product.id,
        userId,
        movementType: 'STOCK_OUT',
        quantity: input.quantity,
        previousQuantity,
        newQuantity,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
        createdAt: input.occurredAt ?? new Date(),
      },
      include: movementInclude,
    });

    return serializeMovement(movement);
  });
}

/** Adjustments store the signed difference; quantity is therefore allowed to be negative. */
export async function recordAdjustment(input: AdjustmentInput, userId: string) {
  return runSerializable(async (tx) => {
    const product = await loadProductForUpdate(tx, input.productId);
    const previousQuantity = product.quantity;
    const delta = input.newQuantity - previousQuantity;

    if (delta === 0) {
      throw new AppError(400, 'ADJUSTMENT_NO_CHANGE', 'The counted quantity already matches the recorded stock');
    }

    await tx.product.update({ where: { id: product.id }, data: { quantity: input.newQuantity } });

    const movement = await tx.stockMovement.create({
      data: {
        productId: product.id,
        userId,
        movementType: 'ADJUSTMENT',
        quantity: delta,
        previousQuantity,
        newQuantity: input.newQuantity,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
        createdAt: input.occurredAt ?? new Date(),
      },
      include: movementInclude,
    });

    return serializeMovement(movement);
  });
}

export async function listMovements(query: ListMovementsQuery) {
  const filters: Prisma.StockMovementWhereInput[] = [];

  if (query.productId) filters.push({ productId: query.productId });
  if (query.movementType) filters.push({ movementType: query.movementType });
  if (query.from || query.to) {
    filters.push({
      createdAt: {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      },
    });
  }
  if (query.search) {
    filters.push({
      OR: [
        { referenceNumber: { contains: query.search, mode: 'insensitive' } },
        { notes: { contains: query.search, mode: 'insensitive' } },
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
        { product: { sku: { contains: query.search, mode: 'insensitive' } } },
      ],
    });
  }

  const where = filters.length > 0 ? { AND: filters } : {};

  const [rows, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: movementInclude,
      orderBy: { createdAt: 'desc' },
      ...skipTake(query),
    }),
    prisma.stockMovement.count({ where }),
  ]);

  return { items: rows.map(serializeMovement), meta: buildMeta(query, total) };
}

export async function getMovement(id: string) {
  const movement = await prisma.stockMovement.findUnique({
    where: { id },
    include: movementInclude,
  });
  if (!movement) throw AppError.notFound('Stock movement not found');
  return serializeMovement(movement);
}

