import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Coins,
  Package,
  Plus,
  Tags,
  TrendingDown,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { StatCard } from '@/components/common/StatCard';
import { MovementTypeBadge, StockStatusBadge } from '@/components/common/badges';
import { CategoryChart } from '@/components/dashboard/CategoryChart';
import { MovementChart } from '@/components/dashboard/MovementChart';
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
import { fetchCategoryDistribution, fetchMovementSeries, fetchOverview } from '@/services/dashboard';
import { formatMoney, formatNumber, formatRelative, signedQuantity } from '@/utils/format';

export function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const overview = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: fetchOverview,
    refetchInterval: 60_000,
  });
  const series = useQuery({
    queryKey: ['dashboard', 'series', 14],
    queryFn: () => fetchMovementSeries(14),
  });
  const distribution = useQuery({
    queryKey: ['dashboard', 'distribution'],
    queryFn: fetchCategoryDistribution,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user?.name.split(' ')[0] ?? 'there'}`}
        description="Here is how your stock is doing today."
        actions={
          <>
            {isAdmin ? (
              <Button asChild size="sm">
                <Link to="/products/new">
                  <Plus className="size-4" aria-hidden />
                  Add product
                </Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <Link to="/inventory">
                <ArrowDownToLine className="size-4" aria-hidden />
                Record movement
              </Link>
            </Button>
          </>
        }
      />

      <QueryBoundary
        isLoading={overview.isLoading}
        isError={overview.isError}
        error={overview.error}
        onRetry={() => void overview.refetch()}
        skeleton={
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-28 w-full" />
            ))}
          </div>
        }
      >
        {overview.data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard
                label="Total products"
                value={formatNumber(overview.data.totalProducts)}
                hint="Active, non-archived products"
                icon={Package}
              />
              <StatCard
                label="Categories"
                value={formatNumber(overview.data.totalCategories)}
                hint="Product groups in use"
                icon={Tags}
              />
              <StatCard
                label="Stock units"
                value={formatNumber(overview.data.totalStockUnits)}
                hint="Total units across all products"
                icon={Boxes}
              />
              <StatCard
                label="Low stock"
                value={formatNumber(overview.data.lowStockProducts)}
                hint="At or below reorder level"
                icon={AlertTriangle}
                tone="warning"
              />
              <StatCard
                label="Out of stock"
                value={formatNumber(overview.data.outOfStockProducts)}
                hint="Zero units available"
                icon={TrendingDown}
                tone="danger"
              />
              <StatCard
                label="Inventory value"
                value={formatMoney(overview.data.inventoryValue)}
                hint="Valued at purchase price"
                icon={Coins}
                tone="success"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {isAdmin ? (
                <Button asChild variant="outline" className="h-auto justify-start px-4 py-3">
                  <Link to="/products/new">
                    <Plus className="size-4" aria-hidden />
                    Add product
                  </Link>
                </Button>
              ) : null}
              {isAdmin ? (
                <Button asChild variant="outline" className="h-auto justify-start px-4 py-3">
                  <Link to="/categories">
                    <Tags className="size-4" aria-hidden />
                    Add category
                  </Link>
                </Button>
              ) : null}
              <Button asChild variant="outline" className="h-auto justify-start px-4 py-3">
                <Link to="/inventory?tab=stock-in">
                  <ArrowDownToLine className="size-4 text-emerald-600" aria-hidden />
                  Record stock in
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-auto justify-start px-4 py-3">
                <Link to="/inventory?tab=stock-out">
                  <ArrowUpFromLine className="size-4 text-blue-600" aria-hidden />
                  Record stock out
                </Link>
              </Button>
            </div>
            <div className="grid gap-4 lg:grid-cols-5">
              <Card className="lg:col-span-3">
                <CardHeader>
                  <CardTitle>Stock movement overview</CardTitle>
                  <CardDescription>Stock in and stock out over the last 14 days.</CardDescription>
                </CardHeader>
                <CardContent>
                  <QueryBoundary
                    isLoading={series.isLoading}
                    isError={series.isError}
                    error={series.error}
                    onRetry={() => void series.refetch()}
                    skeleton={<Skeleton className="h-64 w-full" />}
                  >
                    <MovementChart data={series.data ?? []} />
                  </QueryBoundary>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Products by category</CardTitle>
                  <CardDescription>Number of active products per category.</CardDescription>
                </CardHeader>
                <CardContent>
                  <QueryBoundary
                    isLoading={distribution.isLoading}
                    isError={distribution.isError}
                    error={distribution.error}
                    onRetry={() => void distribution.refetch()}
                    skeleton={<Skeleton className="h-56 w-full" />}
                  >
                    {distribution.data && distribution.data.some((row) => row.productCount > 0) ? (
                      <CategoryChart data={distribution.data} />
                    ) : (
                      <EmptyState
                        title="No products yet"
                        description="Add products to see how your inventory is distributed across categories."
                      />
                    )}
                  </QueryBoundary>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader className="flex-row items-start justify-between">
                  <div>
                    <CardTitle>Recent stock movements</CardTitle>
                    <CardDescription>Latest activity across all products.</CardDescription>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/movements">View all</Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  {overview.data.recentMovements.length === 0 ? (
                    <EmptyState
                      title="No movements recorded yet"
                      description="Stock-in and stock-out operations will appear here."
                    />
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead className="text-right">Change</TableHead>
                          <TableHead className="text-right">When</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {overview.data.recentMovements.map((movement) => (
                          <TableRow key={movement.id}>
                            <TableCell>
                              <p className="font-medium text-slate-900">{movement.productName}</p>
                              <p className="text-xs text-slate-500">{movement.productSku}</p>
                            </TableCell>
                            <TableCell>
                              <MovementTypeBadge type={movement.movementType} />
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {signedQuantity(movement.movementType, movement.quantity)}
                            </TableCell>
                            <TableCell className="text-right text-xs text-slate-500">
                              {formatRelative(movement.createdAt)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <div className="space-y-4">
                <Card>
                  <CardHeader className="flex-row items-start justify-between">
                    <div>
                      <CardTitle>Low stock</CardTitle>
                      <CardDescription>Needs replenishment soon.</CardDescription>
                    </div>
                    <Button asChild variant="ghost" size="sm">
                      <Link to="/low-stock">View</Link>
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {overview.data.lowStockPreview.length === 0 ? (
                      <p className="text-sm text-slate-500">Everything is above its reorder level.</p>
                    ) : (
                      overview.data.lowStockPreview.map((product) => (
                        <Link
                          key={product.id}
                          to={`/products/${product.id}`}
                          className="flex items-center justify-between gap-3 rounded-lg px-1 py-1.5 hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {product.quantity} {product.unit} left · reorder at{' '}
                              {product.reorderLevel}
                            </p>
                          </div>
                          <StockStatusBadge status={product.stockStatus} />
                        </Link>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Recently added</CardTitle>
                    <CardDescription>Newest products in your catalogue.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {overview.data.recentProducts.length === 0 ? (
                      <p className="text-sm text-slate-500">No products yet.</p>
                    ) : (
                      overview.data.recentProducts.map((product) => (
                        <Link
                          key={product.id}
                          to={`/products/${product.id}`}
                          className="block rounded-lg px-1 py-1.5 hover:bg-slate-50"
                        >
                          <p className="truncate text-sm font-medium text-slate-900">
                            {product.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {product.categoryName ?? 'Uncategorised'} · added{' '}
                            {formatRelative(product.createdAt)}
                          </p>
                        </Link>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        ) : null}
      </QueryBoundary>
    </div>
  );
}
