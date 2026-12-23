import { Suspense, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Boxes,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  ShoppingCart,
  Users,
  type LucideIcon,
} from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { useAuth } from "../auth/AuthContext";
import type { Role } from "../types/api";
import ChangePasswordModal from "./ChangePasswordModal";
import ErrorBoundary from "./ErrorBoundary";
import Modal from "./Modal";
import PageSpinner from "./PageSpinner";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
}

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["admin", "manager"] },
  { to: "/products", label: "Products", icon: Package },
  { to: "/orders", label: "Orders", icon: ShoppingCart },
  { to: "/audit-logs", label: "Audit logs", icon: ScrollText, roles: ["admin", "manager"] },
  { to: "/users", label: "Users", icon: Users, roles: ["admin"] },
];

const iconBtn = "rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900";

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="space-y-1">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            clsx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )
          }
        >
          <item.icon className="size-[18px]" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserBlock({
  name,
  role,
  onChangePassword,
  onLogout,
}: {
  name: string;
  role: Role;
  onChangePassword: () => void;
  onLogout: () => void;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-3 rounded-lg p-2">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
        {initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-xs capitalize text-slate-500">{role}</p>
      </div>
      <button onClick={onChangePassword} aria-label="Change password" title="Change password" className={iconBtn}>
        <KeyRound className="size-[18px]" />
      </button>
      <button onClick={onLogout} aria-label="Sign out" title="Sign out" className={iconBtn}>
        <LogOut className="size-[18px]" />
      </button>
    </div>
  );
}

export default function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  if (!user) return null;

  const items = NAV.filter((i) => !i.roles || hasRole(...i.roles));

  const onLogout = async () => {
    setMenuOpen(false);
    await logout();
    toast.success("Signed out");
  };
  const openPassword = () => {
    setMenuOpen(false);
    setPasswordOpen(true);
  };

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="grid size-9 place-items-center rounded-lg bg-indigo-600 text-white">
            <Boxes className="size-5" />
          </div>
          <span className="font-semibold tracking-tight">Inventory OMS</span>
        </div>
        <div className="flex-1 px-3">
          <NavList items={items} />
        </div>
        <div className="border-t border-slate-200 p-3">
          <UserBlock name={user.name} role={user.role} onChangePassword={openPassword} onLogout={onLogout} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <button onClick={() => setMenuOpen(true)} aria-label="Open menu" className={iconBtn}>
            <Menu className="size-5" />
          </button>
          <span className="font-semibold tracking-tight">Inventory OMS</span>
          <span className="w-9" />
        </header>

        <main className="flex-1">
          <div className="mx-auto max-w-7xl px-6 py-8">
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageSpinner />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <Modal open={menuOpen} title="Menu" onClose={() => setMenuOpen(false)} variant="drawerLeft">
        <NavList items={items} onNavigate={() => setMenuOpen(false)} />
        <div className="mt-6 border-t border-slate-200 pt-4">
          <UserBlock name={user.name} role={user.role} onChangePassword={openPassword} onLogout={onLogout} />
        </div>
      </Modal>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}