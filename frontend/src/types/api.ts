export type Role = 'ADMIN' | 'STAFF';
export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type MovementType = 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Category = {
  id: string;
  name: string;
  description: string | null;
  productCount: number;
  createdAt: string;
  updatedAt: string;
};

export type Product = {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  purchasePrice: string;
  sellingPrice: string;
  quantity: number;
  reorderLevel: number;
  unit: string;
  imageUrl: string | null;
  isArchived: boolean;
  stockStatus: StockStatus;
  stockValue: string;
  createdAt: string;
  updatedAt: string;
};

export type StockMovement = {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  unit: string;
  movementType: MovementType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceNumber: string | null;
  notes: string | null;
  recordedBy: { id: string; name: string };
  createdAt: string;
};

export type DashboardOverview = {
  totalProducts: number;
  totalCategories: number;
  totalStockUnits: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  inventoryValue: string;
  retailValue: string;
  recentMovements: StockMovement[];
  recentProducts: Product[];
  lowStockPreview: Product[];
};

export type MovementSeriesPoint = {
  date: string;
  stockIn: number;
  stockOut: number;
  adjustment: number;
};

export type CategoryDistribution = {
  categoryId: string;
  categoryName: string;
  productCount: number;
  stockUnits: number;
};

export type InventoryReport = {
  products: Product[];
  totals: { products: number; units: number; costValue: string; retailValue: string };
};

export type ValuationRow = {
  categoryId: string;
  categoryName: string;
  productCount: number;
  stockUnits: number;
  costValue: string;
  retailValue: string;
};

export type ValuationReport = {
  categories: ValuationRow[];
  totals: { productCount: number; stockUnits: number; costValue: string; retailValue: string };
};

export type StockMovementReport = {
  from: string;
  to: string;
  movements: StockMovement[];
  summary: {
    stockIn: { count: number; quantity: number };
    stockOut: { count: number; quantity: number };
    adjustment: { count: number; quantity: number };
  };
  alerts: { lowStock: number; outOfStock: number };
};
