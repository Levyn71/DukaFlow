import { z } from 'zod';

const reportFields = {
  search: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
};

const rangeIsOrdered = (value: { from?: Date; to?: Date }) =>
  !value.from || !value.to || value.from <= value.to;

export const reportQuerySchema = z
  .object(reportFields)
  .refine(rangeIsOrdered, { message: 'The start date must be before the end date', path: ['from'] });

export const exportQuerySchema = z
  .object({
    ...reportFields,
    type: z.enum(['inventory', 'valuation', 'low-stock', 'out-of-stock', 'movements']),
  })
  .refine(rangeIsOrdered, { message: 'The start date must be before the end date', path: ['from'] });

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ExportQuery = z.infer<typeof exportQuerySchema>;
