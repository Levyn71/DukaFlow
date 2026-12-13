import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { MovementTypeBadge } from '@/components/common/badges';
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
import { listMovements } from '@/services/inventory';
import type { MovementType } from '@/types/api';
import { formatDateTime, signedQuantity } from '@/utils/format';
import { MovementDetailDialog } from '@/components/inventory/MovementDetailDialog';

export function MovementsPage() {
  const [params, setParams] = useSearchParams();
  const [searchDraft, setSearchDraft] = useState(params.get('search') ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const page = Number(params.get('page') ?? '1');
  const movementType = (params.get('movementType') ?? 'ALL') as MovementType | 'ALL';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const search = params.get('search') ?? undefined;

  const movements = useQuery({
    queryKey: ['inventory', 'movements', { page, movementType, from, to, search }],
    queryFn: ({ signal }) =>
      listMovements(
        {
          page,
          pageSize: 20,
          movementType: movementType === 'ALL' ? undefined : movementType,
          from: from ? new Date(from).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
          search,
        },
        signal,
      ),
  });

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (!value || value === 'ALL') next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock movements"
        description="An immutable audit trail of every stock change."
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-[1fr_180px_160px_160px]">
            <form
              className="relative"
              onSubmit={(event) => {
                event.preventDefault();
                updateParam('search', searchDraft.trim() || null);
              }}
            >
              <label htmlFor="movement-search" className="sr-only">
                Search movements
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                id="movement-search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Search reference, product or notes…"
                className="pl-8"
              />
            </form>

            <Select value={movementType} onValueChange={(value) => updateParam('movementType', value)}>
              <SelectTrigger aria-label="Filter by type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All types</SelectItem>
                <SelectItem value="STOCK_IN">Stock in</SelectItem>
                <SelectItem value="STOCK_OUT">Stock out</SelectItem>
                <SelectItem value="ADJUSTMENT">Adjustment</SelectItem>
              </SelectContent>
            </Select>

            <div>
              <label htmlFor="movement-from" className="sr-only">
                From date
              </label>
              <Input
                id="movement-from"
                type="date"
                value={from}
                onChange={(event) => updateParam('from', event.target.value)}
                aria-label="From date"
              />
            </div>

            <div>
              <label htmlFor="movement-to" className="sr-only">
                To date
              </label>
              <Input
                id="movement-to"
                type="date"
                value={to}
                onChange={(event) => updateParam('to', event.target.value)}
                aria-label="To date"
              />
            </div>
          </div>

          <QueryBoundary
            isLoading={movements.isLoading}
            isError={movements.isError}
            error={movements.error}
            onRetry={() => void movements.refetch()}
          >
            {movements.data && movements.data.data.length === 0 ? (
              <EmptyState
                title="No movements match these filters"
                description="Try widening the date range or clearing the search."
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchDraft('');
                      setParams(new URLSearchParams(), { replace: true });
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Product</TableHead>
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
                        <TableRow
                          key={movement.id}
                          className="cursor-pointer"
                          onClick={() => setSelectedId(movement.id)}
                        >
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

                {movements.data?.meta ? (
                  <PaginationBar
                    meta={movements.data.meta}
                    onPageChange={(nextPage) => updateParam('page', String(nextPage))}
                  />
                ) : null}
              </>
            )}
          </QueryBoundary>
        </CardContent>
      </Card>

      <MovementDetailDialog
        movementId={selectedId}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}
