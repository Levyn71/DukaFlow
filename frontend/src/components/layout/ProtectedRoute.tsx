import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { useAuth } from '@/contexts/AuthContext';
import type { Role } from '@/types/api';

export function FullPageLoader() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-slate-50">
      <div className="flex items-center gap-2 text-slate-500">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        <span className="text-sm">Loading DukaFlow…</span>
      </div>
    </div>
  );
}

export function ProtectedRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullPageLoader />;
  if (!user) {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  return <Outlet />;
}

export function RequireRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <ForbiddenPage />;
  return <>{children}</>;
}
