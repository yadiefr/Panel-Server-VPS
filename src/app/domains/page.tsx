"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Globe, Plus, ShieldCheck, Trash2 } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function DomainsPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[]; supportedPhp: string[] }>("domains");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [supportedPhp, setSupportedPhp] = useState<string[]>(
    cachedDomains?.supportedPhp ?? ["8.2", "8.3", "8.4"]
  );
  const [newDomain, setNewDomain] = useState("");
  const [newPhp, setNewPhp] = useState("8.3");
  const [subPrefix, setSubPrefix] = useState("");
  const [parentDomain, setParentDomain] = useState(cachedDomains?.domains?.[0]?.domain ?? "");
  const [subPhp, setSubPhp] = useState("8.3");
  const [submittingSub, setSubmittingSub] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    const [meRes, domRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/domains"),
    ]);
    if (meRes.status === 401 || domRes.status === 401) {
      router.replace("/login");
      return;
    }
    const me = await meRes.json();
    setUser(me.user);
    setDemoMode(me.demoMode);
    setCached("me", { user: me.user, demoMode: me.demoMode });

    if (domRes.ok) {
      const domData = await domRes.json();
      const d = domData.domains || [];
      const p = domData.supportedPhp || ["8.2", "8.3", "8.4"];
      setDomains(d);
      setSupportedPhp(p);
      setCached("domains", { domains: d, supportedPhp: p });
      if (d[0]) {
        setParentDomain((prev) =>
          prev && d.some((item: WebDomain) => item.domain === prev) ? prev : d[0].domain
        );
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAddSubdomain(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const cleanPrefix = subPrefix.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(cleanPrefix)) {
      setMessage({
        type: "err",
        text: "Nama subdomain hanya boleh huruf kecil, angka, dan tanda hubung (-).",
      });
      return;
    }
    if (!parentDomain) {
      setMessage({ type: "err", text: "Pilih domain induk terlebih dahulu." });
      return;
    }
    const fullDomain = `${cleanPrefix}.${parentDomain}`;
    setSubmittingSub(true);
    try {
      const res = await fetch("/api/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: fullDomain, phpVersion: subPhp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menambahkan subdomain." });
        return;
      }
      setSubPrefix("");
      const cfMsg = data.cloudflare?.ok
        ? " & otomatis aktif di Cloudflare Tunnel + DNS!"
        : data.cloudflare?.warning
          ? ` (catatan Cloudflare: ${data.cloudflare.warning})`
          : ".";
      setMessage({
        type: "ok",
        text: `Subdomain ${data.domain} (PHP ${subPhp}) berhasil dibuat${cfMsg}`,
      });
      await loadAll();
    } finally {
      setSubmittingSub(false);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: newDomain, phpVersion: newPhp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menambahkan domain." });
        return;
      }
      setNewDomain("");
      setMessage({ type: "ok", text: `Domain ${data.domain} berhasil ditambahkan.` });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePhpChange(domain: string, phpVersion: string) {
    setMessage(null);
    const res = await fetch("/api/domains", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain, phpVersion }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error || "Gagal mengubah versi PHP." });
      return;
    }
    setMessage({ type: "ok", text: `Versi PHP untuk ${domain} diubah ke PHP ${phpVersion}.` });
    await loadAll();
  }

  async function handleDelete(domain: string) {
    if (!confirm(`Hapus domain "${domain}"?`)) return;
    setMessage(null);
    const res = await fetch("/api/domains", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error || "Gagal menghapus domain." });
      return;
    }
    setMessage({ type: "ok", text: `Domain ${domain} telah dihapus.` });
    await loadAll();
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#ff6c2c]" />
          Domains &amp; MultiPHP Manager
        </h1>
        <p className="text-sm text-slate-500">
          Kelola domain/subdomain website PHP dan pilih versi PHP-FPM per domain.
        </p>
      </div>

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

      {domains.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-700 mb-3">
            Buat Subdomain Cepat
          </h2>
          <form onSubmit={handleAddSubdomain} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-7 flex">
              <input
                type="text"
                required
                value={subPrefix}
                onChange={(e) => setSubPrefix(e.target.value.toLowerCase())}
                placeholder="nama (mis. app, blog, api)"
                className="flex-1 h-10 px-3 text-sm rounded-l-lg border border-r-0 border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#ff6c2c]/30 focus:border-[#ff6c2c]"
              />
              <span className="inline-flex items-center px-2 bg-slate-100 border-y border-slate-300 text-slate-500 text-sm">
                .
              </span>
              <select
                value={parentDomain}
                onChange={(e) => setParentDomain(e.target.value)}
                className="h-10 px-3 text-sm rounded-r-lg border border-slate-300 bg-slate-50 text-slate-800 font-medium focus:outline-none"
              >
                {domains.map((d) => (
                  <option key={d.domain} value={d.domain}>
                    {d.domain}
                  </option>
                ))}
              </select>
            </div>
            <select
              value={subPhp}
              onChange={(e) => setSubPhp(e.target.value)}
              className="md:col-span-2 h-10 px-3 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#ff6c2c]/30"
            >
              {supportedPhp.map((v) => (
                <option key={v} value={v}>
                  PHP {v}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={submittingSub}
              className="md:col-span-3 h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submittingSub ? "Membuat..." : "Buat Subdomain"}
            </button>
          </form>
        </section>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-700 mb-3">Tambah Domain Utama</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="contoh: tokoklien.com"
            className="md:col-span-7 px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#ff6c2c]/30 focus:border-[#ff6c2c]"
          />
          <select
            value={newPhp}
            onChange={(e) => setNewPhp(e.target.value)}
            className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#ff6c2c]/30"
          >
            {supportedPhp.map((v) => (
              <option key={v} value={v}>
                PHP {v}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={submitting}
            className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {submitting ? "Menyimpan..." : "Tambah Domain"}
          </button>
        </form>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">Daftar Domain Aktif ({domains.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">Document Root</th>
                <th className="px-5 py-3">Versi PHP</th>
                <th className="px-5 py-3">SSL / Proxy</th>
                <th className="px-5 py-3">Disk</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {domains.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada domain terdaftar. Tambahkan domain pertama Anda di atas.
                  </td>
                </tr>
              ) : (
                domains.map((d) => (
                  <tr key={d.domain} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-800">{d.domain}</td>
                    <td className="px-5 py-3">
                      <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                        {d.documentRoot}
                      </code>
                    </td>
                    <td className="px-5 py-3">
                      <select
                        value={d.phpVersion}
                        onChange={(e) => handlePhpChange(d.domain, e.target.value)}
                        className="px-2 py-1 text-xs font-medium rounded border border-slate-300 bg-white"
                      >
                        {supportedPhp.map((v) => (
                          <option key={v} value={v}>
                            PHP {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        <ShieldCheck className="w-3.5 h-3.5" /> Cloudflare HTTPS
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{d.diskMb} MB</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => handleDelete(d.domain)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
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
