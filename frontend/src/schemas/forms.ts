import { z } from 'zod';

// UX validation only; the API re-validates.

export const loginFormSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

const optionalUrl = z
  .string()
  .trim()
  .refine((value) => value === '' || /^https?:\/\//i.test(value), 'Enter a valid http(s) URL')
  .optional();

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  sku: z
    .string()
    .trim()
    .min(2, 'SKU is required')
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dots, dashes and underscores only'),
  categoryId: z.uuid('Select a category'),
  description: z.string().trim().max(1000).optional(),
  purchasePrice: z.coerce.number().min(0, 'Cannot be negative').max(9_999_999_999),
  sellingPrice: z.coerce.number().min(0, 'Cannot be negative').max(9_999_999_999),
  quantity: z.coerce.number().int().min(0, 'Cannot be negative').max(1_000_000).default(0),
  reorderLevel: z.coerce.number().int().min(0, 'Cannot be negative').max(1_000_000).default(0),
  unit: z.string().trim().min(1, 'Unit is required').max(20),
  imageUrl: optionalUrl,
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(60),
  description: z.string().trim().max(500).optional(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export const stockMovementFormSchema = z.object({
  productId: z.uuid('Select a product'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(1_000_000),
  referenceNumber: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
});

export type StockMovementFormValues = z.infer<typeof stockMovementFormSchema>;

export const adjustmentFormSchema = z.object({
  productId: z.uuid('Select a product'),
  newQuantity: z.coerce.number().int().min(0, 'Cannot be negative').max(1_000_000),
  notes: z.string().trim().min(3, 'Explain the reason for the adjustment').max(500),
  referenceNumber: z.string().trim().max(64).optional(),
});

export type AdjustmentFormValues = z.infer<typeof adjustmentFormSchema>;

export const userFormSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.email('Enter a valid email address'),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  role: z.enum(['ADMIN', 'STAFF']),
});

export type UserFormValues = z.infer<typeof userFormSchema>;
