import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

type QueryBoundaryProps = {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  onRetry?: () => void;
  skeleton?: ReactNode;
  children: ReactNode;
};

/** Standard loading / error handling for every data-driven section. */
export function QueryBoundary({
  isLoading,
  isError,
  error,
  onRetry,
  skeleton,
  children,
}: QueryBoundaryProps) {
  if (isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-live="polite">
        {skeleton ?? (
          <>
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </>
        )}
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-red-200 bg-red-50/60">
        <CardContent className="flex flex-col items-start gap-3 py-6">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="size-5" aria-hidden />
            <p className="font-medium">Something went wrong while loading this data.</p>
          </div>
          <p className="text-sm text-red-700/80">
            {error instanceof Error ? error.message : 'Please try again.'}
          </p>
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-4" aria-hidden />
              Retry
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}

type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
};

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        {icon ?? <Inbox className="size-5" aria-hidden />}
      </div>
      <p className="font-medium text-slate-900">{title}</p>
      {description ? <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
