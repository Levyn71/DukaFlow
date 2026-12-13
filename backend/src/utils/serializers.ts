export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

// Derived, never stored: a flag could drift from quantity.
export function getStockStatus(quantity: number, reorderLevel: number): StockStatus {
  if (quantity === 0) return 'OUT_OF_STOCK';
  if (quantity <= reorderLevel) return 'LOW_STOCK';
  return 'IN_STOCK';
}

type DecimalLike = { toString(): string };

/** Money is serialised as a fixed 2-decimal string so clients never see float drift. */
export function toMoneyString(value: DecimalLike): string {
  return Number(value.toString()).toFixed(2);
}

export type ProductWithCategory = {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  purchasePrice: DecimalLike;
  sellingPrice: DecimalLike;
  quantity: number;
  reorderLevel: number;
  unit: string;
  imageUrl: string | null;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
  category: { id: string; name: string } | null;
};

export function serializeProduct(product: ProductWithCategory) {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    description: product.description,
    categoryId: product.category?.id ?? null,
    categoryName: product.category?.name ?? null,
    purchasePrice: toMoneyString(product.purchasePrice),
    sellingPrice: toMoneyString(product.sellingPrice),
    quantity: product.quantity,
    reorderLevel: product.reorderLevel,
    unit: product.unit,
    imageUrl: product.imageUrl,
    isArchived: product.isArchived,
    stockStatus: getStockStatus(product.quantity, product.reorderLevel),
    stockValue: toMoneyString({
      toString: () =>
        (Number(product.purchasePrice.toString()) * product.quantity).toFixed(2),
    }),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

export function serializeUser(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  // passwordHash is deliberately never part of the API surface.
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
