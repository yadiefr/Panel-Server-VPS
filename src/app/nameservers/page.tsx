"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Globe,
  RefreshCw,
  Server,
  ShieldCheck,
  X,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import NameserverModal from "@/components/NameserverModal";
import type { SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface NsStatus {
  usingCloudflare: boolean;
  currentNameservers: string[];
  cloudflareNameservers: string[];
  registrarManaged: boolean;
}

export default function NameserversPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[] }>("domains");

  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [nsMap, setNsMap] = useState<Record<string, NsStatus>>({});
  const [loading, setLoading] = useState(!cachedDomains);
  const [activeDomain, setActiveDomain] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function loadNsStatuses(list: WebDomain[]) {
    const entries = await Promise.all(
      list.map(async (d) => {
        try {
          const res = await fetch(
            `/api/domains/nameservers?domain=${encodeURIComponent(d.domain)}`
          );
          if (!res.ok) return [d.domain, null] as const;
          const data = await res.json();
          return [
            d.domain,
            {
              usingCloudflare: Boolean(data.usingCloudflare),
              currentNameservers: data.currentNameservers || [],
              cloudflareNameservers: data.cloudflareNameservers || [],
              registrarManaged: Boolean(data.registrarManaged),
            } as NsStatus,
          ] as const;
        } catch {
          return [d.domain, null] as const;
        }
      })
    );
    const next: Record<string, NsStatus> = {};
    for (const [domain, status] of entries) {
      if (status) next[domain] = status;
    }
    setNsMap(next);
  }

  async function loadAll() {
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
        const list: WebDomain[] = data.domains || [];
        setDomains(list);
        setCached("domains", data);
        await loadNsStatuses(list);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">
        Memuat...
      </div>
    );
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Server className="w-5 h-5 text-blue-600" />
              Nameserver
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola nameserver setiap domain. Default otomatis menggunakan{" "}
              <strong className="text-blue-600">Cloudflare Nameserver</strong> agar DNS, Tunnel, dan Edge SSL tetap aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {message && (
          <div className="px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              {message}
            </span>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Daftar Nameserver Domain ({domains.length})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Mode NS</th>
                  <th className="py-3 px-4">Nameserver Aktif</th>
                  <th className="py-3 px-4 text-right">Operate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && domains.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Memuat daftar domain...
                    </td>
                  </tr>
                ) : domains.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Belum ada domain terdaftar di akun Anda.
                    </td>
                  </tr>
                ) : (
                  domains.map((d) => {
                    const st = nsMap[d.domain];
                    const isCf = st ? st.usingCloudflare : true;
                    const displayNs =
                      st?.currentNameservers?.length
                        ? st.currentNameservers
                        : st?.cloudflareNameservers || [];
                    return (
                      <tr
                        key={d.domain}
                        className="hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          <span className="inline-flex items-center gap-2">
                            <Globe className="w-4 h-4 text-blue-600 shrink-0" />
                            {d.domain}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {isCf ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                              <ShieldCheck className="w-3 h-3" />
                              Cloudflare (Default)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                              Custom NS
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                          {displayNs.length > 0 ? displayNs.join(", ") : "—"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveDomain(d.domain)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 text-[11px] font-semibold cursor-pointer transition-colors"
                          >
                            <Server className="w-3 h-3" />
                            Ganti Nameserver
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {activeDomain && (
        <NameserverModal
          domain={activeDomain}
          onClose={() => setActiveDomain(null)}
          onSaved={(msg) => {
            setMessage(msg);
            void loadNsStatuses(domains);
          }}
        />
      )}
    </PanelShell>
  );
}
