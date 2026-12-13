import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';

import { StockStatusBadge } from '@/components/common/badges';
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
import { stockMovementFormSchema, type StockMovementFormValues } from '@/schemas/forms';
import { recordStockIn, recordStockOut } from '@/services/inventory';
import { listProducts } from '@/services/products';
import { formatNumber } from '@/utils/format';

export function StockMovementForm({
  mode,
  initialProductId,
}: {
  mode: 'stock-in' | 'stock-out';
  initialProductId?: string;
}) {
  const queryClient = useQueryClient();
  const products = useQuery({
    queryKey: ['products', 'options'],
    queryFn: () => listProducts({ pageSize: 100, sortBy: 'name', sortDir: 'asc' }),
  });

  const form = useForm<
    z.input<typeof stockMovementFormSchema>,
    unknown,
    StockMovementFormValues
  >({
    resolver: zodResolver(stockMovementFormSchema),
    defaultValues: {
      productId: initialProductId ?? '',
      quantity: 1,
      referenceNumber: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (initialProductId) form.setValue('productId', initialProductId);
  }, [initialProductId, form]);

  const selected = products.data?.data.find((product) => product.id === form.watch('productId'));

  const mutation = useMutation({
    mutationFn: (values: StockMovementFormValues) => {
      const payload = {
        productId: values.productId,
        quantity: values.quantity,
        referenceNumber: values.referenceNumber || null,
        notes: values.notes || null,
      };
      return mode === 'stock-in' ? recordStockIn(payload) : recordStockOut(payload);
    },
    onSuccess: async (movement) => {
      toast.success(
        `${mode === 'stock-in' ? 'Received' : 'Issued'} ${movement.quantity} ${movement.unit} — stock is now ${movement.newQuantity}`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['alerts'] }),
      ]);
      form.reset({ ...form.getValues(), quantity: 1, notes: '', referenceNumber: '' });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not record the movement');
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
            <Select value={field.value} onValueChange={field.onChange}>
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <div>
            <p className="text-xs text-slate-500">Current stock</p>
            <p className="font-medium text-slate-900 tabular-nums">
              {formatNumber(selected.quantity)} {selected.unit}
            </p>
          </div>
          <StockStatusBadge status={selected.stockStatus} />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={`${mode}-quantity`}>Quantity *</Label>
        <Input id={`${mode}-quantity`} type="number" min="1" {...form.register('quantity')} />
        {form.formState.errors.quantity ? (
          <p className="text-xs text-red-600">{form.formState.errors.quantity.message}</p>
        ) : null}
        {mode === 'stock-out' && selected && Number(form.watch('quantity')) > selected.quantity ? (
          <p className="text-xs text-amber-700">
            Only {selected.quantity} {selected.unit} available — the server will reject this.
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${mode}-reference`}>Reference number</Label>
        <Input
          id={`${mode}-reference`}
          placeholder={mode === 'stock-in' ? 'GRN-1001' : 'INV-2054'}
          {...form.register('referenceNumber')}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${mode}-notes`}>Notes</Label>
        <Textarea id={`${mode}-notes`} rows={2} {...form.register('notes')} />
      </div>

      <Button type="submit" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {mode === 'stock-in' ? 'Record stock in' : 'Record stock out'}
      </Button>
    </form>
  );
}
