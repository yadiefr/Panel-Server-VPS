"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import { SpaContext } from "@/components/SpaContext";
import ThemeToggle from "@/components/ThemeToggle";
import { clearClientCache, getCached, setCached } from "@/lib/client-cache";
import type { SessionUser } from "@/lib/types";
import ToolsView from "@/components/ToolsView";
import WebsitePage from "@/app/website/page";
import DomainsPage from "@/app/domains/page";
import FtpPage from "@/app/ftp/page";
import DnsZonePage from "@/app/dns/page";
import NameserversPage from "@/app/nameservers/page";
import DatabasesPage from "@/app/databases/page";
import FilesPage from "@/app/files/page";
import GitPage from "@/app/git/page";
import TerminalPage from "@/app/terminal/page";
import CronPage from "@/app/cron/page";
import BackupsPage from "@/app/backups/page";
import ResellerPage from "@/app/reseller/page";
import SettingsPage from "@/app/settings/page";
import AdminPage from "@/app/admin/page";
import AccountsPage from "@/app/accounts/page";

const sidebarNav = [
  { href: "/", label: "Home", icon: Home },
  { href: "/website", label: "Website", icon: LayoutGrid },
  { href: "/databases", label: "Database", icon: Database },
  { href: "/files", label: "Files", icon: FolderOpen },
  { href: "/domains", label: "Domains", icon: Globe },
  { href: "/accounts", label: "Accounts", icon: Users },
  { href: "/terminal", label: "Terminal", icon: Terminal },
];

const toolsNav = [
  { href: "/dns", label: "DNS Zone", icon: Network },
  { href: "/nameservers", label: "Nameserver", icon: Server },
  { href: "/ftp", label: "FTP", icon: HardDrive },
  { href: "/git", label: "Git™", icon: GitBranch },
  { href: "/cron", label: "Cron", icon: Clock },
  { href: "/backups", label: "Backups", icon: Archive },
];

const adminNav = [
  { href: "/reseller", label: "Order", icon: ShoppingBag },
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
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-slate-600 text-sm">
        <div className="flex items-center gap-2.5">
          <div className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          Memuat {panelName}...
        </div>
      </div>
    );
  }

  let activeView: React.ReactNode;
  if (user.role === "domain_only") {
    switch (activePath) {
      case "/dns":
        activeView = <DnsZonePage />;
        break;
      case "/nameservers":
        activeView = <NameserversPage />;
        break;
      case "/settings":
        activeView = <SettingsPage />;
        break;
      default:
        activeView = <DomainsPage />;
        break;
    }
  } else {
  switch (activePath) {
    case "/website":
      activeView = <WebsitePage />;
      break;
    case "/domains":
      activeView = <DomainsPage />;
      break;
    case "/dns":
      activeView = <DnsZonePage />;
      break;
    case "/nameservers":
      activeView = <NameserversPage />;
      break;
    case "/ftp":
      activeView = <FtpPage />;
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
    case "/backups":
      activeView = <BackupsPage />;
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
    case "/accounts":
      activeView = <AccountsPage />;
      break;
    default:
      activeView = <ToolsView />;
      break;
  }
  }

  return (
    <SpaContext.Provider value={{ activePath, navigate, search, setSearch }}>
      <div className="min-h-screen flex bg-[#f4f7fb] text-slate-900">
        {mobileOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        <aside
          className={`fixed inset-y-0 left-0 z-40 w-[184px] bg-white border-r border-slate-200/90 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 shrink-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"
            }`}
        >
          <div className="h-14 px-3.5 flex items-center justify-between border-b border-slate-100">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
            >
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
            {user.role === "domain_only" ? (
              [
                { href: "/domains", label: "Domains", icon: Globe },
                { href: "/dns", label: "DNS Zone", icon: Network },
                { href: "/nameservers", label: "Nameserver", icon: Server },
              ].map((item) => {
                const Icon = item.icon;
                const active = activePath.startsWith(item.href);
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => navigate(item.href)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                        : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })
            ) : (
              <>
            {sidebarNav.map((item) => {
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
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all cursor-pointer ${active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Tools
            </div>
            {toolsNav.map((item) => {
              const Icon = item.icon;
              const active = activePath.startsWith(item.href);
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => navigate(item.href)}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer ${active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {user.role === "admin" && (
              <>
                <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Admin
                </div>
                {adminNav.map((item) => {
                  const Icon = item.icon;
                  const active = activePath.startsWith(item.href);
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => navigate(item.href)}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer ${active
                        ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                        : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                        }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </>
            )}
              </>
            )}
          </nav>

          <div className="p-2.5 border-t border-slate-100 space-y-1">
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${activePath.startsWith("/settings")
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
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
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (activePath !== "/" && activePath !== "/website") navigate("/website");
                  }}
                  placeholder="Search site, database, tool (Ctrl+K)"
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
            {activeView}
          </main>
        </div>
      </div>
    </SpaContext.Provider>
  );
}
