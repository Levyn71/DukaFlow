import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { CategoryFormDialog } from '@/components/categories/CategoryFormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, QueryBoundary } from '@/components/common/QueryBoundary';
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
import { deleteCategory, listCategories } from '@/services/categories';
import type { Category } from '@/types/api';
import { formatDate } from '@/utils/format';

export function CategoriesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);

  const categories = useQuery({
    queryKey: ['categories', { search }],
    queryFn: ({ signal }) => listCategories({ search: search || undefined, pageSize: 100 }, signal),
  });

  const remove = useMutation({
    mutationFn: deleteCategory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Category deleted');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete the category');
    },
  });

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(category: Category) {
    setEditing(category);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description="Organise your catalogue into meaningful groups."
        actions={
          isAdmin ? (
            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              Add category
            </Button>
          ) : null
        }
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="relative max-w-md">
            <label htmlFor="category-search" className="sr-only">
              Search categories
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <Input
              id="category-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search categories…"
              className="pl-8"
            />
          </div>

          <QueryBoundary
            isLoading={categories.isLoading}
            isError={categories.isError}
            error={categories.error}
            onRetry={() => void categories.refetch()}
            skeleton={
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                  <div key={index} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            }
          >
            {categories.data && categories.data.data.length === 0 ? (
              <EmptyState
                title={search ? 'No matching categories' : 'No categories yet'}
                description={
                  search
                    ? 'Try a different search term.'
                    : 'Create categories to organise products and power the dashboard breakdown.'
                }
                action={
                  isAdmin && !search ? (
                    <Button onClick={openCreate}>
                      <Plus className="size-4" aria-hidden />
                      Add category
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Products</TableHead>
                      <TableHead>Created</TableHead>
                      {isAdmin ? <TableHead className="text-right">Actions</TableHead> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(categories.data?.data ?? []).map((category) => (
                      <TableRow key={category.id}>
                        <TableCell className="font-medium text-slate-900">
                          {category.name}
                        </TableCell>
                        <TableCell className="max-w-md truncate text-slate-600">
                          {category.description ?? '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            to={`/products?categoryId=${category.id}`}
                            className="text-sm font-medium text-emerald-700 hover:underline"
                          >
                            {category.productCount}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          {formatDate(category.createdAt)}
                        </TableCell>
                        {isAdmin ? (
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Edit ${category.name}`}
                                onClick={() => openEdit(category)}
                              >
                                <Pencil className="size-4" aria-hidden />
                              </Button>
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Delete ${category.name}`}
                                  >
                                    <Trash2 className="size-4" aria-hidden />
                                  </Button>
                                }
                                title="Delete this category?"
                                description={
                                  category.productCount > 0
                                    ? `"${category.name}" has ${category.productCount} product(s). Reassign them first — the server will refuse the deletion.`
                                    : `"${category.name}" will be permanently removed.`
                                }
                                confirmLabel="Delete"
                                destructive
                                onConfirm={async () => {
                                  await remove.mutateAsync(category.id);
                                }}
                              />
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </QueryBoundary>
        </CardContent>
      </Card>

      <CategoryFormDialog open={dialogOpen} onOpenChange={setDialogOpen} category={editing} />
    </div>
  );
}
