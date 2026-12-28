"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  Clock,
  Database,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Network,
  Search,
  Server,
  Settings,
  ShoppingBag,
  Terminal,
  Users,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { clearClientCache } from "@/lib/client-cache";
import { useSpa } from "@/components/SpaContext";
import ThemeToggle from "@/components/ThemeToggle";

interface PanelShellProps {
  user: SessionUser;
  demoMode?: boolean;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  children: React.ReactNode;
}

export const primaryNav = [
  { href: "/", label: "Home", icon: Home },
  { href: "/website", label: "Website", icon: LayoutGrid },
  { href: "/databases", label: "Database", icon: Database },
  { href: "/files", label: "Files", icon: FolderOpen },
  { href: "/domains", label: "Domains", icon: Globe },
  { href: "/accounts", label: "Accounts", icon: Users },
  { href: "/terminal", label: "Terminal", icon: Terminal },
];

export const toolsNav = [
  { href: "/dns", label: "DNS Zone", icon: Network },
  { href: "/nameservers", label: "Nameserver", icon: Server },
  { href: "/ftp", label: "FTP", icon: HardDrive },
  { href: "/git", label: "Git™", icon: GitBranch },
  { href: "/cron", label: "Cron", icon: Clock },
  { href: "/backups", label: "Backups", icon: Archive },
];

export const adminNav = [
  { href: "/reseller", label: "Order", icon: ShoppingBag },
];

export default function PanelShell({
  user,
  demoMode = false,
  searchQuery = "",
  onSearchChange,
  children,
}: PanelShellProps) {
  const spa = useSpa();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  if (spa) {
    return <>{children}</>;
  }

  const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "HostPanel";

  async function handleLogout() {
    setLoggingOut(true);
    try {
      clearClientCache();
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#f4f7fb] text-slate-900">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* aaPanel-style compact white + blue sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[184px] bg-white border-r border-slate-200/90 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="h-14 px-3.5 flex items-center justify-between border-b border-slate-100">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shrink-0 shadow-sm shadow-blue-600/20">
              <LayoutGrid className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block truncate font-bold text-slate-900 text-xs tracking-tight">
                {panelName}
              </span>
              <span className="block text-[10px] font-medium text-blue-600">
                Hosting Panel
              </span>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-slate-700"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 py-3 px-2.5 space-y-0.5 overflow-y-auto">
          {user.role === "domain_only" ? (
            [
              { href: "/domains", label: "Domains", icon: Globe },
              { href: "/dns", label: "DNS Zone", icon: Network },
              { href: "/nameservers", label: "Nameserver", icon: Server },
            ].map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
                    active
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                      : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })
          ) : (
            <>
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${active
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Tools
          </div>
          {toolsNav.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`relative flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all ${active
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {user.role === "admin" && (
            <>
              <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Admin
              </div>
              {adminNav.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`relative flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all ${active
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                      : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                      }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </>
          )}
            </>
          )}
        </nav>

        <div className="p-2.5 border-t border-slate-100 space-y-1">
          <Link
            href="/settings"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${pathname.startsWith("/settings")
              ? "bg-blue-600 text-white"
              : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
              }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </Link>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200/90 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  if (onSearchChange) onSearchChange(e.target.value);
                  else router.push(`/?q=${encodeURIComponent(e.target.value)}`);
                }}
                placeholder="Search (Ctrl+K)"
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle />

            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center uppercase shadow-sm">
                {user.username.slice(0, 1)}
              </div>
              <div className="hidden md:flex flex-col leading-tight">
                <span className="text-xs font-semibold text-slate-800">
                  {user.username}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-blue-600 font-medium">
                  {user.role}
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-5 w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
