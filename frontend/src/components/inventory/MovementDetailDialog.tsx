import { useQuery } from '@tanstack/react-query';

import { MovementTypeBadge } from '@/components/common/badges';
import { QueryBoundary } from '@/components/common/QueryBoundary';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getMovement } from '@/services/inventory';
import { formatDateTime, signedQuantity } from '@/utils/format';

type MovementDetailDialogProps = {
  movementId: string | null;
  onOpenChange: (open: boolean) => void;
};

export function MovementDetailDialog({ movementId, onOpenChange }: MovementDetailDialogProps) {
  const movement = useQuery({
    queryKey: ['inventory', 'movement', movementId],
    queryFn: () => getMovement(movementId as string),
    enabled: Boolean(movementId),
  });

  const data = movement.data;

  return (
    <Dialog open={Boolean(movementId)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Movement details</DialogTitle>
          <DialogDescription>
            Historical records are immutable and kept for auditing.
          </DialogDescription>
        </DialogHeader>

        <QueryBoundary
          isLoading={movement.isLoading}
          isError={movement.isError}
          error={movement.error}
          onRetry={() => void movement.refetch()}
        >
          {data ? (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Product</dt>
                <dd className="font-medium text-slate-900">
                  {data.productName} · {data.productSku}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Type</dt>
                <dd className="mt-1">
                  <MovementTypeBadge type={data.movementType} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Change</dt>
                <dd className="mt-1 font-medium text-slate-900 tabular-nums">
                  {signedQuantity(data.movementType, data.quantity)} {data.unit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Previous stock</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {data.previousQuantity}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">New stock</dt>
                <dd className="font-medium text-slate-900 tabular-nums">{data.newQuantity}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Reference</dt>
                <dd className="text-slate-800">{data.referenceNumber ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Recorded by</dt>
                <dd className="text-slate-800">{data.recordedBy.name}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Recorded at</dt>
                <dd className="text-slate-800">{formatDateTime(data.createdAt)}</dd>
              </div>
              {data.notes ? (
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">Notes</dt>
                  <dd className="text-slate-800">{data.notes}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </QueryBoundary>
      </DialogContent>
    </Dialog>
  );
}
