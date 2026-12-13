import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { MovementType, StockStatus } from '@/types/api';
import { MOVEMENT_TYPE_LABEL, STOCK_STATUS_LABEL } from '@/utils/format';

const stockStyles: Record<StockStatus, string> = {
  IN_STOCK: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  LOW_STOCK: 'border-amber-200 bg-amber-50 text-amber-800',
  OUT_OF_STOCK: 'border-red-200 bg-red-50 text-red-700',
};

export function StockStatusBadge({
  status,
  className,
}: {
  status: StockStatus;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn('font-medium', stockStyles[status], className)}>
      {STOCK_STATUS_LABEL[status]}
    </Badge>
  );
}

const movementStyles: Record<MovementType, string> = {
  STOCK_IN: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  STOCK_OUT: 'border-blue-200 bg-blue-50 text-blue-700',
  ADJUSTMENT: 'border-slate-300 bg-slate-100 text-slate-700',
};

export function MovementTypeBadge({ type }: { type: MovementType }) {
  return (
    <Badge variant="outline" className={cn('font-medium', movementStyles[type])}>
      {MOVEMENT_TYPE_LABEL[type]}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: 'ADMIN' | 'STAFF' }) {
  return (
    <Badge
      variant="outline"
      className={
        role === 'ADMIN'
          ? 'border-slate-900/15 bg-slate-900 text-white'
          : 'border-slate-200 bg-slate-50 text-slate-600'
      }
    >
      {role === 'ADMIN' ? 'Administrator' : 'Staff'}
    </Badge>
  );
}
