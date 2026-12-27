"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import { SpaContext } from "@/components/SpaContext";
import { clearClientCache, getCached, setCached } from "@/lib/client-cache";
import type { SessionUser } from "@/lib/types";
import ToolsView from "@/components/ToolsView";
import DomainsPage from "@/app/domains/page";
import DnsZonePage from "@/app/dns/page";
import DatabasesPage from "@/app/databases/page";
import FilesPage from "@/app/files/page";
import GitPage from "@/app/git/page";
import TerminalPage from "@/app/terminal/page";
import CronPage from "@/app/cron/page";
import LogsPage from "@/app/logs/page";
import BackupsPage from "@/app/backups/page";
import SecurityPage from "@/app/security/page";
import MonitorPage from "@/app/monitor/page";
import ResellerPage from "@/app/reseller/page";
import SettingsPage from "@/app/settings/page";
import AdminPage from "@/app/admin/page";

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

  const panelName = process.env.NEXT_PUBLIC_PANEL_NAME || "Cloud IF23";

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
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-slate-600 text-sm">
        Memuat panel hosting...
      </div>
    );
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

  let activeView: React.ReactNode;
  switch (activePath) {
    case "/domains":
      activeView = <DomainsPage />;
      break;
    case "/dns":
      activeView = <DnsZonePage />;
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
    case "/security":
      activeView = <SecurityPage />;
      break;
    case "/monitor":
      activeView = user.role === "admin" ? <MonitorPage /> : <ToolsView />;
      break;
    case "/reseller":
      activeView = user.role === "admin" ? <ResellerPage /> : <ToolsView />;
      break;
    case "/settings":
      activeView = <SettingsPage />;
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
      <div className="min-h-screen flex bg-[#f4f7fb]">
        {mobileOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* White + Blue aaPanel-inspired Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-56 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="h-14 px-4 flex items-center justify-between border-b border-slate-100">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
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
            </button>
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
                  ? activePath === "/"
                  : activePath.startsWith(item.href);
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => navigate(item.href)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                      : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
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

        {/* Main Column */}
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
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (activePath !== "/") navigate("/");
                  }}
                  placeholder="Cari menu atau fitur hosting..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  demoMode
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-blue-50 text-blue-700 border-blue-200"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    demoMode ? "bg-amber-500" : "bg-blue-600"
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
            {activeView}
          </main>
        </div>
      </div>
    </SpaContext.Provider>
  );
}
