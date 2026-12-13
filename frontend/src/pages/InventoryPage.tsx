import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

import { MovementTypeBadge } from '@/components/common/badges';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { AdjustmentForm } from '@/components/inventory/AdjustmentForm';
import { StockMovementForm } from '@/components/inventory/StockMovementForm';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { listMovements } from '@/services/inventory';
import { formatDateTime, signedQuantity } from '@/utils/format';

const TABS = ['stock-in', 'stock-out', 'adjustment'] as const;
type InventoryTab = (typeof TABS)[number];

export function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const tab: InventoryTab = TABS.includes(requestedTab as InventoryTab)
    ? (requestedTab as InventoryTab)
    : 'stock-in';
  const productId = params.get('productId') ?? undefined;

  const recent = useQuery({
    queryKey: ['inventory', 'recent'],
    queryFn: () => listMovements({ pageSize: 6 }),
  });

  function changeTab(value: string) {
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next, { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Receive stock, issue stock and reconcile counts. Every action is recorded."
        actions={
          <Button asChild variant="outline">
            <Link to="/movements">
              View full history
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Record a movement</CardTitle>
            <CardDescription>
              Stock quantities cannot be edited directly — only through these operations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={tab} onValueChange={changeTab}>
              <TabsList className="mb-4 grid w-full grid-cols-3">
                <TabsTrigger value="stock-in">Stock in</TabsTrigger>
                <TabsTrigger value="stock-out">Stock out</TabsTrigger>
                <TabsTrigger value="adjustment">Adjustment</TabsTrigger>
              </TabsList>

              <TabsContent value="stock-in">
                <StockMovementForm
                  key={`in-${productId ?? 'none'}`}
                  mode="stock-in"
                  initialProductId={productId}
                />
              </TabsContent>
              <TabsContent value="stock-out">
                <StockMovementForm
                  key={`out-${productId ?? 'none'}`}
                  mode="stock-out"
                  initialProductId={productId}
                />
              </TabsContent>
              <TabsContent value="adjustment">
                <AdjustmentForm key={`adj-${productId ?? 'none'}`} initialProductId={productId} />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
              How stock stays accurate
            </CardTitle>
            <CardDescription>The rules the server enforces on every movement.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              <span className="font-medium text-slate-900">No negative stock.</span> A stock-out is
              rejected when the quantity requested exceeds what is on hand.
            </p>
            <p>
              <span className="font-medium text-slate-900">Atomic updates.</span> The quantity change
              and the movement record are written in one database transaction, so a failure can
              never leave a half-applied change.
            </p>
            <p>
              <span className="font-medium text-slate-900">Immutable history.</span> Movements cannot
              be edited or deleted; corrections are recorded as adjustments.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-start justify-between">
          <div>
            <CardTitle>Recent movements</CardTitle>
            <CardDescription>The last six stock changes recorded.</CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/movements">View all</Link>
          </Button>
        </CardHeader>
        <CardContent>
          <QueryBoundary
            isLoading={recent.isLoading}
            isError={recent.isError}
            error={recent.error}
            onRetry={() => void recent.refetch()}
          >
            {recent.data && recent.data.data.length === 0 ? (
              <EmptyState
                title="No movements yet"
                description="Record your first stock-in above and it will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                      <TableHead className="text-right">New stock</TableHead>
                      <TableHead>Recorded by</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(recent.data?.data ?? []).map((movement) => (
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
                          {signedQuantity(movement.movementType, movement.quantity)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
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
          </QueryBoundary>
        </CardContent>
      </Card>
    </div>
  );
}
