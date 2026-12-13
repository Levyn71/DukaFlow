import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { StockStatusBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { PaginationBar } from '@/components/common/PaginationBar';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { listCategories } from '@/services/categories';
import { archiveProduct, listProducts, type ProductListParams } from '@/services/products';
import type { StockStatus } from '@/types/api';
import { formatDateTime, formatMoney, formatNumber } from '@/utils/format';

export function ProductsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [searchDraft, setSearchDraft] = useState(params.get('search') ?? '');

  const page = Number(params.get('page') ?? '1');
  const status = (params.get('status') ?? 'ALL') as StockStatus | 'ALL';
  const categoryId = params.get('categoryId') ?? 'ALL';
  const sortBy = (params.get('sortBy') ?? 'createdAt') as ProductListParams['sortBy'];
  const sortDir = (params.get('sortDir') ?? 'desc') as 'asc' | 'desc';
  const includeArchived = params.get('includeArchived') === 'true';

  const filters: ProductListParams = {
    page,
    pageSize: 20,
    search: params.get('search') ?? undefined,
    status: status === 'ALL' ? undefined : status,
    categoryId: categoryId === 'ALL' ? undefined : categoryId,
    sortBy,
    sortDir,
    includeArchived,
  };

  const products = useQuery({
    queryKey: ['products', filters],
    queryFn: ({ signal }) => listProducts(filters, signal),
  });
  const categories = useQuery({
    queryKey: ['categories', 'options'],
    queryFn: () => listCategories({ pageSize: 100 }),
  });

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (!value || value === 'ALL' || value === '') next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  const archive = useMutation({
    mutationFn: archiveProduct,
    onSuccess: async (product) => {
      toast.success(`${product.name} was archived`);
      await queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not archive the product');
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Your catalogue, stock levels and pricing."
        actions={
          isAdmin ? (
            <Button asChild>
              <Link to="/products/new">
                <Plus className="size-4" aria-hidden />
                Add product
              </Link>
            </Button>
          ) : null
        }
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <form
              className="relative flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                updateParam('search', searchDraft.trim() || null);
              }}
            >
              <label htmlFor="product-search" className="sr-only">
                Search products
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                id="product-search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Search by name, SKU or description…"
                className="pl-8"
              />
            </form>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={status} onValueChange={(value) => updateParam('status', value)}>
                <SelectTrigger className="w-40" aria-label="Filter by stock status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="IN_STOCK">In stock</SelectItem>
                  <SelectItem value="LOW_STOCK">Low stock</SelectItem>
                  <SelectItem value="OUT_OF_STOCK">Out of stock</SelectItem>
                </SelectContent>
              </Select>

              <Select value={categoryId} onValueChange={(value) => updateParam('categoryId', value)}>
                <SelectTrigger className="w-44" aria-label="Filter by category">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All categories</SelectItem>
                  {(categories.data?.data ?? []).map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={`${sortBy}:${sortDir}`}
                onValueChange={(value) => {
                  const [nextSortBy, nextSortDir] = value.split(':');
                  const next = new URLSearchParams(params);
                  next.set('sortBy', nextSortBy ?? 'createdAt');
                  next.set('sortDir', nextSortDir ?? 'desc');
                  next.delete('page');
                  setParams(next, { replace: true });
                }}
              >
                <SelectTrigger className="w-44" aria-label="Sort products">
                  <SlidersHorizontal className="size-4" aria-hidden />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="createdAt:desc">Newest first</SelectItem>
                  <SelectItem value="name:asc">Name A–Z</SelectItem>
                  <SelectItem value="quantity:asc">Lowest stock</SelectItem>
                  <SelectItem value="quantity:desc">Highest stock</SelectItem>
                  <SelectItem value="sellingPrice:desc">Highest price</SelectItem>
                </SelectContent>
              </Select>

              {isAdmin ? (
                <Button
                  variant={includeArchived ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => updateParam('includeArchived', includeArchived ? null : 'true')}
                >
                  <Archive className="size-4" aria-hidden />
                  Archived
                </Button>
              ) : null}
            </div>
          </div>

          <QueryBoundary
            isLoading={products.isLoading}
            isError={products.isError}
            error={products.error}
            onRetry={() => void products.refetch()}
            skeleton={
              <div className="space-y-2">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            }
          >
            {products.data && products.data.data.length === 0 ? (
              <EmptyState
                title="No products found"
                description={
                  filters.search || status !== 'ALL' || categoryId !== 'ALL'
                    ? 'Try changing your search or filters.'
                    : 'Add your first product to start tracking stock.'
                }
                action={
                  isAdmin ? (
                    <Button asChild>
                      <Link to="/products/new">
                        <Plus className="size-4" aria-hidden />
                        Add product
                      </Link>
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Stock</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Selling price</TableHead>
                        <TableHead className="text-right">Stock value</TableHead>
                        <TableHead>Updated</TableHead>
                        {isAdmin ? <TableHead className="text-right">Actions</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(products.data?.data ?? []).map((product) => (
                        <TableRow key={product.id}>
                          <TableCell>
                            <Link
                              to={`/products/${product.id}`}
                              className="font-medium text-slate-900 hover:text-emerald-700"
                            >
                              {product.name}
                            </Link>
                            <p className="text-xs text-slate-500">
                              {product.sku}
                              {product.isArchived ? ' · archived' : ''}
                            </p>
                          </TableCell>
                          <TableCell className="text-slate-600">
                            {product.categoryName ?? '—'}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatNumber(product.quantity)}
                            <span className="text-xs text-slate-500"> / {product.reorderLevel}</span>
                          </TableCell>
                          <TableCell>
                            <StockStatusBadge status={product.stockStatus} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(product.sellingPrice)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-slate-600">
                            {formatMoney(product.stockValue)}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500">
                            {formatDateTime(product.updatedAt)}
                          </TableCell>
                          {isAdmin ? (
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button asChild variant="ghost" size="icon-sm" aria-label="Edit">
                                  <Link to={`/products/${product.id}/edit`}>
                                    <Pencil className="size-4" aria-hidden />
                                  </Link>
                                </Button>
                                {!product.isArchived ? (
                                  <ConfirmDialog
                                    trigger={
                                      <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label="Archive product"
                                      >
                                        <Archive className="size-4" aria-hidden />
                                      </Button>
                                    }
                                    title="Archive this product?"
                                    description={`"${product.name}" will be hidden from the catalogue. Its stock movement history is kept.`}
                                    confirmLabel="Archive"
                                    destructive
                                    onConfirm={async () => {
                                      await archive.mutateAsync(product.id);
                                    }}
                                  />
                                ) : null}
                              </div>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {products.data?.meta ? (
                  <PaginationBar
                    meta={products.data.meta}
                    onPageChange={(nextPage) => updateParam('page', String(nextPage))}
                  />
                ) : null}
              </>
            )}
          </QueryBoundary>
        </CardContent>
      </Card>
    </div>
  );
}
