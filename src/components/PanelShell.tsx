"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  Clock,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  Server,
  ShieldCheck,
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

const navItems = [
  { href: "/", label: "Tools", icon: LayoutGrid },
  { href: "/domains", label: "Domains & PHP", icon: Globe },
  { href: "/databases", label: "Databases", icon: Database },
  { href: "/files", label: "File Manager", icon: FolderOpen },
  { href: "/git", label: "Git™ Version Control", icon: GitBranch },
  { href: "/terminal", label: "Terminal", icon: Terminal },
  { href: "/cron", label: "Cron Jobs", icon: Clock },
  { href: "/logs", label: "Error Logs", icon: FileText },
  { href: "/backups", label: "Backups", icon: Archive },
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

  // When rendered inside the persistent SPA workspace, don't duplicate sidebar/header.
  if (spa) {
    return <>{children}</>;
  }

  const currentPath = pathname;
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

  const allNav =
    user.role === "admin"
      ? [...navItems, { href: "/admin", label: "Kelola Klien", icon: Users }]
      : navItems;

  return (
    <div className="min-h-screen flex bg-[#f1f5f9]">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar (cPanel Jupiter Style) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#1b2434] text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#ff6c2c] flex items-center justify-center shadow-sm">
              <Server className="w-4 h-4 text-white" />
            </div>
            <div className="leading-tight">
              <span className="font-bold text-white text-base tracking-tight">
                {panelName}
              </span>
              <span className="block text-[10px] uppercase tracking-widest text-slate-400">
                Web Hosting
              </span>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {allNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? currentPath === "/"
                : currentPath.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#ff6c2c] text-white shadow-sm"
                    : "text-slate-300 hover:bg-[#27344b] hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-2.5 text-xs text-slate-300 mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="font-medium text-white">Cloudflare Tunnel</div>
              <div className="text-slate-400">Isolated Web Stack</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <button
              className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  if (onSearchChange) {
                    onSearchChange(e.target.value);
                  } else {
                    router.push(`/?q=${encodeURIComponent(e.target.value)}`);
                  }
                }}
                placeholder="Cari fitur hosting (mis. File, PHP, Database, Cron)..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#ff6c2c]/30 focus:border-[#ff6c2c]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                demoMode
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  demoMode ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              {demoMode ? "Mode Demo" : "Server Online"}
            </span>

            <div className="hidden md:flex flex-col text-right leading-tight">
              <span className="text-sm font-semibold text-slate-800">
                {user.username}
              </span>
              <span className="text-[11px] uppercase tracking-wider text-slate-500">
                {user.role}
              </span>
            </div>

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
