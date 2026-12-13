import { z } from 'zod';

import { paginationSchema } from '../utils/pagination.js';

const money = z.coerce
  .number({ error: 'Enter a valid amount' })
  .finite()
  .min(0, 'Amount cannot be negative')
  .max(9_999_999_999.99, 'Amount is too large');

const sku = z
  .string()
  .trim()
  .min(2, 'SKU must be at least 2 characters')
  .max(40, 'SKU must be at most 40 characters')
  .regex(/^[A-Za-z0-9._-]+$/, 'SKU may only contain letters, digits, dots, dashes and underscores');

const imageUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => value === '' || /^https?:\/\//i.test(value), {
    message: 'Image URL must start with http:// or https://',
  })
  .optional()
  .transform((value) => (value === '' || value === undefined ? null : value));

export const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  sku,
  description: z
    .string()
    .trim()
    .max(1000, 'Description must be at most 1000 characters')
    .optional()
    .nullable()
    .transform((value) => (value === '' ? null : value)),
  categoryId: z.uuid('Select a category'),
  purchasePrice: money,
  sellingPrice: money,
  quantity: z.coerce.number().int().min(0, 'Stock cannot be negative').max(1_000_000).default(0),
  reorderLevel: z.coerce.number().int().min(0, 'Reorder level cannot be negative').max(1_000_000).default(0),
  unit: z.string().trim().min(1, 'Unit is required').max(20).default('pcs'),
  imageUrl,
});

/** Stock quantity is deliberately excluded: it may only change through /api/inventory. */
export const updateProductSchema = createProductSchema
  .omit({ quantity: true })
  .partial()
  .extend({ isArchived: z.boolean().optional() });

export const listProductsQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  status: z.enum(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK']).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  sortBy: z.enum(['name', 'sku', 'quantity', 'sellingPrice', 'createdAt']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
