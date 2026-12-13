import { z } from 'zod';

import { paginationSchema } from '../utils/pagination.js';

const occurredAt = z.coerce
  .date({ error: 'Enter a valid date and time' })
  .refine((date) => date.getTime() <= Date.now() + 5 * 60 * 1000, {
    message: 'The movement date cannot be in the future',
  })
  .optional();

const referenceNumber = z
  .string()
  .trim()
  .max(64, 'Reference number must be at most 64 characters')
  .optional()
  .transform((value) => (value === '' || value === undefined ? null : value));

const notes = z
  .string()
  .trim()
  .max(500, 'Notes must be at most 500 characters')
  .optional()
  .transform((value) => (value === '' || value === undefined ? null : value));

export const stockInSchema = z.object({
  productId: z.uuid('Select a product'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(1_000_000),
  referenceNumber,
  notes,
  occurredAt,
});

export const stockOutSchema = stockInSchema;

/** Adjustments set an absolute stock count; the service stores the signed delta. */
export const adjustmentSchema = z.object({
  productId: z.uuid('Select a product'),
  newQuantity: z.coerce.number().int().min(0, 'Stock cannot be negative').max(1_000_000),
  referenceNumber,
  notes: z
    .string()
    .trim()
    .min(3, 'Provide a reason for the adjustment')
    .max(500, 'Notes must be at most 500 characters'),
  occurredAt,
});

export const listMovementsQuerySchema = paginationSchema.extend({
  productId: z.uuid().optional(),
  movementType: z.enum(['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  search: z.string().trim().max(100).optional(),
});

export type StockInInput = z.infer<typeof stockInSchema>;
export type StockOutInput = z.infer<typeof stockOutSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;
