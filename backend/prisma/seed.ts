import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';

import { PrismaClient } from '../src/generated/prisma/client.js';

// Idempotent, deterministic demo data (development only).

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is not set. Run scripts/setup-db.ps1 first.');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value === 'CHANGE_ME') {
    throw new Error(`${name} is not configured. Run scripts/setup-env.ps1 (or db:setup) first.`);
  }
  return value;
}

/** Deterministic PRNG (mulberry32) so the demo dataset is reproducible. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(20261213);
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const daysAgo = (days: number, hour = 10) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, between(0, 59), between(0, 59), 0);
  return date;
};
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

const categories = [
  { name: 'Beverages', description: 'Tea, coffee, juices and soft drinks' },
  { name: 'Grains & Cereals', description: 'Rice, maize flour, wheat flour and pulses' },
  { name: 'Cooking Essentials', description: 'Cooking oil, sugar, salt and spices' },
  { name: 'Personal Care', description: 'Soaps, lotions and hygiene products' },
  { name: 'Household', description: 'Cleaning supplies and home essentials' },
  { name: 'Electronics Accessories', description: 'Chargers, cables and small electronics' },
  { name: 'Stationery', description: 'Exercise books, pens and office supplies' },
  { name: 'Snacks', description: 'Biscuits, crisps and confectionery' },
] as const;

type SeedProduct = {
  name: string;
  sku: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  unit: string;
  description: string;
};

const products: SeedProduct[] = [
  { name: 'Ketepa Pride Tea Leaves 250g', sku: 'BEV-TEA-250', category: 'Beverages', purchasePrice: 210, sellingPrice: 280, quantity: 48, reorderLevel: 15, unit: 'packet', description: 'Kenyan black tea, 250g packet' },
  { name: 'Nescafe Classic Coffee 100g', sku: 'BEV-COF-100', category: 'Beverages', purchasePrice: 520, sellingPrice: 650, quantity: 22, reorderLevel: 10, unit: 'jar', description: 'Instant coffee, 100g jar' },
  { name: 'Minute Maid Mango Juice 1L', sku: 'BEV-JUI-1L', category: 'Beverages', purchasePrice: 180, sellingPrice: 240, quantity: 36, reorderLevel: 12, unit: 'bottle', description: 'Mango juice, 1 litre bottle' },
  { name: 'Coca-Cola 500ml', sku: 'BEV-CC-500', category: 'Beverages', purchasePrice: 45, sellingPrice: 70, quantity: 120, reorderLevel: 48, unit: 'bottle', description: 'Carbonated soft drink, 500ml' },
  { name: 'Pembe Maize Flour 2kg', sku: 'GRA-MAI-2K', category: 'Grains & Cereals', purchasePrice: 165, sellingPrice: 205, quantity: 64, reorderLevel: 20, unit: 'packet', description: 'Fortified maize flour, 2kg' },
  { name: 'Pishori Rice 5kg', sku: 'GRA-RIC-5K', category: 'Grains & Cereals', purchasePrice: 780, sellingPrice: 950, quantity: 18, reorderLevel: 8, unit: 'bag', description: 'Aromatic pishori rice, 5kg' },
  { name: 'Ndengu Green Grams 1kg', sku: 'GRA-GRN-1K', category: 'Grains & Cereals', purchasePrice: 190, sellingPrice: 240, quantity: 7, reorderLevel: 10, unit: 'packet', description: 'Dry green grams, 1kg' },
  { name: 'Jogoo Maize Flour 1kg', sku: 'GRA-MAI-1K', category: 'Grains & Cereals', purchasePrice: 95, sellingPrice: 125, quantity: 0, reorderLevel: 15, unit: 'packet', description: 'Maize flour, 1kg' },
  { name: 'Fresh Fri Cooking Oil 1L', sku: 'COO-OIL-1L', category: 'Cooking Essentials', purchasePrice: 330, sellingPrice: 410, quantity: 42, reorderLevel: 15, unit: 'bottle', description: 'Vegetable cooking oil, 1 litre' },
  { name: 'Kabras Sugar 2kg', sku: 'COO-SUG-2K', category: 'Cooking Essentials', purchasePrice: 310, sellingPrice: 370, quantity: 31, reorderLevel: 12, unit: 'packet', description: 'Refined white sugar, 2kg' },
  { name: 'Kensalt Salt 1kg', sku: 'COO-SLT-1K', category: 'Cooking Essentials', purchasePrice: 35, sellingPrice: 55, quantity: 9, reorderLevel: 10, unit: 'packet', description: 'Iodised table salt, 1kg' },
  { name: 'Blue Band Margarine 500g', sku: 'COO-MAR-500', category: 'Cooking Essentials', purchasePrice: 260, sellingPrice: 330, quantity: 14, reorderLevel: 8, unit: 'tub', description: 'Spread, 500g tub' },
  { name: 'Safeguard Soap 175g', sku: 'PER-SAF-175', category: 'Personal Care', purchasePrice: 105, sellingPrice: 145, quantity: 56, reorderLevel: 20, unit: 'bar', description: 'Antibacterial bar soap' },
  { name: 'Colgate Toothpaste 100ml', sku: 'PER-COL-100', category: 'Personal Care', purchasePrice: 150, sellingPrice: 200, quantity: 6, reorderLevel: 12, unit: 'tube', description: 'Fluoride toothpaste, 100ml' },
  { name: 'Nivea Body Lotion 250ml', sku: 'PER-NIV-250', category: 'Personal Care', purchasePrice: 480, sellingPrice: 590, quantity: 11, reorderLevel: 6, unit: 'bottle', description: 'Moisturising lotion, 250ml' },
  { name: 'Sunlight Dishwashing Liquid 750ml', sku: 'HOU-SUN-750', category: 'Household', purchasePrice: 240, sellingPrice: 310, quantity: 25, reorderLevel: 10, unit: 'bottle', description: 'Lemon dishwashing liquid' },
  { name: 'Omo Washing Powder 1kg', sku: 'HOU-OMO-1K', category: 'Household', purchasePrice: 295, sellingPrice: 370, quantity: 4, reorderLevel: 8, unit: 'packet', description: 'Hand and machine wash powder' },
  { name: 'Jumbo Toilet Paper 10-pack', sku: 'HOU-TOI-10P', category: 'Household', purchasePrice: 420, sellingPrice: 520, quantity: 19, reorderLevel: 6, unit: 'pack', description: '2-ply toilet tissue, 10 rolls' },
  { name: 'USB-C Charging Cable 2m', sku: 'ELE-USBC-2M', category: 'Electronics Accessories', purchasePrice: 180, sellingPrice: 320, quantity: 27, reorderLevel: 10, unit: 'piece', description: 'Braided USB-C cable, 2 metres' },
  { name: 'Samsung 25W Charger', sku: 'ELE-SAM-25W', category: 'Electronics Accessories', purchasePrice: 950, sellingPrice: 1350, quantity: 8, reorderLevel: 5, unit: 'piece', description: 'Super fast charging adapter' },
  { name: 'AA Alkaline Batteries 4-pack', sku: 'ELE-AA-4PK', category: 'Electronics Accessories', purchasePrice: 160, sellingPrice: 240, quantity: 0, reorderLevel: 10, unit: 'pack', description: '1.5V alkaline batteries' },
  { name: 'A5 Exercise Book 200 pages', sku: 'STA-EXB-200', category: 'Stationery', purchasePrice: 55, sellingPrice: 85, quantity: 140, reorderLevel: 40, unit: 'piece', description: 'Ruled exercise book' },
  { name: 'Bic Ballpoint Pens 10-pack', sku: 'STA-BIC-10P', category: 'Stationery', purchasePrice: 90, sellingPrice: 140, quantity: 33, reorderLevel: 15, unit: 'pack', description: 'Blue ballpoint pens' },
  { name: 'Manila Envelopes A4 10-pack', sku: 'STA-ENV-A4', category: 'Stationery', purchasePrice: 70, sellingPrice: 110, quantity: 12, reorderLevel: 10, unit: 'pack', description: 'A4 manila envelopes' },
  { name: 'Digestive Biscuits 400g', sku: 'SNA-DIG-400', category: 'Snacks', purchasePrice: 130, sellingPrice: 180, quantity: 24, reorderLevel: 10, unit: 'packet', description: 'Whole wheat digestive biscuits' },
  { name: 'Tropical Heat Crisps 100g', sku: 'SNA-CRI-100', category: 'Snacks', purchasePrice: 60, sellingPrice: 100, quantity: 5, reorderLevel: 12, unit: 'packet', description: 'Spicy potato crisps' },
  { name: 'Cadbury Dairy Milk 80g', sku: 'SNA-CAD-080', category: 'Snacks', purchasePrice: 120, sellingPrice: 170, quantity: 16, reorderLevel: 8, unit: 'bar', description: 'Milk chocolate bar' },
  { name: 'Peanut Butter 380g', sku: 'SNA-PNB-380', category: 'Snacks', purchasePrice: 280, sellingPrice: 360, quantity: 3, reorderLevel: 6, unit: 'jar', description: 'Smooth peanut butter' },
];

const supplierNotes = ['Delivery from supplier', 'Restocked from main warehouse', 'Weekly supply run'];
const customerNotes = ['Sold at counter', 'Wholesale order', 'Walk-in customer'];
const adjustmentNotes = ['Stock count correction', 'Damaged units written off', 'Returned goods added back'];

async function main(): Promise<void> {
  const adminEmail = requireEnv('SEED_ADMIN_EMAIL').toLowerCase();
  const staffEmail = requireEnv('SEED_STAFF_EMAIL').toLowerCase();
  const [adminHash, staffHash] = await Promise.all([
    bcrypt.hash(requireEnv('SEED_ADMIN_PASSWORD'), 12),
    bcrypt.hash(requireEnv('SEED_STAFF_PASSWORD'), 12),
  ]);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { passwordHash: adminHash, role: 'ADMIN', isActive: true },
    create: {
      name: process.env.SEED_ADMIN_NAME ?? 'DukaFlow Administrator',
      email: adminEmail,
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  const staff = await prisma.user.upsert({
    where: { email: staffEmail },
    update: { passwordHash: staffHash, role: 'STAFF', isActive: true },
    create: {
      name: process.env.SEED_STAFF_NAME ?? 'DukaFlow Staff',
      email: staffEmail,
      passwordHash: staffHash,
      role: 'STAFF',
    },
  });

  const categoryIds = new Map<string, string>();
  for (const category of categories) {
    const record = await prisma.category.upsert({
      where: { name: category.name },
      update: { description: category.description },
      create: category,
    });
    categoryIds.set(category.name, record.id);
  }

  const productIds: string[] = [];
  for (const product of products) {
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Unknown category '${product.category}' in seed data`);

    // Don't reset quantities on re-seed: movements must stay consistent.
    const record = await prisma.product.upsert({
      where: { sku: product.sku },
      update: {
        name: product.name,
        description: product.description,
        categoryId,
        purchasePrice: product.purchasePrice,
        sellingPrice: product.sellingPrice,
        reorderLevel: product.reorderLevel,
        unit: product.unit,
      },
      create: {
        name: product.name,
        sku: product.sku,
        description: product.description,
        categoryId,
        purchasePrice: product.purchasePrice,
        sellingPrice: product.sellingPrice,
        quantity: product.quantity,
        reorderLevel: product.reorderLevel,
        unit: product.unit,
      },
    });
    productIds.push(record.id);
  }

  const existingMovements = await prisma.stockMovement.count();
  if (existingMovements > 0) {
    console.log(`Movements already present (${existingMovements}); skipping generation.`);
  } else {
    for (const [index, product] of products.entries()) {
      const productId = productIds[index];
      if (!productId) continue;

      let sold = Math.min(product.quantity, between(0, 8));
      const adjustment = product.quantity > 5 && random() < 0.25 ? between(-3, 3) || -1 : 0;
      let opening = product.quantity + sold - adjustment;

      // A zero-stock product still needs real history: receive units, then sell out.
      if (opening <= 0) {
        sold = between(1, 5);
        opening = product.quantity + sold - adjustment;
      }
      if (opening < sold) continue;

      type MovementEvent = {
        movementType: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
        quantity: number;
        previous: number;
        next: number;
        referenceNumber: string;
        notes: string;
        createdAt: Date;
      };

      const events: MovementEvent[] = [
        {
          movementType: 'STOCK_IN',
          quantity: opening,
          previous: 0,
          next: opening,
          referenceNumber: `GRN-${between(1000, 9999)}`,
          notes: pick(supplierNotes),
          createdAt: daysAgo(between(40, 70)),
        },
      ];

      if (sold > 0) {
        events.push({
          movementType: 'STOCK_OUT',
          quantity: sold,
          previous: opening,
          next: opening - sold,
          referenceNumber: `INV-${between(1000, 9999)}`,
          notes: pick(customerNotes),
          createdAt: daysAgo(between(10, 30)),
        });
      }

      if (adjustment !== 0) {
        const previous = opening - sold;
        events.push({
          movementType: 'ADJUSTMENT',
          quantity: adjustment,
          previous,
          next: previous + adjustment,
          referenceNumber: `ADJ-${between(1000, 9999)}`,
          notes: pick(adjustmentNotes),
          createdAt: daysAgo(between(2, 9)),
        });
      }

      for (const event of events) {
        await prisma.stockMovement.create({
          data: {
            productId,
            userId: random() < 0.7 ? staff.id : admin.id,
            movementType: event.movementType,
            quantity: event.quantity,
            previousQuantity: event.previous,
            newQuantity: event.next,
            referenceNumber: event.referenceNumber,
            notes: event.notes,
            createdAt: event.createdAt,
          },
        });
      }
    }
  }

  const [productCount, movementCount] = await Promise.all([
    prisma.product.count(),
    prisma.stockMovement.count(),
  ]);
  console.log(
    `Seed complete: ${categories.length} categories, ${productCount} products, ${movementCount} movements, 2 users.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
