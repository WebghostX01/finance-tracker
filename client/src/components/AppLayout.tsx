import { Suspense, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LayoutDashboard, ArrowLeftRight, LogOut, Menu, PiggyBank, Repeat, Settings, Tags, Target, Wallet } from "lucide-react";
import { useAuth } from "../context/useAuth";
import { useToast } from "../context/useToast";
import ConfirmDialog from "./ConfirmDialog";
import ServerWakeNotice from "./ServerWakeNotice";
import PageFallback from "./PageFallback";
import { APP_NAME } from "../config";
import ThemeToggle from "./ThemeToggle";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/transactions", label: "Transactions", icon: ArrowLeftRight, end: false },
  { to: "/budgets", label: "Budgets", icon: Target, end: false },
  { to: "/recurring", label: "Recurring", icon: Repeat, end: false },
  { to: "/categories", label: "Categories", icon: Tags, end: false },
  { to: "/goals", label: "Goals", icon: PiggyBank, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
];

function SidebarContent({ onNavigate, onLogout }: { onNavigate?: () => void; onLogout: () => void }) {
  const { user } = useAuth();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
          <Wallet size={18} />
        </div>
        <span className="text-lg font-semibold text-slate-900">{APP_NAME}</span>
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50"
              }`
            }
          >
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <p className="truncate px-3 pb-2 text-xs text-slate-500">{user?.email}</p>
        <button
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          <LogOut size={18} />
          Log out
        </button>
      </div>
    </div>
  );
}

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const { logout } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();

  function askToLogOut() {
    setOpen(false); // close the phone menu, so only the dialog is on screen
    setConfirmingLogout(true);
  }
  const title =
    pathname === "/import"
      ? "Import transactions"
      : (links.find((l) => (l.end ? pathname === l.to : pathname.startsWith(l.to)))?.label ?? APP_NAME);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 bg-surface lg:block">
        <SidebarContent onLogout={askToLogOut} />
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-surface shadow-xl">
            <SidebarContent onNavigate={() => setOpen(false)} onLogout={askToLogOut} />
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-surface/80 px-4 backdrop-blur lg:px-8">
          <button
            onClick={() => setOpen(true)}
            className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>
          <span className="text-sm font-medium text-slate-600">{title}</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-4 lg:p-8">
          <ServerWakeNotice className="mb-6" />
          {/* the sidebar and top bar stay while a page's code downloads */}
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <ConfirmDialog
        open={confirmingLogout}
        title="Log out?"
        message="You'll need to log in again to see your finances."
        confirmLabel="Log out"
        busyLabel="Logging out..."
        tone="neutral"
        onConfirm={async () => {
          logout(); // the login page takes over
          toast.success("You've been logged out");
        }}
        onClose={() => setConfirmingLogout(false)}
      />
    </div>
  );
}