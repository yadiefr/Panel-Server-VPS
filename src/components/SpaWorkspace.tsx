"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import { SpaContext } from "@/components/SpaContext";
import { clearClientCache, getCached, setCached } from "@/lib/client-cache";
import type { SessionUser } from "@/lib/types";
import ToolsView from "@/components/ToolsView";
import DomainsPage from "@/app/domains/page";
import DatabasesPage from "@/app/databases/page";
import FilesPage from "@/app/files/page";
import GitPage from "@/app/git/page";
import TerminalPage from "@/app/terminal/page";
import CronPage from "@/app/cron/page";
import LogsPage from "@/app/logs/page";
import BackupsPage from "@/app/backups/page";
import AdminPage from "@/app/admin/page";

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

export default function SpaWorkspace({ initialPath = "/" }: { initialPath?: string }) {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [checkingAuth, setCheckingAuth] = useState(!cachedMe);

  const [activePath, setActivePath] = useState(initialPath);
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "HostPanel";

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const me = await res.json();
        setUser(me.user);
        setDemoMode(me.demoMode);
        setCached("me", { user: me.user, demoMode: me.demoMode });
      })
      .finally(() => setCheckingAuth(false));
  }, [router]);

  useEffect(() => {
    const onPopState = () => {
      setActivePath(window.location.pathname || "/");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((href: string) => {
    const clean = href.split("#")[0] || "/";
    setActivePath(clean);
    setMobileOpen(false);
    if (typeof window !== "undefined" && window.location.pathname !== clean) {
      window.history.pushState({}, "", clean);
    }
  }, []);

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

  if (checkingAuth || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-slate-600 text-sm">
        Memuat panel hosting...
      </div>
    );
  }

  const allNav =
    user.role === "admin"
      ? [...navItems, { href: "/admin", label: "Kelola Klien", icon: Users }]
      : navItems;

  let activeView: React.ReactNode;
  switch (activePath) {
    case "/domains":
      activeView = <DomainsPage />;
      break;
    case "/databases":
      activeView = <DatabasesPage />;
      break;
    case "/files":
      activeView = <FilesPage />;
      break;
    case "/git":
      activeView = <GitPage />;
      break;
    case "/terminal":
      activeView = <TerminalPage />;
      break;
    case "/cron":
      activeView = <CronPage />;
      break;
    case "/logs":
      activeView = <LogsPage />;
      break;
    case "/backups":
      activeView = <BackupsPage />;
      break;
    case "/admin":
      activeView = user.role === "admin" ? <AdminPage /> : <ToolsView />;
      break;
    default:
      activeView = <ToolsView />;
      break;
  }

  return (
    <SpaContext.Provider value={{ activePath, navigate, search, setSearch }}>
      <div className="min-h-screen flex bg-[#f1f5f9]">
        {mobileOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        <aside
          className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#1b2434] text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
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
            </button>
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
                  ? activePath === "/"
                  : activePath.startsWith(item.href);
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => navigate(item.href)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#ff6c2c] text-white shadow-sm"
                      : "text-slate-300 hover:bg-[#27344b] hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10">
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="font-medium text-white">Cloudflare Tunnel</div>
                <div className="text-slate-400">Isolated Web Stack</div>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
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
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (activePath !== "/") navigate("/");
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

          <main className="flex-1 p-4 lg:p-6 max-w-[1400px] w-full mx-auto">
            {activeView}
          </main>
        </div>
      </div>
    </SpaContext.Provider>
  );
}
