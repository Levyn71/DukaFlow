import { z } from 'zod';

import { paginationSchema } from '../utils/pagination.js';

export const alertQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  sortBy: z.enum(['name', 'sku', 'quantity', 'sellingPrice', 'createdAt']).default('quantity'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type AlertQuery = z.infer<typeof alertQuerySchema>;
