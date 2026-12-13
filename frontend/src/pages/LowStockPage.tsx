import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { StockStatusBadge } from '@/components/common/badges';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { listLowStock, listOutOfStock } from '@/services/alerts';
import { formatNumber } from '@/utils/format';

export function LowStockPage() {
  const [tab, setTab] = useState<'low' | 'out'>('low');

  const low = useQuery({
    queryKey: ['alerts', 'low-stock'],
    queryFn: () => listLowStock({ pageSize: 100 }),
  });
  const out = useQuery({
    queryKey: ['alerts', 'out-of-stock'],
    queryFn: () => listOutOfStock({ pageSize: 100 }),
  });

  const active = tab === 'low' ? low : out;
  const items = active.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock alerts"
        description="Products that need attention, derived from live quantities and reorder levels."
      />

      <Card>
        <CardContent className="space-y-4">
          <Tabs value={tab} onValueChange={(value) => setTab(value as 'low' | 'out')}>
            <TabsList className="grid w-full max-w-sm grid-cols-2">
              <TabsTrigger value="low">
                Low stock
                <span className="ml-2 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">
                  {low.data?.meta?.total ?? 0}
                </span>
              </TabsTrigger>
              <TabsTrigger value="out">
                Out of stock
                <span className="ml-2 rounded-full bg-red-100 px-1.5 text-xs text-red-700">
                  {out.data?.meta?.total ?? 0}
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="low" className="mt-4">
              <AlertsTable
                isLoading={low.isLoading}
                isError={low.isError}
                error={low.error}
                onRetry={() => void low.refetch()}
                items={items}
                emptyTitle="No low-stock products"
                emptyDescription="Every product is above its reorder level."
              />
            </TabsContent>

            <TabsContent value="out" className="mt-4">
              <AlertsTable
                isLoading={out.isLoading}
                isError={out.isError}
                error={out.error}
                onRetry={() => void out.refetch()}
                items={items}
                emptyTitle="Nothing is out of stock"
                emptyDescription="All products currently have stock on hand."
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

type AlertsTableProps = {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  items: Array<{
    id: string;
    name: string;
    sku: string;
    categoryName: string | null;
    quantity: number;
    reorderLevel: number;
    unit: string;
    stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  }>;
  emptyTitle: string;
  emptyDescription: string;
};

function AlertsTable({
  isLoading,
  isError,
  error,
  onRetry,
  items,
  emptyTitle,
  emptyDescription,
}: AlertsTableProps) {
  return (
    <QueryBoundary isLoading={isLoading} isError={isError} error={error} onRetry={onRetry}>
      {items.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          icon={<AlertTriangle className="size-5" aria-hidden />}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Reorder level</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <p className="font-medium text-slate-900">{product.name}</p>
                    <p className="text-xs text-slate-500">{product.sku}</p>
                  </TableCell>
                  <TableCell className="text-slate-600">{product.categoryName ?? '—'}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatNumber(product.quantity)} {product.unit}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-slate-600">
                    {formatNumber(product.reorderLevel)}
                  </TableCell>
                  <TableCell>
                    <StockStatusBadge status={product.stockStatus} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/products/${product.id}`}>Open product</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </QueryBoundary>
  );
}
