import { LogOut, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { RoleBadge } from '@/components/common/badges';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/contexts/AuthContext';
import { formatDate } from '@/utils/format';

export function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your account and session details." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Details from your DukaFlow account.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
                {user?.name
                  ?.split(' ')
                  .map((part) => part[0])
                  .slice(0, 2)
                  .join('')}
              </span>
              <div>
                <p className="font-medium text-slate-900">{user?.name}</p>
                <p className="text-sm text-slate-500">{user?.email}</p>
              </div>
            </div>

            <Separator />

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Role</dt>
                <dd className="mt-1">
                  {user ? <RoleBadge role={user.role} /> : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Account status</dt>
                <dd className="mt-1 text-slate-800">{user?.isActive ? 'Active' : 'Inactive'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Member since</dt>
                <dd className="mt-1 text-slate-800">
                  {user ? formatDate(user.createdAt) : '—'}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Permissions</CardTitle>
            <CardDescription>What your role allows in this workspace.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            {user?.role === 'ADMIN' ? (
              <>
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 text-emerald-600" aria-hidden />
                  Full access: products, categories, users, inventory operations, reports and
                  exports.
                </p>
                <p>
                  Administrator actions are always re-checked on the server — hiding a button in the
                  interface is never the only protection.
                </p>
              </>
            ) : (
              <>
                <p>
                  Staff accounts can view products, inventory and stock movements, and record
                  stock-in, stock-out and adjustment operations.
                </p>
                <p>User management, product editing and cost-based reports are restricted.</p>
              </>
            )}
            <Separator />
            <div className="flex items-center justify-between">
              <p className="text-slate-600">Signed in on this device</p>
              <Button variant="outline" onClick={handleLogout}>
                <LogOut className="size-4" aria-hidden />
                Sign out
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>
            Password changes are not part of the MVP; an administrator can create a replacement
            account with a new temporary password.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
