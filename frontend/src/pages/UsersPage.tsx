import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, ShieldCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { RoleBadge } from '@/components/common/badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
import { UserFormDialog } from '@/components/users/UserFormDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { deleteUser, listUsers, updateUser } from '@/services/users';
import type { Role, User } from '@/types/api';
import { formatDate } from '@/utils/format';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);

  const users = useQuery({
    queryKey: ['users', { search }],
    queryFn: ({ signal }) => listUsers({ search: search || undefined, pageSize: 100 }, signal),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['users'] });
  };

  const update = useMutation({
    mutationFn: ({ user, payload }: { user: User; payload: { role?: Role; isActive?: boolean } }) =>
      updateUser(user.id, payload),
    onSuccess: async () => {
      await refresh();
      toast.success('Account updated');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'Could not update the account'),
  });

  const remove = useMutation({
    mutationFn: deleteUser,
    onSuccess: async (result) => {
      await refresh();
      toast.success(result.message ?? 'Account deleted');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'Could not delete the account'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage who can access DukaFlow and what they can do."
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-4" aria-hidden />
            Add user
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="relative max-w-md">
            <label htmlFor="user-search" className="sr-only">
              Search users
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <Input
              id="user-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name or email…"
              className="pl-8"
            />
          </div>

          <QueryBoundary
            isLoading={users.isLoading}
            isError={users.isError}
            error={users.error}
            onRetry={() => void users.refetch()}
          >
            {users.data && users.data.data.length === 0 ? (
              <EmptyState
                title="No users found"
                description="Create an account for a colleague to get started."
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(users.data?.data ?? []).map((account) => {
                      const isSelf = account.id === currentUser?.id;
                      return (
                        <TableRow key={account.id}>
                          <TableCell className="font-medium text-slate-900">
                            {account.name}
                            {isSelf ? (
                              <span className="ml-2 text-xs font-normal text-slate-500">(you)</span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-slate-600">{account.email}</TableCell>
                          <TableCell>
                            <RoleBadge role={account.role} />
                          </TableCell>
                          <TableCell>
                            <span
                              className={
                                account.isActive
                                  ? 'text-sm text-emerald-700'
                                  : 'text-sm text-slate-400'
                              }
                            >
                              {account.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs text-slate-500">
                            {formatDate(account.createdAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              {!isSelf ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={
                                      account.role === 'ADMIN'
                                        ? 'Change to staff'
                                        : 'Make administrator'
                                    }
                                    title={
                                      account.role === 'ADMIN'
                                        ? 'Change to staff'
                                        : 'Make administrator'
                                    }
                                    onClick={() =>
                                      update.mutate({
                                        user: account,
                                        payload: {
                                          role: account.role === 'ADMIN' ? 'STAFF' : 'ADMIN',
                                        },
                                      })
                                    }
                                  >
                                    <ShieldCheck className="size-4" aria-hidden />
                                  </Button>
                                  {account.isActive ? (
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label="Deactivate account"
                                      title="Deactivate account"
                                      onClick={() =>
                                        update.mutate({
                                          user: account,
                                          payload: { isActive: false },
                                        })
                                      }
                                    >
                                      <UserX className="size-4" aria-hidden />
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        update.mutate({
                                          user: account,
                                          payload: { isActive: true },
                                        })
                                      }
                                    >
                                      Reactivate
                                    </Button>
                                  )}
                                  <ConfirmDialog
                                    trigger={
                                      <Button variant="ghost" size="sm">
                                        Delete
                                      </Button>
                                    }
                                    title="Delete this account?"
                                    description={`"${account.name}" will be removed. If the user has recorded stock movements, the account is deactivated instead so the audit trail stays intact.`}
                                    confirmLabel="Delete"
                                    destructive
                                    onConfirm={async () => {
                                      await remove.mutateAsync(account.id);
                                    }}
                                  />
                                </>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </QueryBoundary>
        </CardContent>
      </Card>

      <UserFormDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
