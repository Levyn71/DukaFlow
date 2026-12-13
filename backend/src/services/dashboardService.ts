import { prisma } from '../config/prisma.js';
import { serializeProduct } from '../utils/serializers.js';
import { movementInclude, serializeMovement } from './inventoryService.js';
import { lowStockWhere, outOfStockWhere } from './productService.js';

const productInclude = { category: { select: { id: true, name: true } } } as const;

function formatDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function getOverview() {
  const [totalProducts, totalCategories, stock, lowStockProducts, outOfStockProducts, values] =
    await Promise.all([
      prisma.product.count({ where: { isArchived: false } }),
      prisma.category.count(),
      prisma.product.aggregate({ where: { isArchived: false }, _sum: { quantity: true } }),
      prisma.product.count({ where: lowStockWhere() }),
      prisma.product.count({ where: outOfStockWhere() }),
      prisma.$queryRaw<{ cost: string; retail: string }[]>`
        SELECT
          COALESCE(SUM(quantity * purchase_price), 0)::text AS cost,
          COALESCE(SUM(quantity * selling_price), 0)::text AS retail
        FROM products
        WHERE is_archived = false
      `,
    ]);

  const [recentMovements, recentProducts, lowStockPreview] = await Promise.all([
    prisma.stockMovement.findMany({
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: movementInclude,
    }),
    prisma.product.findMany({
      where: { isArchived: false },
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: productInclude,
    }),
    prisma.product.findMany({
      where: lowStockWhere(),
      take: 5,
      orderBy: { quantity: 'asc' },
      include: productInclude,
    }),
  ]);

  return {
    totalProducts,
    totalCategories,
    totalStockUnits: stock._sum.quantity ?? 0,
    lowStockProducts,
    outOfStockProducts,
    inventoryValue: values[0]?.cost ?? '0',
    retailValue: values[0]?.retail ?? '0',
    recentMovements: recentMovements.map(serializeMovement),
    recentProducts: recentProducts.map(serializeProduct),
    lowStockPreview: lowStockPreview.map(serializeProduct),
  };
}

/** Daily stock-in / stock-out totals for the last `days` days, zero-filled. */
export async function getMovementSeries(days: number) {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (days - 1));

  const rows = await prisma.$queryRaw<
    { day: Date; stock_in: number; stock_out: number; adjustment: number }[]
  >`
    SELECT
      date_trunc('day', created_at) AS day,
      COALESCE(SUM(CASE WHEN movement_type = 'STOCK_IN' THEN quantity ELSE 0 END), 0)::int AS stock_in,
      COALESCE(SUM(CASE WHEN movement_type = 'STOCK_OUT' THEN quantity ELSE 0 END), 0)::int AS stock_out,
      COALESCE(SUM(CASE WHEN movement_type = 'ADJUSTMENT' THEN quantity ELSE 0 END), 0)::int AS adjustment
    FROM stock_movements
    WHERE created_at >= ${since}
    GROUP BY 1
    ORDER BY 1
  `;

  const byDay = new Map(rows.map((row) => [formatDay(new Date(row.day)), row]));
  const series: Array<{ date: string; stockIn: number; stockOut: number; adjustment: number }> = [];

  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(since);
    date.setDate(since.getDate() + offset);
    const key = formatDay(date);
    const row = byDay.get(key);
    series.push({
      date: key,
      stockIn: row?.stock_in ?? 0,
      stockOut: row?.stock_out ?? 0,
      adjustment: row?.adjustment ?? 0,
    });
  }

  return series;
}

export async function getCategoryDistribution() {
  return prisma.$queryRaw<
    { categoryId: string; categoryName: string; productCount: number; stockUnits: number }[]
  >`
    SELECT
      c.id AS "categoryId",
      c.name AS "categoryName",
      COUNT(p.id)::int AS "productCount",
      COALESCE(SUM(p.quantity), 0)::int AS "stockUnits"
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.is_archived = false
    GROUP BY c.id, c.name
    ORDER BY "productCount" DESC, c.name ASC
  `;
}

export async function getLowStockSummary() {
  const products = await prisma.product.findMany({
    where: lowStockWhere(),
    orderBy: [{ quantity: 'asc' }, { name: 'asc' }],
    take: 10,
    include: productInclude,
  });
  return products.map(serializeProduct);
}
