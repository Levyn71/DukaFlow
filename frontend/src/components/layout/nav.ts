import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  LayoutDashboard,
  Package,
  Settings,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/inventory', label: 'Inventory', icon: Boxes },
  { to: '/movements', label: 'Stock Movements', icon: ArrowLeftRight },
  { to: '/low-stock', label: 'Low Stock', icon: AlertTriangle },
  { to: '/reports', label: 'Reports', icon: BarChart3, adminOnly: true },
  { to: '/users', label: 'Users', icon: Users, adminOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function pageTitleFor(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  const item = NAV_ITEMS.find(
    (entry) => entry.to !== '/' && pathname.startsWith(entry.to),
  );
  return item?.label ?? 'DukaFlow';
}
