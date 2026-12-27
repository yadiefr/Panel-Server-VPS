"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Globe, MessageCircle, Plus, RefreshCw, Search, ShieldCheck, Trash2, XCircle } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { PendingOrderInfo, SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function DomainsPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[]; supportedPhp: string[] }>("domains");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [pendingOrder, setPendingOrder] = useState<PendingOrderInfo | null>(null);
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
  const [cfInfo, setCfInfo] = useState<{
    domain: string;
    nameServers: string[];
    status?: string;
    warning?: string;
  } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [submitting, setSubmitting] = useState(false);

  // Domain Billing / Expiry & Renew
  const [billingMap, setBillingMap] = useState<
    Record<
      string,
      {
        managedByReseller: boolean;
        expiresAt: string | null;
        daysLeft: number | null;
        renewSellPriceIdr: number | null;
      }
    >
  >({});
  const [renewingDomain, setRenewingDomain] = useState<string | null>(null);
  const [renewResult, setRenewResult] = useState<{
    id: string;
    domain: string;
    years: number;
    totalPriceIdr: number;
    username: string;
    paymentUrl?: string | null;
  } | null>(null);

  async function loadBilling() {
    try {
      const res = await fetch("/api/domains/billing");
      if (!res.ok) return;
      const data = await res.json();
      const map: Record<
        string,
        {
          managedByReseller: boolean;
          expiresAt: string | null;
          daysLeft: number | null;
          renewSellPriceIdr: number | null;
        }
      > = {};
      for (const item of data.items || []) {
        map[item.domain.toLowerCase()] = {
          managedByReseller: Boolean(item.managedByReseller),
          expiresAt: item.expiresAt || null,
          daysLeft: typeof item.daysLeft === "number" ? item.daysLeft : null,
          renewSellPriceIdr:
            typeof item.renewSellPriceIdr === "number" ? item.renewSellPriceIdr : null,
        };
      }
      setBillingMap(map);
    } catch {
      // ignore billing fetch error silently
    }
  }

  async function handleRenew(domain: string, years = 1) {
    const info = billingMap[domain.toLowerCase()];
    const est =
      info?.renewSellPriceIdr !== null && info?.renewSellPriceIdr !== undefined
        ? `\nPerkiraan biaya: Rp ${(info.renewSellPriceIdr * years).toLocaleString("id-ID")}`
        : "";
    if (
      !window.confirm(
        `Buat pesanan perpanjangan domain "${domain}" selama ${years} tahun?${est}`
      )
    ) {
      return;
    }
    setRenewingDomain(domain);
    setRenewResult(null);
    setMessage(null);
    try {
      const res = await fetch("/api/domains/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, years }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "err",
          text: data.error || "Gagal membuat pesanan perpanjangan.",
        });
        return;
      }
      setRenewResult(data.order);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setRenewingDomain(null);
    }
  }

  // Addon Domain Order (for clients — multi-domain inside existing account)
  const [showAddonForm, setShowAddonForm] = useState(false);
  const [addonQuery, setAddonQuery] = useState("");
  const [addonChecking, setAddonChecking] = useState(false);
  const [addonResults, setAddonResults] = useState<
    Array<{ name: string; available: boolean; isPremium?: boolean; sellPriceIdr: number | null }>
  >([]);
  const [addonSelected, setAddonSelected] = useState<{
    name: string;
    sellPriceIdr: number;
  } | null>(null);
  const [addonFullName, setAddonFullName] = useState("");
  const [addonPhone, setAddonPhone] = useState("");
  const [addonAddress, setAddonAddress] = useState("");
  const [addonCity, setAddonCity] = useState("");
  const [addonState, setAddonState] = useState("");
  const [addonPostal, setAddonPostal] = useState("");
  const [addonSubmitting, setAddonSubmitting] = useState(false);
  const [addonError, setAddonError] = useState("");
  const [savedProfile, setSavedProfile] = useState<{
    fullName: string;
    phone: string;
    city: string;
    state: string;
  } | null>(null);
  const [addonSuccess, setAddonSuccess] = useState<{
    id: string;
    domain: string;
    totalPriceIdr: number;
    username: string;
    paymentUrl?: string | null;
  } | null>(null);

  async function handleAddonCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!addonQuery.trim()) return;
    setAddonError("");
    setAddonChecking(true);
    setAddonResults([]);
    setAddonSelected(null);
    try {
      const res = await fetch("/api/public/check-domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: addonQuery.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddonError(data.error || "Gagal mengecek domain.");
        return;
      }
      const list = data.results || [];
      setAddonResults(list);
      const firstAvail = list.find(
        (r: { available: boolean; sellPriceIdr: number | null }) =>
          r.available && r.sellPriceIdr !== null
      );
      if (firstAvail) {
        setAddonSelected({ name: firstAvail.name, sellPriceIdr: firstAvail.sellPriceIdr });
      }
    } finally {
      setAddonChecking(false);
    }
  }

  async function handleAddonSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!addonSelected) {
      setAddonError("Pilih domain yang tersedia terlebih dahulu.");
      return;
    }
    setAddonError("");
    setAddonSubmitting(true);
    try {
      const res = await fetch("/api/domains/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          savedProfile
            ? { domain: addonSelected.name }
            : {
                domain: addonSelected.name,
                fullName: addonFullName.trim(),
                phone: addonPhone.trim(),
                address: addonAddress.trim(),
                city: addonCity.trim(),
                state: addonState.trim(),
                postalCode: addonPostal.trim(),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddonError(data.error || "Gagal mengirim pesanan domain.");
        return;
      }
      setAddonSuccess(data.order);
      setAddonSelected(null);
      setAddonResults([]);
      setAddonQuery("");
    } finally {
      setAddonSubmitting(false);
    }
  }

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
      setPendingOrder(domData.pendingOrder || null);
      setSupportedPhp(p);
      setCached("domains", { domains: d, supportedPhp: p });
      if (d[0]) {
        setParentDomain((prev) =>
          prev && d.some((item: WebDomain) => item.domain === prev) ? prev : d[0].domain
        );
      }
    }
    setLoading(false);
    void loadBilling();
    if (me.user?.role !== "admin") {
      fetch("/api/domains/order")
        .then(async (r) => {
          if (r.ok) {
            const p = await r.json();
            if (p.hasSavedProfile && p.profile) setSavedProfile(p.profile);
          }
        })
        .catch(() => {});
    }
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
      if (data.cloudflare?.configured) {
        if (data.cloudflare.ok) {
          setCfInfo({
            domain: data.domain,
            nameServers: data.cloudflare.nameServers || [],
            status: data.cloudflare.zoneStatus,
          });
        } else {
          setCfInfo({
            domain: data.domain,
            nameServers: [],
            warning: data.cloudflare.warning,
          });
        }
      } else {
        setCfInfo(null);
      }
      setMessage({
        type: "ok",
        text: `Domain ${data.domain} berhasil ditambahkan${data.cloudflare?.ok ? " & otomatis masuk ke Cloudflare Tunnel + DNS!" : "."}`,
      });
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
          <Globe className="w-5 h-5 text-blue-600" />
          Domains &amp; MultiPHP Manager
        </h1>
        <p className="text-sm text-slate-500">
          Kelola domain/subdomain website PHP dan pilih versi PHP-FPM per domain.
        </p>
      </div>

      {pendingOrder && (
        <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <div className="font-bold flex flex-wrap items-center gap-2">
            Domain {pendingOrder.domain} —{" "}
            <span className="px-2 py-0.5 rounded-full text-xs bg-amber-200/80 text-amber-900">
              {pendingOrder.status === "pending"
                ? "Belum Aktif (Menunggu Approve Admin)"
                : pendingOrder.status === "failed"
                  ? "Belum Aktif (Kendala Aktivasi)"
                  : "Ditolak Admin"}
            </span>
          </div>
          <p className="text-xs text-amber-800 mt-1">
            Kode Order: <code className="font-bold">{pendingOrder.id}</code> • Paket:{" "}
            <strong>{pendingOrder.packageName}</strong>. Setelah admin menyetujui pembayaran Anda, domain ini otomatis aktif dan bisa dikelola di halaman ini.
          </p>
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

      {cfInfo && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          {cfInfo.warning ? (
            <div>
              <strong>Peringatan Cloudflare ({cfInfo.domain}):</strong> {cfInfo.warning}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="font-semibold">
                Domain <code>{cfInfo.domain}</code> otomatis masuk ke Cloudflare Tunnel &amp; DNS!
                {cfInfo.status && (
                  <span className="ml-2 text-xs font-normal uppercase bg-blue-100 px-2 py-0.5 rounded-full">
                    {cfInfo.status}
                  </span>
                )}
              </div>
              {cfInfo.nameServers.length > 0 && (
                <div className="text-xs text-blue-800">
                  Arahkan Nameserver di registrar domain Anda ke:
                  <div className="mt-1 flex flex-wrap gap-2">
                    {cfInfo.nameServers.map((ns) => (
                      <code
                        key={ns}
                        className="bg-white border border-blue-200 px-2.5 py-1 rounded font-semibold text-blue-900 select-all"
                      >
                        {ns}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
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
              className="md:col-span-3 h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submittingSub ? "Membuat..." : "Buat Subdomain"}
            </button>
          </form>
        </section>
      )}

      {user.role === "admin" ? (
        <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-700 mb-3">Tambah Domain Utama</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              required
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="contoh: tokoklien.com"
              className="md:col-span-7 px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
            />
            <select
              value={newPhp}
              onChange={(e) => setNewPhp(e.target.value)}
              className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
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
              className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? "Menyimpan..." : "Tambah Domain"}
            </button>
          </form>
        </section>
      ) : (
        <section className="bg-white rounded-xl border border-blue-200 p-5 mb-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-800">
                Tambah Domain Baru di Akun Ini (Multi-Domain)
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Tidak perlu buat akun baru — cukup bayar biaya domain saja, dan setelah di-approve domain otomatis aktif di akun <strong>{user.username}</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddonForm((v) => !v);
                setAddonSuccess(null);
                setAddonError("");
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showAddonForm ? "Tutup Form" : "Pesan Addon Domain"}
            </button>
          </div>

          {addonSuccess && (
            <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="font-bold text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" />
                Order Addon Domain Berhasil Dibuat!
              </div>
              <p className="mt-1.5">
                Kode Order: <code className="font-bold">{addonSuccess.id}</code> • Domain:{" "}
                <strong>{addonSuccess.domain}</strong> • Total:{" "}
                <strong>Rp {addonSuccess.totalPriceIdr.toLocaleString("id-ID")}</strong>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {addonSuccess.paymentUrl && (
                  <a
                    href={addonSuccess.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Bayar Otomatis (QRIS / VA)
                  </a>
                )}
                <a
                  href={`https://wa.me/6289650011916?text=${encodeURIComponent(
                    `Halo Admin Cloud IF23, saya ingin konfirmasi pembayaran ADDON DOMAIN (multi-domain):\n\n` +
                      `Kode Order: ${addonSuccess.id}\n` +
                      `Domain Baru: ${addonSuccess.domain}\n` +
                      `Akun Panel: ${addonSuccess.username}\n` +
                      `Total Tagihan: Rp ${addonSuccess.totalPriceIdr.toLocaleString("id-ID")}\n\n` +
                      `Mohon info pembayaran & aktivasi. Terima kasih!`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <MessageCircle className="w-4 h-4" />
                  Konfirmasi via WhatsApp (089650011916)
                </a>
              </div>
            </div>
          )}

          {showAddonForm && !addonSuccess && (
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
              <form onSubmit={handleAddonCheck} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={addonQuery}
                    onChange={(e) => setAddonQuery(e.target.value)}
                    placeholder="Cari domain baru (mis. proyekbaru atau proyekbaru.my.id)"
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addonChecking}
                  className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {addonChecking ? "Mengecek..." : "Cek Domain"}
                </button>
              </form>

              {addonResults.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {addonResults.map((r) => {
                    const active = addonSelected?.name === r.name;
                    const ok = r.available && r.sellPriceIdr !== null;
                    return (
                      <div
                        key={r.name}
                        onClick={() =>
                          ok && setAddonSelected({ name: r.name, sellPriceIdr: r.sellPriceIdr! })
                        }
                        className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm ${
                          active
                            ? "bg-blue-50"
                            : ok
                              ? "bg-white hover:bg-slate-50 cursor-pointer"
                              : "bg-slate-50 opacity-70"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {ok ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-500" />
                          )}
                          <span className="font-bold text-slate-800">{r.name}</span>
                        </div>
                        {ok && (
                          <div className="flex items-center gap-3">
                            <span className="font-extrabold text-blue-600">
                              Rp {r.sellPriceIdr!.toLocaleString("id-ID")}/thn
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-semibold ${
                                active ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-600"
                              }`}
                            >
                              {active ? "Dipilih" : "Pilih"}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {addonSelected && (
                <form onSubmit={handleAddonSubmit} className="space-y-3 pt-2">
                  {savedProfile ? (
                    <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                      Data pemilik domain otomatis memakai profil Anda sebelumnya:{" "}
                      <strong>{savedProfile.fullName}</strong> ({savedProfile.city},{" "}
                      {savedProfile.state}).
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={addonFullName}
                        onChange={(e) => setAddonFullName(e.target.value)}
                        placeholder="Nama Lengkap Pemilik Domain *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <input
                        type="tel"
                        required
                        value={addonPhone}
                        onChange={(e) => setAddonPhone(e.target.value)}
                        placeholder="No. HP / WhatsApp *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <input
                        type="text"
                        required
                        value={addonCity}
                        onChange={(e) => setAddonCity(e.target.value)}
                        placeholder="Kota *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <input
                        type="text"
                        required
                        value={addonState}
                        onChange={(e) => setAddonState(e.target.value)}
                        placeholder="Provinsi (mis. Jawa Barat) *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <input
                        type="text"
                        required
                        value={addonAddress}
                        onChange={(e) => setAddonAddress(e.target.value)}
                        placeholder="Alamat Lengkap *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <input
                        type="text"
                        required
                        value={addonPostal}
                        onChange={(e) => setAddonPostal(e.target.value.replace(/[^0-9]/g, ""))}
                        placeholder="Kode Pos *"
                        className="h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="text-xs text-slate-600">
                      Domain dipilih: <strong>{addonSelected.name}</strong> — Total:{" "}
                      <strong className="text-blue-600">
                        Rp {addonSelected.sellPriceIdr.toLocaleString("id-ID")}
                      </strong>
                    </div>
                    <button
                      type="submit"
                      disabled={addonSubmitting}
                      className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      {addonSubmitting ? "Mengirim..." : "Kirim Order Addon Domain"}
                    </button>
                  </div>
                </form>
              )}

              {addonError && (
                <div className="px-3.5 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {addonError}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-700">Daftar Domain Aktif ({domains.length})</h2>
          <button
            type="button"
            onClick={() => void loadBilling()}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Masa Aktif
          </button>
        </div>

        {/* Expiry Warning Banner */}
        {Object.entries(billingMap).some(
          ([, b]) => b.managedByReseller && b.daysLeft !== null && b.daysLeft <= 30
        ) && (
          <div className="mx-5 mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4.5 h-4.5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Peringatan Masa Aktif Domain:</strong> Terdapat domain yang akan segera kedaluwarsa (≤ 30 hari) atau sudah expired. Klik tombol <strong>Perpanjang</strong> di tabel bawah agar website tetap online.
            </div>
          </div>
        )}

        {/* Renew Order Created Card */}
        {renewResult && (
          <div className="mx-5 mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <div className="font-bold text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" />
              Order Perpanjangan Domain Berhasil Dibuat!
            </div>
            <p className="mt-1.5">
              Kode Order: <code className="font-bold">{renewResult.id}</code> • Domain:{" "}
              <strong>{renewResult.domain}</strong> (+{renewResult.years} thn) • Total:{" "}
              <strong>Rp {renewResult.totalPriceIdr.toLocaleString("id-ID")}</strong>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {renewResult.paymentUrl && (
                <a
                  href={renewResult.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Bayar Otomatis (QRIS / VA)
                </a>
              )}
              <a
                href={`https://wa.me/6289650011916?text=${encodeURIComponent(
                  `Halo Admin Cloud IF23, saya ingin konfirmasi pembayaran PERPANJANG DOMAIN:\n\n` +
                    `Kode Order: ${renewResult.id}\n` +
                    `Domain: ${renewResult.domain} (+${renewResult.years} thn)\n` +
                    `Akun Panel: ${renewResult.username}\n` +
                    `Total Tagihan: Rp ${renewResult.totalPriceIdr.toLocaleString("id-ID")}\n\n` +
                    `Mohon info pembayaran & aktivasi. Terima kasih!`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                Konfirmasi via WhatsApp (089650011916)
              </a>
            </div>
          </div>
        )}

        <div className="overflow-x-auto mt-1">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">Masa Aktif</th>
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
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    Belum ada domain terdaftar. Tambahkan domain pertama Anda di atas.
                  </td>
                </tr>
              ) : (
                domains.map((d) => {
                  const bill = billingMap[d.domain.toLowerCase()];
                  const daysLeft = bill?.daysLeft ?? null;
                  const expBadgeClass =
                    daysLeft === null
                      ? "bg-slate-100 text-slate-600"
                      : daysLeft <= 0
                        ? "bg-red-100 text-red-700"
                        : daysLeft <= 30
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-50 text-emerald-700";

                  return (
                    <tr key={d.domain} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-800">{d.domain}</td>
                      <td className="px-5 py-3 text-xs whitespace-nowrap">
                        {bill?.managedByReseller && bill.expiresAt ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1 font-medium text-slate-700">
                              <CalendarClock className="w-3.5 h-3.5 text-blue-600" />
                              {new Date(bill.expiresAt).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${expBadgeClass}`}
                            >
                              {daysLeft !== null && daysLeft <= 0
                                ? "Expired"
                                : daysLeft !== null
                                  ? `${daysLeft} hari lagi`
                                  : "Aktif"}
                            </span>
                            {bill.renewSellPriceIdr !== null && (
                              <div className="text-[10px] text-slate-500">
                                Renew: Rp {bill.renewSellPriceIdr.toLocaleString("id-ID")}/thn
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Eksternal / Subdomain</span>
                        )}
                      </td>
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
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full whitespace-nowrap">
                          <ShieldCheck className="w-3.5 h-3.5" /> Cloudflare HTTPS
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{d.diskMb} MB</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {bill?.managedByReseller && (
                            <button
                              type="button"
                              disabled={renewingDomain === d.domain}
                              onClick={() => void handleRenew(d.domain, 1)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer disabled:opacity-60"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${renewingDomain === d.domain ? "animate-spin" : ""}`}
                              />
                              {renewingDomain === d.domain ? "..." : "Perpanjang"}
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(d.domain)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </PanelShell>
  );
}
