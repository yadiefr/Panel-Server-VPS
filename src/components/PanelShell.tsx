"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  Archive,
  Clock,
  Cloud,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Home,
  LogOut,
  Menu,
  Network,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  Users,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { clearClientCache } from "@/lib/client-cache";
import { useSpa } from "@/components/SpaContext";

interface PanelShellProps {
  user: SessionUser;
  demoMode?: boolean;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  children: React.ReactNode;
}

const baseNav = [
  { href: "/", label: "Home", icon: Home },
  { href: "/domains", label: "Website", icon: Globe },
  { href: "/dns", label: "DNS Zone", icon: Network },
  { href: "/databases", label: "Databases", icon: Database },
  { href: "/files", label: "Files", icon: FolderOpen },
  { href: "/git", label: "Git™", icon: GitBranch },
  { href: "/logs", label: "Logs", icon: FileText },
  { href: "/terminal", label: "Terminal", icon: Terminal },
  { href: "/cron", label: "Cron", icon: Clock },
  { href: "/backups", label: "Backups", icon: Archive },
  { href: "/security", label: "Security", icon: ShieldCheck },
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

  const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "Cloud IF23";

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

  const allNav =
    user.role === "admin"
      ? [
        ...baseNav,
        { href: "/monitor", label: "Monitor", icon: Activity },
        { href: "/reseller", label: "Order", icon: ShoppingBag },
        { href: "/admin", label: "Clients", icon: Users },
        { href: "/settings", label: "Settings", icon: Settings },
      ]
      : [...baseNav, { href: "/settings", label: "Settings", icon: Settings }];

  return (
    <div className="min-h-screen flex bg-[#f4f7fb]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-56 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-100">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-sm shadow-blue-600/20">
              <Cloud className="w-4.5 h-4.5 text-white" />
            </div>
            <div className="leading-tight">
              <span className="font-bold text-slate-900 text-sm tracking-tight">
                {panelName}
              </span>
              <span className="block text-[10px] uppercase tracking-widest text-blue-600 font-semibold">
                Web Panel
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
          {allNav.map((item) => {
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
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-100">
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
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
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
                placeholder="Cari menu atau fitur hosting..."
                className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${demoMode
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-blue-50 text-blue-700 border-blue-200"
                }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${demoMode ? "bg-amber-500" : "bg-blue-600"
                  }`}
              />
              {demoMode ? "Demo" : "Online"}
            </span>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center uppercase">
                {user.username.slice(0, 1)}
              </div>
              <div className="hidden md:flex flex-col leading-tight">
                <span className="text-xs font-semibold text-slate-800">
                  {user.username}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500">
                  {user.role}
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
