import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { MovementTypeBadge } from '@/components/common/badges';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  exportReport,
  fetchInventoryReport,
  fetchMovementReport,
  fetchValuationReport,
} from '@/services/reports';
import { formatDateTime, formatMoney, formatNumber } from '@/utils/format';

export function ReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const inventory = useQuery({
    queryKey: ['reports', 'inventory'],
    queryFn: () => fetchInventoryReport(),
  });
  const valuation = useQuery({
    queryKey: ['reports', 'valuation'],
    queryFn: fetchValuationReport,
  });
  const movements = useQuery({
    queryKey: ['reports', 'movements', { from, to }],
    queryFn: () =>
      fetchMovementReport({
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
      }),
  });

  async function download(
    type: 'inventory' | 'valuation' | 'low-stock' | 'out-of-stock' | 'movements',
  ) {
    try {
      await exportReport(type, {
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
      });
    } catch {
      toast.error('The export could not be generated');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Inventory summary, valuation and movement activity — exported as CSV when needed."
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between">
          <CardTitle>Current inventory</CardTitle>
          <Button variant="outline" size="sm" onClick={() => void download('inventory')}>
            <Download className="size-4" aria-hidden />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <QueryBoundary
            isLoading={inventory.isLoading}
            isError={inventory.isError}
            error={inventory.error}
            onRetry={() => void inventory.refetch()}
          >
            {inventory.data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs text-slate-500">Products</p>
                    <p className="font-semibold tabular-nums">
                      {formatNumber(inventory.data.totals.products)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs text-slate-500">Stock units</p>
                    <p className="font-semibold tabular-nums">
                      {formatNumber(inventory.data.totals.units)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs text-slate-500">Cost value</p>
                    <p className="font-semibold tabular-nums">
                      {formatMoney(inventory.data.totals.costValue)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-xs text-slate-500">Retail value</p>
                    <p className="font-semibold tabular-nums">
                      {formatMoney(inventory.data.totals.retailValue)}
                    </p>
                  </div>
                </div>

                {inventory.data.products.length === 0 ? (
                  <EmptyState
                    title="No products to report"
                    description="Add products to generate an inventory report."
                  />
                ) : (
                  <div className="max-h-96 overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Cost</TableHead>
                          <TableHead className="text-right">Retail</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {inventory.data.products.map((product) => (
                          <TableRow key={product.id}>
                            <TableCell>
                              <p className="font-medium text-slate-900">{product.name}</p>
                              <p className="text-xs text-slate-500">{product.sku}</p>
                            </TableCell>
                            <TableCell className="text-slate-600">
                              {product.categoryName ?? '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {product.quantity}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatMoney(product.stockValue)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatMoney(Number(product.sellingPrice) * product.quantity)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </>
            ) : null}
          </QueryBoundary>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-start justify-between">
          <CardTitle>Inventory valuation by category</CardTitle>
          <Button variant="outline" size="sm" onClick={() => void download('valuation')}>
            <Download className="size-4" aria-hidden />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent>
          <QueryBoundary
            isLoading={valuation.isLoading}
            isError={valuation.isError}
            error={valuation.error}
            onRetry={() => void valuation.refetch()}
          >
            {valuation.data ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Products</TableHead>
                      <TableHead className="text-right">Units</TableHead>
                      <TableHead className="text-right">Cost value</TableHead>
                      <TableHead className="text-right">Retail value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {valuation.data.categories.map((row) => (
                      <TableRow key={row.categoryId}>
                        <TableCell className="font-medium text-slate-900">
                          {row.categoryName}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{row.productCount}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.stockUnits}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(row.costValue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(row.retailValue)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {valuation.data.totals.productCount}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {valuation.data.totals.stockUnits}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(valuation.data.totals.costValue)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(valuation.data.totals.retailValue)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </QueryBoundary>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <CardTitle>Stock movement report</CardTitle>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="report-from" className="text-xs text-slate-500">
                From
              </label>
              <Input
                id="report-from"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="report-to" className="text-xs text-slate-500">
                To
              </label>
              <Input
                id="report-to"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
            <Button variant="outline" size="sm" onClick={() => void download('movements')}>
              <Download className="size-4" aria-hidden />
              Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <QueryBoundary
            isLoading={movements.isLoading}
            isError={movements.isError}
            error={movements.error}
            onRetry={() => void movements.refetch()}
          >
            {movements.data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-emerald-50 px-3 py-2">
                    <p className="text-xs text-emerald-700">Stock in</p>
                    <p className="font-semibold text-emerald-900 tabular-nums">
                      {movements.data.summary.stockIn.quantity} units ·{' '}
                      {movements.data.summary.stockIn.count} records
                    </p>
                  </div>
                  <div className="rounded-lg bg-blue-50 px-3 py-2">
                    <p className="text-xs text-blue-700">Stock out</p>
                    <p className="font-semibold text-blue-900 tabular-nums">
                      {movements.data.summary.stockOut.quantity} units ·{' '}
                      {movements.data.summary.stockOut.count} records
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-100 px-3 py-2">
                    <p className="text-xs text-slate-600">Adjustments</p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {movements.data.summary.adjustment.quantity} units ·{' '}
                      {movements.data.summary.adjustment.count} records
                    </p>
                  </div>
                </div>

                {movements.data.movements.length === 0 ? (
                  <EmptyState
                    title="No movements in this period"
                    description="Choose a wider date range to include stock activity."
                  />
                ) : (
                  <div className="max-h-96 overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">New stock</TableHead>
                          <TableHead>Recorded by</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movements.data.movements.map((movement) => (
                          <TableRow key={movement.id}>
                            <TableCell className="text-xs text-slate-500">
                              {formatDateTime(movement.createdAt)}
                            </TableCell>
                            <TableCell>
                              <p className="font-medium text-slate-900">{movement.productName}</p>
                              <p className="text-xs text-slate-500">{movement.productSku}</p>
                            </TableCell>
                            <TableCell>
                              <MovementTypeBadge type={movement.movementType} />
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {movement.quantity}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {movement.newQuantity}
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
              </>
            ) : null}
          </QueryBoundary>
        </CardContent>
      </Card>
    </div>
  );
}
