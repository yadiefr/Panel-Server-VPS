"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface BalanceInfo {
  balance: number;
  available: number;
  held: number;
}

interface CheckResult {
  name: string;
  available: boolean;
  registry?: string;
  description?: string;
  is_premium?: boolean;
  pricing?: {
    retail: number;
    effective: number;
    tax: number;
    grand_total: number;
    tax_pct: number;
    tax_label: string;
    source: string;
  };
}

interface RegisteredDomain {
  name: string;
  registry?: string;
  status_codes?: string[];
  expires_at?: string;
}

interface HostingOrderItem {
  id: string;
  orderType?: "new_account" | "addon_domain" | "renew_domain";
  status: "pending" | "completed" | "rejected" | "failed";
  domain: string;
  domainCostIdr: number;
  domainSellIdr: number;
  packageName: string;
  packagePriceIdr: number;
  totalPriceIdr: number;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  createdAt: string;
  note?: string;
  registrarOrderId?: string;
}

function formatRp(n: number | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export default function ResellerPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [configured, setConfigured] = useState(true);
  const [balance, setBalance] = useState<BalanceInfo | null>(null);
  const [domains, setDomains] = useState<RegisteredDomain[]>([]);
  const [orders, setOrders] = useState<HostingOrderItem[]>([]);
  const [loadingOv, setLoadingOv] = useState(false);

  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [orderMessage, setOrderMessage] = useState<{
    type: "ok" | "err";
    text: string;
    logs?: string[];
  } | null>(null);
  const [orderProgress, setOrderProgress] = useState<{
    title: string;
    percent: number;
    status: "running" | "ok" | "err";
    logs: string[];
  } | null>(null);

  const [query, setQuery] = useState("");
  const [checking, setChecking] = useState(false);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [error, setError] = useState("");

  async function loadOverview() {
    setLoadingOv(true);
    try {
      const [ovRes, ordRes] = await Promise.all([
        fetch("/api/registrar/overview"),
        fetch("/api/admin/orders"),
      ]);
      if (ovRes.ok) {
        const data = await ovRes.json();
        setConfigured(Boolean(data.configured));
        setBalance(data.balance || null);
        setDomains(data.domains || []);
      }
      if (ordRes.ok) {
        const data = await ordRes.json();
        setOrders(data.orders || []);
      }
    } finally {
      setLoadingOv(false);
    }
  }

  async function handleOrderAction(order: HostingOrderItem, action: "approve" | "reject") {
    const confirmMsg =
      action === "approve"
        ? `Approve & aktifkan order ${order.id}?\n\nDomain: ${order.domain}\nUser Panel: ${order.username}\nSaldo reseller akan terpotong ± ${formatRp(order.domainCostIdr)}.`
        : `Tolak order ${order.id} (${order.domain})?`;
    if (!window.confirm(confirmMsg)) return;

    setProcessingOrderId(order.id);
    setOrderMessage(null);

    let timer: ReturnType<typeof setInterval> | null = null;
    if (action === "approve") {
      const stages = [
        { pct: 25, log: `1. Menyiapkan Cloudflare Zone, Tunnel, DNS, & SSL untuk ${order.domain}...` },
        { pct: 50, log: `2. Membuat contact WHOIS di IDCloudHost...` },
        { pct: 75, log: `3. Mendaftarkan domain ${order.domain} dengan Nameserver Cloudflare...` },
        { pct: 90, log: `4. Membuat akun panel "${order.username}" & mengatur kuota disk...` },
      ];
      let stepIdx = 0;
      setOrderProgress({
        title: `Mengaktifkan order ${order.id} (${order.domain})...`,
        percent: stages[0].pct,
        status: "running",
        logs: [`⟳ ${stages[0].log}`],
      });
      timer = setInterval(() => {
        stepIdx += 1;
        if (stepIdx < stages.length) {
          const next = stages[stepIdx];
          setOrderProgress((prev) =>
            prev
              ? {
                  ...prev,
                  percent: next.pct,
                  logs: [...prev.logs, `⟳ ${next.log}`],
                }
              : prev
          );
        }
      }, 2200);
    } else {
      setOrderProgress({
        title: `Menolak order ${order.id} (${order.domain})...`,
        percent: 50,
        status: "running",
        logs: [`⟳ Menandai order ${order.id} sebagai ditolak...`],
      });
    }

    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const data = await res.json();
      if (timer) clearInterval(timer);

      const serverLogs: string[] = Array.isArray(data.logs) ? data.logs : [];
      if (!res.ok) {
        setOrderMessage({
          type: "err",
          text: data.error || "Gagal memproses order.",
          logs: serverLogs.length > 0 ? serverLogs : undefined,
        });
        setOrderProgress({
          title: `Gagal memproses order ${order.id}`,
          percent: 100,
          status: "err",
          logs: [
            ...serverLogs.map((l) => `• ${l}`),
            `✗ ${data.error || "Gagal memproses order."}`,
          ],
        });
      } else {
        const okText =
          action === "approve"
            ? `Order ${order.id} berhasil diaktifkan! (${order.domain})`
            : `Order ${order.id} telah ditolak.`;
        setOrderMessage({
          type: "ok",
          text: okText,
          logs: serverLogs.length > 0 ? serverLogs : undefined,
        });
        setOrderProgress({
          title: okText,
          percent: 100,
          status: "ok",
          logs: [
            ...serverLogs.map((l) => `✓ ${l}`),
            ...(serverLogs.length === 0 ? [`✓ ${okText}`] : []),
          ],
        });
      }
      await loadOverview();
    } catch {
      if (timer) clearInterval(timer);
      setOrderMessage({ type: "err", text: "Gangguan jaringan saat memproses order." });
      setOrderProgress({
        title: `Gagal memproses order ${order.id}`,
        percent: 100,
        status: "err",
        logs: ["✗ Gangguan jaringan saat memproses order."],
      });
    } finally {
      if (timer) clearInterval(timer);
      setProcessingOrderId(null);
    }
  }

  async function handleDeleteRejected(order: HostingOrderItem) {
    if (!window.confirm(`Hapus permanen order ${order.id} (${order.domain}) yang sudah ditolak?`)) {
      return;
    }
    setProcessingOrderId(order.id);
    setOrderProgress(null);
    setOrderMessage(null);
    try {
      const res = await fetch(`/api/admin/orders?orderId=${encodeURIComponent(order.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setOrderMessage({ type: "err", text: data.error || "Gagal menghapus order." });
        return;
      }
      setOrderMessage({ type: "ok", text: `Order ${order.id} berhasil dihapus.` });
      await loadOverview();
    } catch {
      setOrderMessage({ type: "err", text: "Gangguan jaringan saat menghapus order." });
    } finally {
      setProcessingOrderId(null);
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
        if (me.user?.role !== "admin") {
          router.replace("/");
          return;
        }
        setUser(me.user);
        setDemoMode(me.demoMode);
        setCached("me", { user: me.user, demoMode: me.demoMode });
        await loadOverview();
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setError("");
    setChecking(true);
    setResults([]);
    try {
      const res = await fetch("/api/registrar/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengecek domain.");
        return;
      }
      setResults(data.results || []);
    } finally {
      setChecking(false);
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-600" />
            Domain Reseller (IDCloudHost / registrar.id)
          </h1>
          <p className="text-sm text-slate-500">
            Cek ketersediaan, harga modal + PPN, saldo deposit, dan daftar domain terdaftar di akun reseller.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loadingOv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingOv ? "animate-spin" : ""}`} />
          Refresh Saldo
        </button>
      </div>

      {!configured && (
        <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <strong>API Key belum dikonfigurasi:</strong> Generate API key (format <code>rsl_live_...</code>) di portal reseller → <strong>Settings → API Keys</strong> dengan scope <code>domain:read</code>, <code>domain:write</code>, <code>contact:read</code>, <code>contact:write</code>, <code>balance:read</code>. Lalu isi <code>REGISTRAR_API_KEY=</code> di <code>.env.local</code> dan restart <code>hostpanel</code>.
        </div>
      )}

      {/* Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            Saldo Tersedia
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-blue-600 mt-2">
            {balance ? formatRp(balance.available) : "—"}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Order Menunggu (Pending)
          </div>
          <div className="text-2xl font-extrabold text-amber-600 mt-2">
            {orders.filter((o) => o.status === "pending").length}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Domain Terdaftar
          </div>
          <div className="text-2xl font-extrabold text-slate-800 mt-2">
            {domains.length}
          </div>
        </div>
      </div>

      {/* Incoming Orders (Opsi A) */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-6 shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-blue-600" />
            Order Masuk Domain &amp; Hosting ({orders.length})
          </h2>
          <a
            href="https://cloudcomputingif23.my.id/order"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
          >
            Buka Form Order Publik (/order)
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {orderProgress && (
          <div className="mx-5 mt-4 rounded-xl bg-slate-900 border border-slate-700 p-4 text-xs text-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="font-semibold text-white">{orderProgress.title}</span>
              <span
                className={`font-mono font-bold ${
                  orderProgress.status === "err"
                    ? "text-red-400"
                    : orderProgress.status === "ok"
                    ? "text-emerald-400"
                    : "text-blue-400"
                }`}
              >
                {orderProgress.percent}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-700 overflow-hidden mb-3">
              <div
                className={`h-full transition-all duration-500 ${
                  orderProgress.status === "err"
                    ? "bg-red-500"
                    : orderProgress.status === "ok"
                    ? "bg-emerald-500"
                    : "bg-blue-500 animate-pulse"
                }`}
                style={{ width: `${orderProgress.percent}%` }}
              />
            </div>
            <div className="space-y-1 font-mono text-[11px] leading-relaxed">
              {orderProgress.logs.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.startsWith("✗")
                      ? "text-red-300"
                      : line.startsWith("✓")
                      ? "text-emerald-300"
                      : "text-blue-300"
                  }
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}

        {orderMessage && !orderProgress && (
          <div
            className={`mx-5 mt-4 p-3.5 rounded-xl border text-xs ${
              orderMessage.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <div className="font-bold">{orderMessage.text}</div>
          </div>
        )}

        <div className="overflow-x-auto mt-2">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-y border-slate-200">
              <tr>
                <th className="px-5 py-3">Order / Domain</th>
                <th className="px-5 py-3">Paket &amp; User</th>
                <th className="px-5 py-3">Pemilik</th>
                <th className="px-5 py-3">Tagihan / Modal</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada pesanan masuk dari halaman <code>/order</code>.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const busy = processingOrderId === o.id;
                  const badgeClass =
                    o.status === "completed"
                      ? "bg-emerald-50 text-emerald-700"
                      : o.status === "pending"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-red-50 text-red-700";
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-5 py-3">
                        <div className="font-bold text-slate-800 flex flex-wrap items-center gap-1.5">
                          {o.domain}
                          {o.orderType === "addon_domain" && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-blue-100 text-blue-700">
                              Addon
                            </span>
                          )}
                          {o.orderType === "renew_domain" && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-700">
                              Renew
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{o.id}</div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(o.createdAt).toLocaleString("id-ID")}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-semibold text-slate-700">
                          {o.packageName.replace("Litespeed Hosting - ", "")}
                        </div>
                        <div className="text-xs font-mono text-blue-600">{o.username}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        <div className="font-semibold text-slate-800">{o.fullName}</div>
                        <div>{o.phone}</div>
                        <div className="text-slate-500">{o.email}</div>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-bold text-slate-800">{formatRp(o.totalPriceIdr)}</div>
                        <div className="text-slate-500">Modal dom: {formatRp(o.domainCostIdr)}</div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badgeClass}`}>
                          {o.status}
                        </span>
                        {o.note && (
                          <div className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
                            {o.note}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {o.status === "pending" || o.status === "failed" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleOrderAction(o, "approve")}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                            >
                              {busy ? "Memproses..." : "Approve & Aktifkan"}
                            </button>
                            {o.status === "pending" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleOrderAction(o, "reject")}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                              >
                                Tolak
                              </button>
                            )}
                          </div>
                        ) : o.status === "rejected" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteRejected(o)}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            {busy ? "Menghapus..." : "Hapus"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Selesai</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Availability Check */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 mb-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-800 mb-3">
          Cek Ketersediaan &amp; Harga Domain
        </h2>
        <form onSubmit={handleCheck} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik nama (mis. tokokamu atau tokokamu.my.id)"
              className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-300"
            />
          </div>
          <button
            type="submit"
            disabled={checking || !configured}
            className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {checking ? "Mengecek..." : "Cek Domain"}
          </button>
        </form>

        {error && (
          <div className="mt-3 px-3.5 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {results.length > 0 && (
          <div className="mt-4 divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {results.map((r) => (
              <div
                key={r.name}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white hover:bg-slate-50"
              >
                <div className="flex items-center gap-2.5">
                  {r.available ? (
                    <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-4.5 h-4.5 text-red-500 shrink-0" />
                  )}
                  <div>
                    <div className="font-bold text-sm text-slate-800 flex items-center gap-2">
                      {r.name}
                      {r.is_premium && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 text-amber-800">
                          Premium
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {r.available ? "Tersedia untuk didaftarkan" : r.description || "Sudah terdaftar"}
                    </div>
                  </div>
                </div>
                {r.available && r.pricing && (
                  <div className="text-right">
                    <div className="text-sm font-extrabold text-blue-600">
                      {formatRp(r.pricing.grand_total)}
                      <span className="text-[11px] font-normal text-slate-500"> /thn</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Modal {formatRp(r.pricing.effective)} + {r.pricing.tax_label} {r.pricing.tax_pct}%
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registered Domains List */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">
            Domain Terdaftar di Akun Reseller ({domains.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">Registry</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Kedaluwarsa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {domains.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                    Belum ada domain di akun reseller Anda.
                  </td>
                </tr>
              ) : (
                domains.map((d) => (
                  <tr key={d.name} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-800">{d.name}</td>
                    <td className="px-5 py-3 text-slate-600">{d.registry || "—"}</td>
                    <td className="px-5 py-3">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                        {(d.status_codes || ["ok"]).join(", ")}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {d.expires_at ? (() => {
                        const days = Math.ceil(
                          (new Date(d.expires_at).getTime() - Date.now()) / 86_400_000
                        );
                        const cls =
                          days <= 0
                            ? "bg-red-100 text-red-700"
                            : days <= 30
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-50 text-emerald-700";
                        return (
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{new Date(d.expires_at).toLocaleDateString("id-ID")}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cls}`}>
                              {days <= 0 ? "Expired" : `${days} hr lagi`}
                            </span>
                          </div>
                        );
                      })() : "—"}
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
