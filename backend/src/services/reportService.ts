import { prisma } from '../config/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toCsv } from '../utils/csv.js';
import { serializeProduct } from '../utils/serializers.js';
import { movementInclude, serializeMovement } from './inventoryService.js';
import { lowStockWhere, outOfStockWhere } from './productService.js';

const productInclude = { category: { select: { id: true, name: true } } } as const;

export type ReportFilters = {
  search?: string;
  categoryId?: string;
  from?: Date;
  to?: Date;
};

function productWhere(filters: ReportFilters): Prisma.ProductWhereInput {
  const where: Prisma.ProductWhereInput = { isArchived: false };
  if (filters.categoryId) where.categoryId = filters.categoryId;
  if (filters.search) {
    where.OR = [
      { name: { contains: filters.search, mode: 'insensitive' } },
      { sku: { contains: filters.search, mode: 'insensitive' } },
    ];
  }
  return where;
}

function sumMoney(values: unknown[]): string {
  const total = values.reduce<number>((sum, value) => sum + Number(value ?? 0), 0);
  return total.toFixed(2);
}

export async function getInventoryReport(filters: ReportFilters) {
  const rows = await prisma.product.findMany({
    where: productWhere(filters),
    include: productInclude,
    orderBy: { name: 'asc' },
    take: 1000,
  });
  const products = rows.map(serializeProduct);

  return {
    products,
    totals: {
      products: products.length,
      units: products.reduce((sum, product) => sum + product.quantity, 0),
      costValue: sumMoney(products.map((product) => product.stockValue)),
      retailValue: sumMoney(
        products.map((product) => Number(product.sellingPrice) * product.quantity),
      ),
    },
  };
}

export async function getValuationReport() {
  const rows = await prisma.$queryRaw<
    {
      categoryId: string;
      categoryName: string;
      productCount: number;
      stockUnits: number;
      costValue: string;
      retailValue: string;
    }[]
  >`
    SELECT
      c.id AS "categoryId",
      c.name AS "categoryName",
      COUNT(p.id)::int AS "productCount",
      COALESCE(SUM(p.quantity), 0)::int AS "stockUnits",
      COALESCE(SUM(p.quantity * p.purchase_price), 0)::text AS "costValue",
      COALESCE(SUM(p.quantity * p.selling_price), 0)::text AS "retailValue"
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.is_archived = false
    GROUP BY c.id, c.name
    ORDER BY c.name ASC
  `;

  return {
    categories: rows,
    totals: {
      productCount: rows.reduce((sum, row) => sum + row.productCount, 0),
      stockUnits: rows.reduce((sum, row) => sum + row.stockUnits, 0),
      costValue: sumMoney(rows.map((row) => row.costValue)),
      retailValue: sumMoney(rows.map((row) => row.retailValue)),
    },
  };
}

export type ExportType = 'inventory' | 'valuation' | 'low-stock' | 'out-of-stock' | 'movements';

type CsvRow = Record<string, string | number>;

/** Builds the requested CSV entirely from live database data. */
export async function buildCsvExport(
  type: ExportType,
  filters: ReportFilters,
): Promise<{ filename: string; csv: string }> {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `dukaflow-${type}-${stamp}.csv`;

  if (type === 'inventory' || type === 'low-stock' || type === 'out-of-stock') {
    const baseWhere =
      type === 'low-stock'
        ? { AND: [lowStockWhere(), productWhere(filters)] }
        : type === 'out-of-stock'
          ? { AND: [outOfStockWhere(), productWhere(filters)] }
          : productWhere(filters);

    const rows = await prisma.product.findMany({
      where: baseWhere,
      include: productInclude,
      orderBy: { name: 'asc' },
      take: 5000,
    });

    const products = rows.map(serializeProduct);
    const csv = toCsv(products, [
      { header: 'SKU', value: (row) => row.sku },
      { header: 'Product', value: (row) => row.name },
      { header: 'Category', value: (row) => row.categoryName ?? '' },
      { header: 'Unit', value: (row) => row.unit },
      { header: 'Quantity', value: (row) => row.quantity },
      { header: 'Reorder level', value: (row) => row.reorderLevel },
      { header: 'Status', value: (row) => row.stockStatus },
      { header: 'Purchase price', value: (row) => row.purchasePrice },
      { header: 'Selling price', value: (row) => row.sellingPrice },
      { header: 'Stock value', value: (row) => row.stockValue },
    ]);

    return { filename, csv };
  }

  if (type === 'valuation') {
    const report = await getValuationReport();
    const rows: CsvRow[] = report.categories.map((row) => ({ ...row }));
    const csv = toCsv(rows, [
      { header: 'Category', value: (row) => row.categoryName },
      { header: 'Products', value: (row) => row.productCount },
      { header: 'Stock units', value: (row) => row.stockUnits },
      { header: 'Cost value', value: (row) => row.costValue },
      { header: 'Retail value', value: (row) => row.retailValue },
    ]);
    return { filename, csv };
  }

  const report = await getStockMovementReport(filters);
  const csv = toCsv(report.movements, [
    { header: 'Date', value: (row) => row.createdAt },
    { header: 'Type', value: (row) => row.movementType },
    { header: 'Product', value: (row) => row.productName },
    { header: 'SKU', value: (row) => row.productSku },
    { header: 'Quantity', value: (row) => row.quantity },
    { header: 'Previous stock', value: (row) => row.previousQuantity },
    { header: 'New stock', value: (row) => row.newQuantity },
    { header: 'Reference', value: (row) => row.referenceNumber ?? '' },
    { header: 'Recorded by', value: (row) => row.recordedBy.name },
  ]);
  return { filename, csv };
}

export function resolveRange(filters: { from?: Date; to?: Date }): { from: Date; to: Date } {
  const to = filters.to ?? new Date();
  const from =
    filters.from ??
    (() => {
      const date = new Date(to);
      date.setDate(date.getDate() - 29);
      date.setHours(0, 0, 0, 0);
      return date;
    })();
  return { from, to };
}

export async function getStockMovementReport(filters: ReportFilters) {
  const { from, to } = resolveRange(filters);
  const where: Prisma.StockMovementWhereInput = { createdAt: { gte: from, lte: to } };

  if (filters.search) {
    where.OR = [
      { referenceNumber: { contains: filters.search, mode: 'insensitive' } },
      { product: { name: { contains: filters.search, mode: 'insensitive' } } },
      { product: { sku: { contains: filters.search, mode: 'insensitive' } } },
    ];
  }

  const [rows, summary] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: movementInclude,
      orderBy: { createdAt: 'desc' },
      take: 1000,
    }),
    prisma.$queryRaw<
      { movement_type: string; count: number; quantity: number }[]
    >`
      SELECT movement_type, COUNT(*)::int AS count, COALESCE(SUM(quantity), 0)::int AS quantity
      FROM stock_movements
      WHERE created_at >= ${from} AND created_at <= ${to}
      GROUP BY movement_type
    `,
  ]);

  const summaryByType = new Map(summary.map((row) => [row.movement_type, row]));

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    movements: rows.map(serializeMovement),
    summary: {
      stockIn: summaryByType.get('STOCK_IN') ?? { count: 0, quantity: 0 },
      stockOut: summaryByType.get('STOCK_OUT') ?? { count: 0, quantity: 0 },
      adjustment: summaryByType.get('ADJUSTMENT') ?? { count: 0, quantity: 0 },
    },
    alerts: {
      lowStock: await prisma.product.count({ where: lowStockWhere() }),
      outOfStock: await prisma.product.count({ where: outOfStockWhere() }),
    },
  };
}
