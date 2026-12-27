"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  Code2,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  MessageCircle,
  Server,
  Terminal,
  XCircle,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import type { PendingOrderInfo, SessionUser, UserStats } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface DashboardResponse {
  user: SessionUser;
  stats: UserStats;
  primaryDomain: string;
  domainStatus?: "active" | "pending" | "failed" | "rejected" | "none";
  cfStatus?: "active" | "pending" | "not_found" | "unknown";
  cfNameServers?: string[];
  domainReachable?: boolean;
  hostingExpiresAt?: string | null;
  hostingDaysLeft?: number | null;
  pendingOrder?: PendingOrderInfo | null;
  demoMode: boolean;
}

interface MonitorData {
  uptimeSeconds: number;
  cpus: number;
  loadAvg: number[];
  memory: { totalGb: number; usedGb: number; freeGb: number; percent: number };
  disk: { totalGb: number; usedGb: number; freeGb: number; percent: number };
  services: Array<{ name: string; active: boolean; status: string }>;
}

function RingGauge({
  label,
  sublabel,
  percent,
  color = "#2563eb",
}: {
  label: string;
  sublabel: string;
  percent: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 38;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-24 h-24">
        <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r={r} fill="none" stroke="#e2e8f0" strokeWidth="8" />
          <circle
            cx="48"
            cy="48"
            r={r}
            fill="none"
            stroke={clamped >= 85 ? "#ef4444" : clamped >= 65 ? "#f59e0b" : color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-lg font-extrabold text-slate-800">{clamped}%</span>
        </div>
      </div>
      <div className="mt-2 text-xs font-bold text-slate-800">{label}</div>
      <div className="text-[11px] text-slate-500">{sublabel}</div>
    </div>
  );
}

export default function ToolsView() {
  const spa = useSpa();
  const router = useRouter();
  const [data, setData] = useState<DashboardResponse | null>(() =>
    getCached<DashboardResponse>("dashboard")
  );
  const [mon, setMon] = useState<MonitorData | null>(() =>
    getCached<MonitorData>("monitor")
  );
  const [loading, setLoading] = useState(() => !getCached("dashboard"));

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const fetchMonitor = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      fetch("/api/admin/monitoring")
        .then(async (mRes) => {
          if (mRes.ok && active) {
            const mData = (await mRes.json()) as MonitorData;
            setMon(mData);
            setCached("monitor", mData);
          }
        })
        .catch(() => {});
    };

    fetch("/api/dashboard")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return null;
        }
        return (await res.json()) as DashboardResponse;
      })
      .then((json) => {
        if (json && active) {
          setData(json);
          setCached("dashboard", json);
          setCached("me", { user: json.user, demoMode: json.demoMode });
          if (json.user.role === "admin") {
            fetchMonitor();
            pollTimer = setInterval(fetchMonitor, 5000);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [router]);

  function go(href: string) {
    if (spa) spa.navigate(href);
    else router.push(href);
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-slate-600 text-sm">
        Memuat dashboard...
      </div>
    );
  }

  const isAdmin = data.user.role === "admin";
  const formatPackageLabel = (pkg: string) => {
    const map: Record<string, string> = {
      quota_3072mb: "Lite (3 GB)",
      quota_5120mb: "Starter (5 GB)",
      quota_15360mb: "Developer (15 GB)",
      quota_25600mb: "Professional (25 GB)",
      quota_51200mb: "Expert (50 GB)",
      default: "Unlimited",
    };
    if (map[pkg]) return map[pkg];
    const m = /^quota_(\d+)mb$/i.exec(pkg);
    if (m) {
      const mb = Number(m[1]);
      return mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${mb} MB`;
    }
    return pkg;
  };
  const isUnlimitedDisk = !isAdmin && data.stats.diskQuotaMb <= 0;
  const diskPct = isAdmin
    ? mon?.disk.percent ?? 0
    : data.stats.diskQuotaMb > 0
      ? Math.min(100, Math.round((data.stats.diskUsedMb / data.stats.diskQuotaMb) * 100))
      : 0;
  const domainPct =
    data.stats.webDomainsLimit > 0
      ? Math.min(100, Math.round((data.stats.webDomains / data.stats.webDomainsLimit) * 100))
      : Math.min(100, data.stats.webDomains * 10);
  const dbPct =
    data.stats.databasesLimit > 0
      ? Math.min(100, Math.round((data.stats.databases / data.stats.databasesLimit) * 100))
      : Math.min(100, data.stats.databases * 10);

  const softwareList = mon
    ? mon.services.slice(0, 6).map((s) => ({ name: s.name, active: s.active }))
    : [
      { name: "Nginx Web Server", active: true },
      { name: "MariaDB Database", active: true },
      { name: "PHP 8.2 / 8.3 / 8.4", active: true },
      { name: "SSH / SFTP", active: true },
      { name: "Fail2ban Security", active: true },
      { name: "Cloudflare Tunnel", active: true },
    ];

  const overviewCards = [
    { label: "Website", count: data.stats.webDomains, href: "/domains", icon: Globe },
    { label: "Databases", count: data.stats.databases, href: "/databases", icon: Database },
    { label: "Cron Jobs", count: data.stats.cronJobs, href: "/cron", icon: Clock },
    { label: "Backups", count: data.stats.backups, href: "/backups", icon: Archive },
  ];

  const quickTools = [
    { title: "Files", desc: "Upload & edit kode", href: "/files", icon: FolderOpen },
    { title: "Git™", desc: "Clone & pull repo", href: "/git", icon: GitBranch },
    { title: "Terminal", desc: "Akses bash SSH", href: "/terminal", icon: Terminal },
    { title: "Error Logs", desc: "laravel.log & error", href: "/logs", icon: FileText },
    { title: "MultiPHP", desc: "PHP 8.2 / 8.3 / 8.4", href: "/domains", icon: Code2 },
  ];

  return (
    <PanelShell user={data.user} demoMode={data.demoMode}>
      {/* Domain Status Banner (Client) */}
      {!isAdmin && data.domainStatus && data.domainStatus !== "none" && (
        <>
          {data.domainStatus === "pending" && data.pendingOrder && (
            <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-amber-900 flex flex-wrap items-center gap-2">
                    Domain Belum Aktif (Menunggu Approve Admin)
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-200/70 text-amber-900">
                      Pending
                    </span>
                  </div>
                  <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                    Domain <strong>{data.pendingOrder.domain}</strong> (Order{" "}
                    <code className="font-bold">{data.pendingOrder.id}</code>) belum aktif karena pesanan Anda belum disetujui admin. Setelah pembayaran dikonfirmasi, domain &amp; seluruh fitur hosting akan otomatis aktif.
                  </p>
                </div>
              </div>
              <a
                href={`https://wa.me/6289650011916?text=${encodeURIComponent(
                  `Halo Admin Cloud IF23, saya ingin konfirmasi pembayaran untuk mengaktifkan domain:\n\nKode Order: ${data.pendingOrder.id}\nDomain: ${data.pendingOrder.domain}\nUsername: ${data.user.username}\n\nTerima kasih!`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                Konfirmasi via WA
              </a>
            </div>
          )}

          {data.domainStatus === "failed" && data.pendingOrder && (
            <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-red-900">
                    Domain Belum Aktif (Kendala Aktivasi)
                  </div>
                  <p className="text-xs text-red-800 mt-1">
                    Domain <strong>{data.pendingOrder.domain}</strong> (Order{" "}
                    <code>{data.pendingOrder.id}</code>) mengalami kendala saat aktivasi. Silakan hubungi admin via WhatsApp untuk bantuan.
                  </p>
                </div>
              </div>
              <a
                href="https://wa.me/6289650011916"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                Hubungi Admin
              </a>
            </div>
          )}

          {data.domainStatus === "rejected" && data.pendingOrder && (
            <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-red-900">
                  Pesanan Domain Ditolak
                </div>
                <p className="text-xs text-red-800 mt-1">
                  Pesanan <strong>{data.pendingOrder.domain}</strong> (Order{" "}
                  <code>{data.pendingOrder.id}</code>) telah ditolak oleh admin.
                </p>
              </div>
            </div>
          )}

          {data.domainStatus === "active" && data.primaryDomain !== "-" && (
            data.cfStatus === "pending" ? (
              <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold flex flex-wrap items-center gap-2">
                      Domain {data.primaryDomain} — DNS Zone Cloudflare Masih Pending
                    </div>
                    <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                      Akun &amp; website Anda sudah dibuat di server, tetapi propagasi DNS Zone di Cloudflare masih berlangsung (status <strong>Pending</strong>). Website akan otomatis online via HTTPS setelah propagasi Nameserver selesai.
                    </p>
                    {data.cfNameServers && data.cfNameServers.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {data.cfNameServers.map((ns) => (
                          <code
                            key={ns}
                            className="bg-white border border-amber-200 px-2 py-0.5 rounded text-[11px] font-semibold text-amber-900"
                          >
                            {ns}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white shrink-0 self-start sm:self-center">
                  DNS Pending
                </span>
              </div>
            ) : data.domainReachable === false ? (
              <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">
                      Domain {data.primaryDomain} — Belum Bisa Diakses
                    </div>
                    <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                      {data.cfStatus === "active"
                        ? "DNS Zone Cloudflare sudah aktif, tetapi domain saat ini belum aktif. Koneksi server masih dalam proses). Cek dengan mengakses manual Domain anda secara berkala."
                        : "Domain belum dapat diakses saat ini. Mohon tunggu beberapa saat atau cek konfigurasi DNS/SSL."}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white shrink-0 self-start sm:self-center">
                  Belum Bisa Diakses
                </span>
              </div>
            ) : (
              <div className="mb-5 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-900">
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  <span>
                    Domain utama <strong>{data.primaryDomain}</strong> sudah aktif
                    {data.cfStatus === "active"
                      ? " & DNS Zone Cloudflare aktif."
                      : "."}
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white">
                  {data.cfStatus === "active" ? "Domain & DNS Aktif" : "Domain Aktif"}
                </span>
              </div>
            )
          )}
        </>
      )}

      {/* Hosting Expiry Warning Banner (<= 7 days or expired) */}
      {!isAdmin &&
        typeof data.hostingDaysLeft === "number" &&
        data.hostingDaysLeft <= 7 &&
        data.hostingExpiresAt && (
          <div
            className={`mb-5 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              data.hostingDaysLeft <= 0
                ? "bg-red-50 border-red-200"
                : "bg-amber-50 border-amber-200"
            }`}
          >
            <div className="flex items-start gap-3">
              {data.hostingDaysLeft <= 0 ? (
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div
                  className={`text-sm font-bold flex flex-wrap items-center gap-2 ${
                    data.hostingDaysLeft <= 0 ? "text-red-900" : "text-amber-900"
                  }`}
                >
                  {data.hostingDaysLeft <= 0
                    ? "Masa Aktif Hosting Telah Habis (Expired)"
                    : `Peringatan: Hosting Akan Habis dalam ${data.hostingDaysLeft} Hari`}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold text-white ${
                      data.hostingDaysLeft <= 0 ? "bg-red-600" : "bg-amber-500"
                    }`}
                  >
                    {data.hostingDaysLeft <= 0
                      ? "Expired"
                      : `${data.hostingDaysLeft} hr lagi`}
                  </span>
                </div>
                <p
                  className={`text-xs mt-1 leading-relaxed ${
                    data.hostingDaysLeft <= 0 ? "text-red-800" : "text-amber-800"
                  }`}
                >
                  Masa aktif paket <strong>{formatPackageLabel(data.stats.package)}</strong>{" "}
                  {data.hostingDaysLeft <= 0 ? "berakhir pada " : "akan berakhir pada "}
                  <strong>
                    {new Date(data.hostingExpiresAt).toLocaleDateString("id-ID", {
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    })}
                  </strong>
                  . Segera perpanjang agar website Anda tidak dinonaktifkan otomatis (data tetap aman).
                </p>
              </div>
            </div>
            <a
              href={`https://wa.me/6289650011916?text=${encodeURIComponent(
                `Halo Admin Cloud IF23, saya ingin memperpanjang masa aktif hosting:\n\n` +
                  `Username: ${data.stats.username}\n` +
                  `Paket: ${formatPackageLabel(data.stats.package)}\n` +
                  `Domain: ${data.primaryDomain}\n\n` +
                  `Mohon info pembayaran perpanjangan. Terima kasih!`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              Perpanjang via WA
            </a>
          </div>
        )}

      {/* Top Row: Sys Status + Disk (aaPanel Style) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 mb-5">
        <section className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-sm font-bold text-slate-800">Sys Status</h2>
            <span className="text-xs text-slate-500 flex items-center gap-2">
              {data.user.role === "admin" && mon ? (
                <>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                  <span>
                    {`Uptime: ${Math.floor(mon.uptimeSeconds / 86400)}h ${Math.floor(
                      (mon.uptimeSeconds % 86400) / 3600
                    )}j ${Math.floor((mon.uptimeSeconds % 3600) / 60)}m`}
                  </span>
                </>
              ) : (
                `Akun: ${data.stats.username} • Paket: ${formatPackageLabel(data.stats.package)}${
                    data.hostingExpiresAt
                      ? ` • Aktif s/d ${new Date(data.hostingExpiresAt).toLocaleDateString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}${
                          typeof data.hostingDaysLeft === "number"
                            ? data.hostingDaysLeft <= 0
                              ? " (Expired)"
                              : ` (${data.hostingDaysLeft} hr lagi)`
                            : ""
                        }`
                      : ""
                  }`
              )}
            </span>
          </div>

          {data.user.role === "admin" && mon ? (
            <div className="grid grid-cols-3 gap-4">
              <RingGauge
                label="Load Status"
                sublabel={`Load: ${mon.loadAvg[0]}`}
                percent={Math.min(100, Math.round((mon.loadAvg[0] / Math.max(1, mon.cpus)) * 100))}
                color="#2563eb"
              />
              <RingGauge
                label={`${mon.cpus} Core(s)`}
                sublabel="CPU usage"
                percent={Math.min(100, Math.round(mon.loadAvg[1] * 25))}
                color="#0ea5e9"
              />
              <RingGauge
                label={`${mon.memory.usedGb} / ${mon.memory.totalGb} GB`}
                sublabel="RAM usage"
                percent={mon.memory.percent}
                color="#2563eb"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {isUnlimitedDisk ? (
                <div className="flex flex-col items-center">
                  <div className="relative w-24 h-24">
                    <svg className="w-24 h-24" viewBox="0 0 96 96">
                      <circle cx="48" cy="48" r="38" fill="none" stroke="#dbeafe" strokeWidth="8" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-3xl font-extrabold text-blue-600">∞</span>
                    </div>
                  </div>
                  <div className="mt-2 text-xs font-bold text-slate-800">Disk Usage</div>
                  <div className="text-[11px] text-slate-500">{data.stats.diskUsedMb} MB / Unlimited</div>
                </div>
              ) : (
                <RingGauge
                  label="Disk Usage"
                  sublabel={`${data.stats.diskUsedMb} / ${data.stats.diskQuotaMb} MB`}
                  percent={diskPct}
                  color="#2563eb"
                />
              )}
              <RingGauge
                label="Databases"
                sublabel={`${data.stats.databases} MariaDB`}
                percent={dbPct}
                color="#10b981"
              />
            </div>
          )}
        </section>

        <section className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-blue-600" />
              Disk
            </h2>
            <span className="text-xs text-slate-500">
              {data.primaryDomain !== "-" ? data.primaryDomain : "/"}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 my-2">
            <div>
              <div className="text-3xl font-extrabold text-blue-600">
                {isUnlimitedDisk ? "Unlimited" : `${diskPct}%`}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {isAdmin && mon
                  ? `${mon.disk.usedGb} / ${mon.disk.totalGb} GB`
                  : `${data.stats.diskUsedMb} MB / ${data.stats.diskQuotaMb > 0
                    ? data.stats.diskQuotaMb >= 1024
                      ? `${(data.stats.diskQuotaMb / 1024).toFixed(0)} GB`
                      : `${data.stats.diskQuotaMb} MB`
                    : "Unlimited"
                  }`}
              </div>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Cloud className="w-7 h-7" />
            </div>
          </div>

          <div className="h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-500"
              style={{ width: `${isUnlimitedDisk ? 100 : diskPct}%` }}
            />
          </div>
        </section>
      </div>

      {/* Middle Row: Overview Counters */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-800 mb-4">Overview</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {overviewCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => go(card.href)}
              className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/70 hover:border-blue-200 transition-all text-left group cursor-pointer"
            >
              <div className="text-xs font-medium text-slate-500">{card.label}</div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-2xl font-extrabold text-slate-800 group-hover:text-blue-700">
                  {card.count}
                </span>
                <span className="w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 group-hover:text-blue-600 group-hover:border-blue-200">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Bottom Row: Software + Quick Tools */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 mb-4">Software &amp; Services</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {softwareList.map((sw) => (
              <div
                key={sw.name}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center gap-2"
              >
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Server className="w-4.5 h-4.5" />
                </div>
                <div className="text-xs font-semibold text-slate-800 leading-tight">
                  {sw.name}
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${sw.active ? "text-emerald-600" : "text-red-600"
                    }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${sw.active ? "bg-emerald-500" : "bg-red-500"
                      }`}
                  />
                  {sw.active ? "Running" : "Stopped"}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="xl:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 mb-4">Quick Tools</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {quickTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.title}
                  href={tool.href}
                  onClick={(e) => {
                    if (spa) {
                      e.preventDefault();
                      spa.navigate(tool.href);
                    }
                  }}
                  className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 transition-all group flex flex-col items-start gap-2"
                >
                  <div className="w-9 h-9 rounded-xl bg-blue-50 group-hover:bg-blue-600 text-blue-600 group-hover:text-white flex items-center justify-center transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-800 group-hover:text-blue-700">
                      {tool.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{tool.desc}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </PanelShell>
  );
}
