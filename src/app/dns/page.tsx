"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Lock,
  Network,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface DnsRecordItem {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  proxied?: boolean;
  priority?: number;
  protected?: boolean;
  systemLocked?: boolean;
}

const RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX"] as const;

export default function DnsZonePage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [domains, setDomains] = useState<string[]>([]);
  const [activeDomain, setActiveDomain] = useState("");
  const [zoneStatus, setZoneStatus] = useState<string | null>(null);
  const [nameServers, setNameServers] = useState<string[]>([]);
  const [records, setRecords] = useState<DnsRecordItem[]>([]);
  const [loadingDns, setLoadingDns] = useState(false);

  // Add record form
  const [type, setType] = useState<(typeof RECORD_TYPES)[number]>("TXT");
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [proxied, setProxied] = useState(false);
  const [priority, setPriority] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function loadDns(domain?: string) {
    setLoadingDns(true);
    try {
      const qs = domain ? `?domain=${encodeURIComponent(domain)}` : "";
      const res = await fetch(`/api/dns${qs}`);
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal memuat DNS Zone." });
        return;
      }
      setDomains(data.domains || []);
      setActiveDomain(data.activeDomain || "");
      setZoneStatus(data.zoneStatus || null);
      setNameServers(data.nameServers || []);
      setRecords(data.records || []);
    } finally {
      setLoadingDns(false);
    }
  }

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
        await loadDns();
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDomain) return;
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/dns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: activeDomain,
          type,
          name: name.trim(),
          content: content.trim(),
          proxied: type === "A" || type === "AAAA" || type === "CNAME" ? proxied : false,
          priority: type === "MX" ? priority : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menambah record DNS." });
        return;
      }
      setMessage({ type: "ok", text: `Record ${type} "${name.trim()}" berhasil ditambahkan.` });
      setName("");
      setContent("");
      await loadDns(activeDomain);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(record: DnsRecordItem) {
    if (!activeDomain) return;
    if (!window.confirm(`Hapus record ${record.type} "${record.name}"?`)) return;
    setMessage(null);
    setDeletingId(record.id);
    try {
      const res = await fetch(
        `/api/dns?domain=${encodeURIComponent(activeDomain)}&id=${encodeURIComponent(record.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menghapus record DNS." });
        return;
      }
      setMessage({ type: "ok", text: `Record ${record.type} "${record.name}" berhasil dihapus.` });
      await loadDns(activeDomain);
    } finally {
      setDeletingId(null);
    }
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">
        Memuat...
      </div>
    );
  }

  const canProxy = type === "A" || type === "AAAA" || type === "CNAME";

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Network className="w-5 h-5 text-blue-600" />
            DNS Zone Manager
          </h1>
          <p className="text-sm text-slate-500">
            Kelola record DNS (A, AAAA, CNAME, TXT, MX) untuk domain Anda.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {domains.length > 0 && (
            <select
              value={activeDomain}
              onChange={(e) => {
                const next = e.target.value;
                setActiveDomain(next);
                void loadDns(next);
              }}
              className="h-9 px-3 text-sm rounded-lg border border-slate-300 bg-white font-medium text-slate-800"
            >
              {domains.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void loadDns(activeDomain)}
            disabled={loadingDns || !activeDomain}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDns ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {zoneStatus && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">Status Zone:</span>
            <span
              className={`px-2 py-0.5 rounded-full font-bold uppercase ${zoneStatus === "active"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-800"
                }`}
            >
              {zoneStatus}
            </span>
          </div>
          {nameServers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">Nameserver:</span>
              {nameServers.map((ns) => (
                <code
                  key={ns}
                  className="bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-semibold text-slate-700"
                >
                  {ns}
                </code>
              ))}
            </div>
          )}
        </div>
      )}

      {message && (
        <div
          className={`mb-4 px-4 py-2.5 rounded-lg text-sm border ${message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
            }`}
        >
          {message.text}
        </div>
      )}

      {activeDomain && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-700 mb-3">
            Tambah Record DNS ({activeDomain})
          </h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as (typeof RECORD_TYPES)[number])}
              className="md:col-span-2 h-10 px-3 text-sm rounded-lg border border-slate-300 bg-white font-semibold"
            >
              {RECORD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="@ atau subdomain"
              className="md:col-span-3 h-10 px-3 text-sm rounded-lg border border-slate-300"
            />
            <input
              type="text"
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                type === "A"
                  ? "IPv4 (mis. 103.x.x.x)"
                  : type === "TXT"
                    ? "google-site-verification=..."
                    : type === "MX"
                      ? "mail.domain.com"
                      : "Target record"
              }
              className="md:col-span-4 h-10 px-3 text-sm rounded-lg border border-slate-300"
            />
            <div className="md:col-span-1 flex items-center justify-center">
              {type === "MX" ? (
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  title="Priority MX"
                  className="w-full h-10 px-2 text-xs text-center rounded-lg border border-slate-300"
                />
              ) : canProxy ? (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proxied}
                    onChange={(e) => setProxied(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Proxy
                </label>
              ) : (
                <span className="text-[11px] text-slate-400">DNS</span>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="md:col-span-2 h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? "..." : "Tambah"}
            </button>
          </form>
        </section>
      )}

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">
            Daftar Record DNS ({records.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Tipe</th>
                <th className="px-5 py-3">Nama / Host</th>
                <th className="px-5 py-3">Nilai / Target</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!activeDomain ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Anda belum memiliki domain aktif.
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    {loadingDns ? "Memuat record DNS..." : "Belum ada record DNS pada zone ini."}
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-xs font-bold">
                        {r.type}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-800">{r.name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 break-all max-w-[320px]">
                      {r.priority !== undefined && (
                        <span className="mr-1.5 text-slate-400">[{r.priority}]</span>
                      )}
                      {r.content}
                    </td>
                    <td className="px-5 py-3 text-xs whitespace-nowrap">
                      {r.proxied ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                          Proxied
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                          DNS only
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {r.systemLocked || (r.protected && user.role !== "admin") ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-500 bg-slate-100 rounded"
                          title={
                            r.systemLocked
                              ? "Record sistem utama dilindungi dan tidak dapat dihapus"
                              : "Record utama Cloudflare Tunnel dilindungi agar website tidak mati"
                          }
                        >
                          <Lock className="w-3 h-3" /> Sistem
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          onClick={() => void handleDelete(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {deletingId === r.id ? "..." : "Hapus"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </PanelShell>
  );
}
