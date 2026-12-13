import { z } from 'zod';

import { paginationSchema } from '../utils/pagination.js';

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Category name must be at least 2 characters')
    .max(60, 'Category name must be at most 60 characters'),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be at most 500 characters')
    .optional()
    .nullable()
    .transform((value) => (value === '' ? null : value)),
});

export const updateCategorySchema = createCategorySchema.partial();

export const listCategoriesQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
