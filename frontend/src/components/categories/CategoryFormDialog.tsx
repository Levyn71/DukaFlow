import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { categoryFormSchema, type CategoryFormValues } from '@/schemas/forms';
import { createCategory, updateCategory } from '@/services/categories';
import type { Category } from '@/types/api';

type CategoryFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: Category | null;
};

export function CategoryFormDialog({ open, onOpenChange, category }: CategoryFormDialogProps) {
  const queryClient = useQueryClient();

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const serverError = form.formState.errors.root?.message;

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: category?.name ?? '',
      description: category?.description ?? '',
    });
    form.clearErrors('root');
  }, [open, category, form]);

  const save = useMutation({
    mutationFn: (values: CategoryFormValues) =>
      category
        ? updateCategory(category.id, { name: values.name, description: values.description ?? null })
        : createCategory({ name: values.name, description: values.description ?? null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(category ? 'Category updated' : 'Category created');
      onOpenChange(false);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === 'CATEGORY_EXISTS') {
          form.setError('name', { message: error.message });
          return;
        }
        form.setError('root', { type: 'server', message: error.message });
        return;
      }
      form.setError('root', {
        type: 'server',
        message: 'Could not save the category. Please try again.',
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? 'Edit category' : 'New category'}</DialogTitle>
          <DialogDescription>
            Categories group products and must be unique by name.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={form.handleSubmit(async (values) => {
            form.clearErrors('root');
            await save.mutateAsync(values).catch(() => undefined);
          })}
        >
          <div className="space-y-1.5">
            <Label htmlFor="category-name">Name *</Label>
            <Input id="category-name" {...form.register('name')} />
            {form.formState.errors.name ? (
              <p className="text-xs text-red-600">{form.formState.errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category-description">Description</Label>
            <Textarea id="category-description" rows={3} {...form.register('description')} />
            {form.formState.errors.description ? (
              <p className="text-xs text-red-600">{form.formState.errors.description.message}</p>
            ) : null}
          </div>

          {serverError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {category ? 'Save changes' : 'Create category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
