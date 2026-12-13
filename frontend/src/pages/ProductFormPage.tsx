import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { z } from 'zod';

import { PageHeader } from '@/components/common/PageHeader';
import { QueryBoundary } from '@/components/common/QueryBoundary';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { productFormSchema, type ProductFormValues } from '@/schemas/forms';
import { listCategories } from '@/services/categories';
import { createProduct, getProduct, updateProduct } from '@/services/products';

const emptyValues: ProductFormValues = {
  name: '',
  sku: '',
  categoryId: '',
  description: '',
  purchasePrice: 0,
  sellingPrice: 0,
  quantity: 0,
  reorderLevel: 0,
  unit: 'pcs',
  imageUrl: '',
};

export function ProductFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const product = useQuery({
    queryKey: ['products', id],
    queryFn: () => getProduct(id as string),
    enabled: isEdit,
  });
  const categories = useQuery({
    queryKey: ['categories', 'options'],
    queryFn: () => listCategories({ pageSize: 100 }),
  });

  const form = useForm<z.input<typeof productFormSchema>, unknown, ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: emptyValues,
  });

  useEffect(() => {
    if (!product.data) return;
    form.reset({
      name: product.data.name,
      sku: product.data.sku,
      categoryId: product.data.categoryId ?? '',
      description: product.data.description ?? '',
      purchasePrice: Number(product.data.purchasePrice),
      sellingPrice: Number(product.data.sellingPrice),
      quantity: product.data.quantity,
      reorderLevel: product.data.reorderLevel,
      unit: product.data.unit,
      imageUrl: product.data.imageUrl ?? '',
    });
  }, [product.data, form]);

  const save = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      const payload = {
        name: values.name,
        sku: values.sku,
        categoryId: values.categoryId,
        description: values.description ?? null,
        purchasePrice: values.purchasePrice,
        sellingPrice: values.sellingPrice,
        reorderLevel: values.reorderLevel,
        unit: values.unit,
        imageUrl: values.imageUrl || null,
      };
      return isEdit
        ? updateProduct(id as string, payload)
        : createProduct({ ...payload, quantity: values.quantity });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(isEdit ? 'Product updated' : 'Product created');
      navigate(`/products/${saved.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === 'DUPLICATE_SKU') {
          form.setError('sku', { message: error.message });
          return;
        }
        setServerError(error.message);
        return;
      }
      setServerError('Could not save the product. Please try again.');
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit product' : 'Add product'}
        description={
          isEdit
            ? 'Update catalogue details and pricing. Stock is changed through inventory movements.'
            : 'Register a new product. Opening stock is recorded as a stock-in movement.'
        }
        actions={
          <Button asChild variant="outline">
            <Link to={isEdit ? `/products/${id}` : '/products'}>
              <ArrowLeft className="size-4" aria-hidden />
              Cancel
            </Link>
          </Button>
        }
      />

      <QueryBoundary
        isLoading={isEdit && product.isLoading}
        isError={isEdit && product.isError}
        error={product.error}
        onRetry={() => void product.refetch()}
        skeleton={<Skeleton className="h-96 w-full" />}
      >
        <Card>
          <CardHeader>
            <CardTitle>Product details</CardTitle>
            <CardDescription>Fields marked with * are required.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-6"
              onSubmit={form.handleSubmit(async (values) => {
                setServerError(null);
                await save.mutateAsync(values).catch(() => undefined);
              })}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="name">Product name *</Label>
                  <Input id="name" {...form.register('name')} />
                  {form.formState.errors.name ? (
                    <p className="text-xs text-red-600">{form.formState.errors.name.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sku">SKU *</Label>
                  <Input id="sku" placeholder="BEV-TEA-250" {...form.register('sku')} />
                  {form.formState.errors.sku ? (
                    <p className="text-xs text-red-600">{form.formState.errors.sku.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label>Category *</Label>
                  <Controller
                    control={form.control}
                    name="categoryId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger aria-label="Category">
                          <SelectValue placeholder="Select a category" />
                        </SelectTrigger>
                        <SelectContent>
                          {(categories.data?.data ?? []).map((category) => (
                            <SelectItem key={category.id} value={category.id}>
                              {category.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {form.formState.errors.categoryId ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.categoryId.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="purchasePrice">Purchase price (KES) *</Label>
                  <Input
                    id="purchasePrice"
                    type="number"
                    step="0.01"
                    min="0"
                    {...form.register('purchasePrice')}
                  />
                  {form.formState.errors.purchasePrice ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.purchasePrice.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sellingPrice">Selling price (KES) *</Label>
                  <Input
                    id="sellingPrice"
                    type="number"
                    step="0.01"
                    min="0"
                    {...form.register('sellingPrice')}
                  />
                  {form.formState.errors.sellingPrice ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.sellingPrice.message}
                    </p>
                  ) : null}
                </div>

                {!isEdit ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="quantity">Opening stock</Label>
                    <Input id="quantity" type="number" min="0" {...form.register('quantity')} />
                    {form.formState.errors.quantity ? (
                      <p className="text-xs text-red-600">
                        {form.formState.errors.quantity.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="reorderLevel">Reorder level</Label>
                  <Input id="reorderLevel" type="number" min="0" {...form.register('reorderLevel')} />
                  {form.formState.errors.reorderLevel ? (
                    <p className="text-xs text-red-600">
                      {form.formState.errors.reorderLevel.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="unit">Unit of measurement</Label>
                  <Input id="unit" placeholder="pcs, packet, bottle" {...form.register('unit')} />
                  {form.formState.errors.unit ? (
                    <p className="text-xs text-red-600">{form.formState.errors.unit.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="imageUrl">Image URL (optional)</Label>
                  <Input id="imageUrl" placeholder="https://…" {...form.register('imageUrl')} />
                  {form.formState.errors.imageUrl ? (
                    <p className="text-xs text-red-600">{form.formState.errors.imageUrl.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea id="description" rows={3} {...form.register('description')} />
                </div>
              </div>
              {serverError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {serverError}
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" asChild>
                  <Link to={isEdit ? `/products/${id}` : '/products'}>Cancel</Link>
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Save className="size-4" aria-hidden />
                  )}
                  {isEdit ? 'Save changes' : 'Create product'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </QueryBoundary>
    </div>
  );
}
