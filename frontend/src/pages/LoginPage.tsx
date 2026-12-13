import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, Loader2, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { loginFormSchema, type LoginFormValues } from '@/schemas/forms';

export function LoginPage() {
  const { user, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  if (!isLoading && user) {
    return <Navigate to={from} replace />;
  }

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate(from, { replace: true });
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : 'Unable to sign in. Please try again.',
      );
    }
  }

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between bg-slate-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <Boxes className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight">DukaFlow</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">
            Take control of your stock. Run your business better.
          </h1>
          <p className="mt-4 text-slate-300">
            Products, categories, stock movements and reports in one place — with a complete audit
            trail behind every unit that moves.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            <li className="flex items-center gap-3">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Real-time stock levels and low-stock alerts
            </li>
            <li className="flex items-center gap-3">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Every stock-in and stock-out recorded immutably
            </li>
            <li className="flex items-center gap-3">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Inventory valuation and exportable reports
            </li>
          </ul>
        </div>

        <p className="text-xs text-slate-500">
          For small shops, mini-supermarkets, wholesalers and distributors.
        </p>
      </section>

      <section className="flex items-center justify-center bg-slate-50 p-6">
        <Card className="w-full max-w-md p-6 sm:p-8">
          <CardHeader className="px-0 pt-0">
            <CardTitle className="text-xl">Sign in to DukaFlow</CardTitle>
            <CardDescription>Use the account created by your administrator.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@shop.co.ke"
                  aria-invalid={Boolean(form.formState.errors.email)}
                  {...form.register('email')}
                />
                {form.formState.errors.email ? (
                  <p className="text-xs text-red-600">{form.formState.errors.email.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  aria-invalid={Boolean(form.formState.errors.password)}
                  {...form.register('password')}
                />
                {form.formState.errors.password ? (
                  <p className="text-xs text-red-600">{form.formState.errors.password.message}</p>
                ) : null}
              </div>

              {serverError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {serverError}
                </div>
              ) : null}

              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <LockKeyhole className="size-4" aria-hidden />
                )}
                Sign in
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
