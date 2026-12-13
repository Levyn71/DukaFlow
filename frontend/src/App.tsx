import { Route, Routes } from 'react-router-dom';

import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute, RequireRole } from '@/components/layout/ProtectedRoute';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { LoginPage } from '@/pages/LoginPage';
import { LowStockPage } from '@/pages/LowStockPage';
import { MovementsPage } from '@/pages/MovementsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ProductDetailPage } from '@/pages/ProductDetailPage';
import { ProductFormPage } from '@/pages/ProductFormPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { UsersPage } from '@/pages/UsersPage';

export default function App() {
  return (
    <TooltipProvider delayDuration={200}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route
              path="products/new"
              element={
                <RequireRole role="ADMIN">
                  <ProductFormPage />
                </RequireRole>
              }
            />
            <Route path="products/:id" element={<ProductDetailPage />} />
            <Route
              path="products/:id/edit"
              element={
                <RequireRole role="ADMIN">
                  <ProductFormPage />
                </RequireRole>
              }
            />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="movements" element={<MovementsPage />} />
            <Route path="low-stock" element={<LowStockPage />} />
            <Route
              path="reports"
              element={
                <RequireRole role="ADMIN">
                  <ReportsPage />
                </RequireRole>
              }
            />
            <Route
              path="users"
              element={
                <RequireRole role="ADMIN">
                  <UsersPage />
                </RequireRole>
              }
            />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>

      <Toaster richColors closeButton position="top-right" />
    </TooltipProvider>
  );
}

