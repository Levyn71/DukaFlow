import type { LucideIcon } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type StatCardProps = {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: 'default' | 'warning' | 'danger' | 'success';
};

const toneStyles = {
  default: 'bg-slate-100 text-slate-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-700',
  success: 'bg-emerald-50 text-emerald-700',
} as const;

export function StatCard({ label, value, hint, icon: Icon, tone = 'default' }: StatCardProps) {
  return (
    <Card className="gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {value}
          </p>
        </div>
        <span className={cn('flex size-10 items-center justify-center rounded-lg', toneStyles[tone])}>
          <Icon className="size-5" aria-hidden />
        </span>
      </div>
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </Card>
  );
}
