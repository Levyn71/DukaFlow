import { ShieldX } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';

export function ForbiddenPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <ShieldX className="size-6" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Access restricted</h1>
      <p className="mt-2 max-w-sm text-sm text-slate-500">
        This area is only available to administrators. If you need access, ask an administrator to
        update your role.
      </p>
      <Button asChild variant="outline" className="mt-5">
        <Link to="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
