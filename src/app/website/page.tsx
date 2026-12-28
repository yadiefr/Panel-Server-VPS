"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  FolderOpen,
  Globe,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import type { SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

type ProjectTab = "php" | "node" | "proxy" | "all";

export default function WebsitePage() {
  const router = useRouter();
  const spa = useSpa();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[] }>("domains");

  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [tab, setTab] = useState<ProjectTab>("php");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(!cachedDomains);

  async function loadData() {
    setLoading(true);
    try {
      const [meRes, domRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/domains"),
      ]);
      if (meRes.status === 401) {
        router.replace("/login");
        return;
      }
      const me = await meRes.json();
      setUser(me.user);
      setDemoMode(me.demoMode);
      setCached("me", { user: me.user, demoMode: me.demoMode });

      if (domRes.ok) {
        const data = await domRes.json();
        setDomains(data.domains || []);
        setCached("domains", data);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeQuery = (query || spa?.search || "").trim().toLowerCase();

  const filtered = useMemo(() => {
    return domains.filter((d) =>
      activeQuery ? d.domain.toLowerCase().includes(activeQuery) : true
    );
  }, [domains, activeQuery]);

  function go(href: string) {
    if (spa) spa.navigate(href);
    else router.push(href);
  }

  const tabs: Array<{ id: ProjectTab; label: string }> = [
    { id: "php", label: "PHP Project" },
    { id: "node", label: "Node.js Project" },
    { id: "proxy", label: "Proxy Project" },
    { id: "all", label: "All Projects" },
  ];

  const content = (
    <div className="space-y-4">
      {/* Header & aaPanel-style project tabs */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 pt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
          <div className="flex items-center gap-1 overflow-x-auto">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "border-blue-600 text-blue-600 bg-blue-50/50"
                      : "border-transparent text-slate-600 hover:text-blue-600"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
              <Server className="w-3.5 h-3.5" />
              Nginx + PHP
            </span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => go("/domains")}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add site
            </button>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search site name..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        {/* Sites Table */}
        <div className="overflow-x-auto">
          {tab === "node" || tab === "proxy" ? (
            <div className="p-10 text-center">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                <Server className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">
                {tab === "node" ? "Node.js Project" : "Proxy Project"}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Kelola reverse proxy dan aplikasi Node.js melalui konfigurasi domain atau terminal server.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => go("/terminal")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Buka Terminal
                </button>
                <button
                  type="button"
                  onClick={() => setTab("all")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  Lihat All Projects
                </button>
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Site name</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">PHP</th>
                  <th className="py-3 px-4">SSL</th>
                  <th className="py-3 px-4">Document Root</th>
                  <th className="py-3 px-4 text-right">Operate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading && filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Memuat daftar website...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Belum ada website. Klik <strong className="text-blue-600">Add site</strong> untuk menambahkan website pertama.
                    </td>
                  </tr>
                ) : (
                  filtered.map((site) => (
                    <tr key={site.domain} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-blue-600 shrink-0" />
                          <a
                            href={`https://${site.domain}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-slate-800 hover:text-blue-600 flex items-center gap-1"
                          >
                            {site.domain}
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </a>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            site.suspended
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              site.suspended ? "bg-amber-500" : "bg-blue-600"
                            }`}
                          />
                          {site.suspended ? "Suspended" : "Running"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {site.phpVersion ? `PHP ${site.phpVersion}` : "Default"}
                      </td>
                      <td className="py-3 px-4">
                        {site.ssl ? (
                          <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Active
                          </span>
                        ) : (
                          <span
                            title="HTTPS/SSL ditangani oleh Cloudflare Edge / Tunnel"
                            className="inline-flex items-center gap-1 text-blue-600 font-medium"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Edge SSL
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {site.documentRoot || `/web/${site.domain}/public_html`}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => go("/files")}
                            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FolderOpen className="w-3 h-3" />
                            Files
                          </button>
                          <button
                            type="button"
                            onClick={() => go("/domains")}
                            className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            Conf
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>Total {filtered.length} website</span>
          <span>aaPanel-style Website Manager</span>
        </div>
      </div>
    </div>
  );

  if (!user) return null;
  return (
    <PanelShell user={user} demoMode={demoMode}>
      {content}
    </PanelShell>
  );
}
