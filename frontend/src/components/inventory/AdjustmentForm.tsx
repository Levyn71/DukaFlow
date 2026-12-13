import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api';
import { adjustmentFormSchema, type AdjustmentFormValues } from '@/schemas/forms';
import { recordAdjustment } from '@/services/inventory';
import { listProducts } from '@/services/products';

export function AdjustmentForm({ initialProductId }: { initialProductId?: string }) {
  const queryClient = useQueryClient();
  const products = useQuery({
    queryKey: ['products', 'options'],
    queryFn: () => listProducts({ pageSize: 100, sortBy: 'name', sortDir: 'asc' }),
  });

  const form = useForm<z.input<typeof adjustmentFormSchema>, unknown, AdjustmentFormValues>({
    resolver: zodResolver(adjustmentFormSchema),
    defaultValues: {
      productId: initialProductId ?? '',
      newQuantity: 0,
      notes: '',
      referenceNumber: '',
    },
  });

  const selected = products.data?.data.find((product) => product.id === form.watch('productId'));
  const delta = selected ? Number(form.watch('newQuantity')) - selected.quantity : 0;

  const mutation = useMutation({
    mutationFn: (values: AdjustmentFormValues) =>
      recordAdjustment({
        productId: values.productId,
        newQuantity: values.newQuantity,
        notes: values.notes,
        referenceNumber: values.referenceNumber || null,
      }),
    onSuccess: async (movement) => {
      toast.success(`Stock adjusted to ${movement.newQuantity} ${movement.unit}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['alerts'] }),
      ]);
      form.reset({ ...form.getValues(), notes: '', referenceNumber: '' });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not record the adjustment');
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={form.handleSubmit(async (values) => {
        await mutation.mutateAsync(values).catch(() => undefined);
      })}
    >
      <div className="space-y-1.5">
        <Label>Product *</Label>
        <Controller
          control={form.control}
          name="productId"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(value) => {
                field.onChange(value);
                const product = products.data?.data.find((entry) => entry.id === value);
                if (product) form.setValue('newQuantity', product.quantity);
              }}
            >
              <SelectTrigger aria-label="Product">
                <SelectValue placeholder="Select a product" />
              </SelectTrigger>
              <SelectContent>
                {(products.data?.data ?? []).map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name} · {product.sku}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {form.formState.errors.productId ? (
          <p className="text-xs text-red-600">{form.formState.errors.productId.message}</p>
        ) : null}
      </div>

      {selected ? (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <p className="text-slate-500">
            Recorded stock: <span className="font-medium text-slate-900">{selected.quantity}</span>{' '}
            {selected.unit}
          </p>
          <p className="mt-1 text-slate-500">
            Difference: <span className="font-medium text-slate-900">{delta > 0 ? `+${delta}` : delta}</span>
          </p>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="adjustment-quantity">Counted quantity *</Label>
        <Input
          id="adjustment-quantity"
          type="number"
          min="0"
          {...form.register('newQuantity')}
        />
        {form.formState.errors.newQuantity ? (
          <p className="text-xs text-red-600">{form.formState.errors.newQuantity.message}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="adjustment-reference">Reference number</Label>
        <Input id="adjustment-reference" placeholder="ADJ-1001" {...form.register('referenceNumber')} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="adjustment-notes">Reason *</Label>
        <Textarea
          id="adjustment-notes"
          rows={2}
          placeholder="Stock count correction, damaged units, returns…"
          {...form.register('notes')}
        />
        {form.formState.errors.notes ? (
          <p className="text-xs text-red-600">{form.formState.errors.notes.message}</p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Record adjustment
      </Button>
    </form>
  );
}
