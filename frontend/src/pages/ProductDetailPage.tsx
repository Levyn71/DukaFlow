import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Pencil } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { MovementTypeBadge, StockStatusBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
import { listMovements } from '@/services/inventory';
import { archiveProduct, getProduct } from '@/services/products';
import { formatDateTime, formatMoney, formatNumber, signedQuantity } from '@/utils/format';

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const product = useQuery({ queryKey: ['products', id], queryFn: () => getProduct(id as string) });
  const movements = useQuery({
    queryKey: ['inventory', 'movements', { productId: id }],
    queryFn: () => listMovements({ productId: id, pageSize: 8 }),
    enabled: Boolean(id),
  });

  const archive = useMutation({
    mutationFn: async () => {
      await archiveProduct(id as string);
    },
    onSuccess: async () => {
      toast.success('Product archived');
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      navigate('/products');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'Could not archive the product'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.data?.name ?? 'Product'}
        description={
          product.data
            ? `${product.data.sku} · ${product.data.categoryName ?? 'Uncategorised'}`
            : undefined
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/products">
                <ArrowLeft className="size-4" aria-hidden />
                Back
              </Link>
            </Button>
            {isAdmin ? (
              <Button asChild variant="outline">
                <Link to={`/products/${id}/edit`}>
                  <Pencil className="size-4" aria-hidden />
                  Edit
                </Link>
              </Button>
            ) : null}
            {isAdmin && product.data && !product.data.isArchived ? (
              <ConfirmDialog
                trigger={
                  <Button variant="destructive">
                    <Archive className="size-4" aria-hidden />
                    Archive
                  </Button>
                }
                title="Archive this product?"
                description="The product is hidden from the catalogue; its movement history is preserved."
                confirmLabel="Archive"
                destructive
                onConfirm={() => archive.mutateAsync()}
              />
            ) : null}
          </>
        }
      />

      <QueryBoundary
        isLoading={product.isLoading}
        isError={product.isError}
        error={product.error}
        onRetry={() => void product.refetch()}
        skeleton={<Skeleton className="h-64 w-full" />}
      >
        {product.data ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Stock position</CardTitle>
                <CardDescription>
                  Quantity changes only through stock-in, stock-out and adjustments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
                    {formatNumber(product.data.quantity)}
                  </span>
                  <span className="text-sm text-slate-500">{product.data.unit} on hand</span>
                  <StockStatusBadge status={product.data.stockStatus} />
                  {product.data.isArchived ? (
                    <span className="text-xs font-medium text-slate-500">Archived</span>
                  ) : null}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Reorder level</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatNumber(product.data.reorderLevel)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Purchase price</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatMoney(product.data.purchasePrice)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Selling price</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatMoney(product.data.sellingPrice)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Stock value (cost)</p>
                    <p className="font-medium text-slate-900 tabular-nums">
                      {formatMoney(product.data.stockValue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Created</p>
                    <p className="text-sm text-slate-700">{formatDateTime(product.data.createdAt)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Last updated</p>
                    <p className="text-sm text-slate-700">{formatDateTime(product.data.updatedAt)}</p>
                  </div>
                </div>

                {product.data.description ? (
                  <div>
                    <p className="text-xs text-slate-500">Description</p>
                    <p className="mt-1 text-sm text-slate-700">{product.data.description}</p>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link to={`/inventory?tab=stock-in&productId=${product.data.id}`}>
                      <ArrowDownToLine className="size-4" aria-hidden />
                      Stock in
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/inventory?tab=stock-out&productId=${product.data.id}`}>
                      <ArrowUpFromLine className="size-4" aria-hidden />
                      Stock out
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Product image</CardTitle>
                <CardDescription>Optional reference photo.</CardDescription>
              </CardHeader>
              <CardContent>
                {product.data.imageUrl ? (
                  <img
                    src={product.data.imageUrl}
                    alt={product.data.name}
                    className="aspect-square w-full rounded-lg object-cover ring-1 ring-slate-200"
                  />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-slate-100 text-sm text-slate-400">
                    No image provided
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Movement history</CardTitle>
                <CardDescription>Latest eight movements for this product.</CardDescription>
              </CardHeader>
              <CardContent>
                <QueryBoundary
                  isLoading={movements.isLoading}
                  isError={movements.isError}
                  error={movements.error}
                  onRetry={() => void movements.refetch()}
                  skeleton={<Skeleton className="h-40 w-full" />}
                >
                  {movements.data && movements.data.data.length === 0 ? (
                    <EmptyState
                      title="No movements yet"
                      description="Record a stock-in to start the audit trail for this product."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead className="text-right">Change</TableHead>
                            <TableHead className="text-right">Previous</TableHead>
                            <TableHead className="text-right">New</TableHead>
                            <TableHead>Reference</TableHead>
                            <TableHead>Recorded by</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(movements.data?.data ?? []).map((movement) => (
                            <TableRow key={movement.id}>
                              <TableCell className="text-xs text-slate-500">
                                {formatDateTime(movement.createdAt)}
                              </TableCell>
                              <TableCell>
                                <MovementTypeBadge type={movement.movementType} />
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {signedQuantity(movement.movementType, movement.quantity)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-slate-600">
                                {movement.previousQuantity}
                              </TableCell>
                              <TableCell className="text-right font-medium tabular-nums">
                                {movement.newQuantity}
                              </TableCell>
                              <TableCell className="text-xs text-slate-500">
                                {movement.referenceNumber ?? '—'}
                              </TableCell>
                              <TableCell className="text-sm text-slate-600">
                                {movement.recordedBy.name}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </QueryBoundary>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </QueryBoundary>
    </div>
  );
}
