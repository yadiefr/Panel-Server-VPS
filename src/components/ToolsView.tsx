"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Code2,
  Database,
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
import type { ComponentType } from "react";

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

interface NetInterfaceStats {
  name: string;
  rxBytes: number;
  txBytes: number;
}

interface MonitorData {
  timestamp?: number;
  uptimeSeconds: number;
  cpus: number;
  loadAvg: number[];
  memory: { totalGb: number; usedGb: number; freeGb: number; percent: number };
  disk: { totalGb: number; usedGb: number; freeGb: number; percent: number };
  services: Array<{ name: string; active: boolean; status: string }>;
  network?: { totalRxBytes: number; totalTxBytes: number; interfaces: NetInterfaceStats[] };
  diskIo?: { readBytes: number; writeBytes: number };
}

function RingGauge({
  percent,
  color = "#2563eb",
}: {
  percent: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 25;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative h-[74px] w-[74px] shrink-0">
      <svg className="h-[74px] w-[74px] -rotate-90" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r={r} fill="none" stroke="#e5e7eb" strokeWidth="5.5" />
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            stroke={clamped >= 85 ? "#ef4444" : clamped >= 65 ? "#f59e0b" : color}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[15px] font-bold text-slate-800">{clamped}%</span>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
  percent,
  icon: Icon,
  color = "#2563eb",
}: {
  label: string;
  value: string;
  detail: string;
  percent?: number;
  icon: ComponentType<{ className?: string }>;
  color?: string;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm">
      <div className="mb-2 truncate text-xs font-semibold text-slate-500">{label}</div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-lg font-bold text-slate-800 leading-tight">{value}</div>
          <div className="mt-1 truncate text-xs text-slate-500">{detail}</div>
        </div>
        {typeof percent === "number" ? (
          <RingGauge percent={percent} color={color} />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[#2563eb]">
            <Icon className="h-6 w-6" />
          </div>
        )}
      </div>
    </section>
  );
}

interface MonitorSample {
  time: string;
  timestamp: number;
  txBytes: number;
  rxBytes: number;
  upRate: number;
  downRate: number;
  diskReadBytes: number;
  diskWriteBytes: number;
  readRate: number;
  writeRate: number;
  load: number;
  memory: number;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function ResourceChart({
  samples,
  mon,
}: {
  samples: MonitorSample[];
  mon: MonitorData | null;
}) {
  const [tab, setTab] = useState<"traffic" | "disk">("traffic");
  const [selectedNet, setSelectedNet] = useState<string>("all");

  const interfaces = mon?.network?.interfaces ?? [];
  const activeIface =
    selectedNet !== "all"
      ? interfaces.find((i) => i.name === selectedNet)
      : undefined;

  const latest = samples.at(-1);
  const totalSent = activeIface
    ? activeIface.txBytes
    : mon?.network?.totalTxBytes ?? 0;
  const totalRecv = activeIface
    ? activeIface.rxBytes
    : mon?.network?.totalRxBytes ?? 0;

  const primarySeries = samples.map((s) =>
    tab === "traffic" ? s.upRate / 1024 : s.readRate / 1024
  );
  const secondarySeries = samples.map((s) =>
    tab === "traffic" ? s.downRate / 1024 : s.writeRate / 1024
  );

  const rawMax = Math.max(1, ...primarySeries, ...secondarySeries);
  const niceMax =
    rawMax <= 1
      ? 1
      : rawMax <= 5
        ? 5
        : rawMax <= 10
          ? 10
          : rawMax <= 50
            ? 50
            : Math.ceil(rawMax / 50) * 50;

  const chartLeft = 0;
  const chartRight = 800;
  const chartTop = 8;
  const chartBottom = 200;
  const chartW = chartRight - chartLeft;
  const chartH = chartBottom - chartTop;

  const toPoints = (vals: number[]) =>
    vals.map((v, idx) => {
      const x =
        vals.length < 2
          ? chartLeft + chartW / 2
          : chartLeft + (idx / (vals.length - 1)) * chartW;
      const clamped = Math.max(0, Math.min(niceMax, v));
      const y = chartBottom - (clamped / niceMax) * chartH;
      return { x, y };
    });

  const p1 = toPoints(primarySeries);
  const p2 = toPoints(secondarySeries);
  const line1 = buildSmoothPath(p1);
  const line2 = buildSmoothPath(p2);
  const area1 =
    p1.length > 0
      ? `${line1} L ${p1[p1.length - 1].x.toFixed(2)} ${chartBottom} L ${p1[0].x.toFixed(2)} ${chartBottom} Z`
      : "";
  const area2 =
    p2.length > 0
      ? `${line2} L ${p2[p2.length - 1].x.toFixed(2)} ${chartBottom} L ${p2[0].x.toFixed(2)} ${chartBottom} Z`
      : "";

  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const xLabelStep = Math.max(1, Math.ceil(samples.length / 8));

  const formatAxisVal = (val: number) => {
    if (niceMax === 1) return val === 0 ? "0" : val === 1 ? "1" : val.toFixed(1);
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  };

  return (
    <div>
      {/* aaPanel-style header: Traffic | Disk IO tabs + Net selector */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setTab("traffic")}
            className={`text-sm font-semibold transition-colors cursor-pointer ${
              tab === "traffic"
                ? "text-blue-600"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Traffic
          </button>
          <button
            type="button"
            onClick={() => setTab("disk")}
            className={`text-xs font-medium transition-colors cursor-pointer ${
              tab === "disk"
                ? "text-blue-600 font-semibold"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Disk IO
          </button>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-600" />
            Live
          </span>
        </div>

        <select
          value={selectedNet}
          onChange={(e) => setSelectedNet(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 focus:border-blue-500 focus:outline-none"
        >
          <option value="all">Net: All</option>
          {interfaces.map((iface) => (
            <option key={iface.name} value={iface.name}>
              Net: {iface.name}
            </option>
          ))}
        </select>
      </div>

      {/* aaPanel-style 4-column summary pill bar */}
      <div className="mb-3 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 px-4 py-2.5 sm:grid-cols-4">
        {tab === "traffic" ? (
          <>
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full bg-blue-100">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                </span>
                Upstream
              </div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(latest?.upRate ?? 0)}/s
              </div>
            </div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full bg-orange-100">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                </span>
                Downstream
              </div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(latest?.downRate ?? 0)}/s
              </div>
            </div>
            <div className="text-center">
              <div className="text-[11px] text-slate-500">Total sent</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(totalSent)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[11px] text-slate-500">Total received</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(totalRecv)}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full bg-blue-100">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                </span>
                Read
              </div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(latest?.readRate ?? 0)}/s
              </div>
            </div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full bg-orange-100">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                </span>
                Write
              </div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {formatBytes(latest?.writeRate ?? 0)}/s
              </div>
            </div>
            <div className="text-center">
              <div className="text-[11px] text-slate-500">CPU Load</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {mon ? `${mon.loadAvg[0]} (${mon.cpus} core)` : "—"}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[11px] text-slate-500">RAM Used</div>
              <div className="mt-0.5 text-xs font-semibold text-slate-800">
                {mon ? `${mon.memory.usedGb} / ${mon.memory.totalGb} GB` : "—"}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Smooth bezier area chart: crisp HTML axes + dots (never stretched/gepeng!) */}
      <div className="w-full">
        <div className="flex items-stretch gap-2">
          {/* Crisp HTML Y-axis labels */}
          <div className="flex w-10 shrink-0 flex-col justify-between py-0.5 text-right text-[11px] font-medium text-slate-500 tabular-nums">
            {[...ticks].reverse().map((t) => (
              <span key={t} className="leading-none">
                {formatAxisVal(niceMax * t)}
              </span>
            ))}
          </div>

          {/* Chart plot area */}
          <div className="relative h-56 flex-1 min-w-0 overflow-hidden">
            {/* Dashed horizontal gridlines */}
            {ticks.map((t) => (
              <div
                key={t}
                style={{ top: `${(1 - t) * 100}%` }}
                className={`pointer-events-none absolute inset-x-0 border-t ${
                  t === 0
                    ? "border-slate-300"
                    : "border-dashed border-slate-200"
                }`}
              />
            ))}

            {/* Single locked container: SVG curve + dots slide RIGHT→LEFT together (always 100% synced!) */}
            <div
              key={`${tab}-${selectedNet}-${latest?.timestamp ?? 0}`}
              className={`absolute inset-0 ${
                samples.length > 2 ? "traffic-slide-left" : "traffic-chart-reveal"
              }`}
            >
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox={`0 0 ${chartRight} ${chartBottom}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Grafik Traffic dan Disk IO server"
              >
                <defs>
                  <linearGradient id="aaBlueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity="0.30" />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="aaOrangeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#fb923c" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="aaWaveSheen" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                    <stop offset="50%" stopColor="#ffffff" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {area1 && (
                  <path d={area1} fill="url(#aaBlueFill)" />
                )}
                {area2 && (
                  <path d={area2} fill="url(#aaOrangeFill)" />
                )}

                <rect
                  x={chartLeft}
                  y={chartTop}
                  width={chartW * 0.4}
                  height={chartH}
                  fill="url(#aaWaveSheen)"
                  className="traffic-wave-shimmer"
                />

                {line1 && (
                  <path
                    d={line1}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                  />
                )}
                {line2 && (
                  <path
                    d={line2}
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                  />
                )}
              </svg>

              {/* Perfectly round HTML dot markers + live pulse (locked to curve) */}
              {p1.map((pt, i) => {
                const isLast = i === p1.length - 1;
                return (
                  <div
                    key={`d1-${i}`}
                    style={{
                      left: `${(pt.x / chartRight) * 100}%`,
                      top: `${(pt.y / chartBottom) * 100}%`,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    {isLast && (
                      <span className="absolute inset-0 h-3 w-3 -translate-x-[2px] -translate-y-[2px] rounded-full bg-blue-500 opacity-60 animate-ping" />
                    )}
                    <span className="block h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white" />
                  </div>
                );
              })}
              {p2.map((pt, i) => {
                const isLast = i === p2.length - 1;
                return (
                  <div
                    key={`d2-${i}`}
                    style={{
                      left: `${(pt.x / chartRight) * 100}%`,
                      top: `${(pt.y / chartBottom) * 100}%`,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    {isLast && (
                      <span className="absolute inset-0 h-3 w-3 -translate-x-[2px] -translate-y-[2px] rounded-full bg-orange-400 opacity-60 animate-ping" />
                    )}
                    <span className="block h-2 w-2 rounded-full bg-orange-400 ring-2 ring-white" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Crisp HTML X-axis timestamps */}
        <div className="mt-2 ml-12 flex items-center justify-between text-[11px] font-medium text-slate-500 tabular-nums">
          {samples.length === 0 ? (
            <span>Menunggu sampel...</span>
          ) : (
            samples.map((s, i) => {
              if (i % xLabelStep !== 0 && i !== samples.length - 1) return null;
              return (
                <span key={`tx-${i}`} className="whitespace-nowrap">
                  {s.time}
                </span>
              );
            })
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-slate-400">
          <span>Satuan grafik: KB/s</span>
          {samples.length < 2 && <span>Mengumpulkan sampel real-time...</span>}
        </div>
      </div>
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
  const [trend, setTrend] = useState<MonitorSample[]>([]);
  const [loading, setLoading] = useState(() => !getCached("dashboard"));

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let quickTimer: ReturnType<typeof setTimeout> | null = null;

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
            setTrend((samples) => {
              const now = mData.timestamp || Date.now();
              const txBytes = mData.network?.totalTxBytes ?? 0;
              const rxBytes = mData.network?.totalRxBytes ?? 0;
              const diskReadBytes = mData.diskIo?.readBytes ?? 0;
              const diskWriteBytes = mData.diskIo?.writeBytes ?? 0;
              const prev = samples.at(-1);
              const dtSec = prev ? Math.max(1, (now - prev.timestamp) / 1000) : 1;

              return [
                ...samples.slice(-11),
                {
                  time: new Date(now).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  }),
                  timestamp: now,
                  txBytes,
                  rxBytes,
                  upRate: prev ? Math.max(0, (txBytes - prev.txBytes) / dtSec) : 0,
                  downRate: prev ? Math.max(0, (rxBytes - prev.rxBytes) / dtSec) : 0,
                  diskReadBytes,
                  diskWriteBytes,
                  readRate: prev
                    ? Math.max(0, (diskReadBytes - prev.diskReadBytes) / dtSec)
                    : 0,
                  writeRate: prev
                    ? Math.max(0, (diskWriteBytes - prev.diskWriteBytes) / dtSec)
                    : 0,
                  load: Math.min(
                    100,
                    Math.round((mData.loadAvg[0] / Math.max(1, mData.cpus)) * 100)
                  ),
                  memory: mData.memory.percent,
                },
              ];
            });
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
            quickTimer = setTimeout(fetchMonitor, 1500);
            pollTimer = setInterval(fetchMonitor, 5000);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (quickTimer) clearTimeout(quickTimer);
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

  const serviceLabels: Record<string, string> = {
    nginx: "Nginx",
    mariadb: "MariaDB",
    "php8.2-fpm": "PHP 8.2 FPM",
    "php8.3-fpm": "PHP 8.3 FPM",
    "php8.4-fpm": "PHP 8.4 FPM",
    cloudflared: "Cloudflare Tunnel",
    hostpanel: "Hosting Panel",
    fail2ban: "Fail2ban",
  };
  const softwareList = mon?.services.slice(0, 6).map((service) => ({
    name: serviceLabels[service.name] || service.name,
    active: service.active,
  }));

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
    { title: "MultiPHP", desc: "PHP 8.2 / 8.3 / 8.4", href: "/domains", icon: Code2 },
  ];

  const metricCards = isAdmin
    ? [
        {
          label: "CPU Load",
          value: mon
            ? `${Math.min(100, Math.round((mon.loadAvg[0] / Math.max(1, mon.cpus)) * 100))}%`
            : "—",
          detail: `Load average ${mon?.loadAvg[0] ?? "—"}`,
          percent: mon
            ? Math.min(100, Math.round((mon.loadAvg[0] / Math.max(1, mon.cpus)) * 100))
            : undefined,
          icon: Activity,
        },
        {
          label: "RAM",
          value: mon ? `${mon.memory.percent}%` : "—",
          detail: mon ? `${mon.memory.usedGb} / ${mon.memory.totalGb} GB` : "Memuat data",
          percent: mon?.memory.percent,
          icon: Server,
        },
        {
          label: "Disk /",
          value: mon ? `${mon.disk.percent}%` : "—",
          detail: mon ? `${mon.disk.usedGb} / ${mon.disk.totalGb} GB` : "Memuat data",
          percent: mon?.disk.percent,
          icon: HardDrive,
        },
        {
          label: "Websites",
          value: String(data.stats.webDomains),
          detail: "Domain terdaftar",
          icon: Globe,
        },
        {
          label: "Databases",
          value: String(data.stats.databases),
          detail: "Database terdaftar",
          icon: Database,
        },
      ]
    : [
        {
          label: "Websites",
          value: String(data.stats.webDomains),
          detail: "Domain terdaftar",
          percent: data.stats.webDomainsLimit > 0 ? domainPct : undefined,
          icon: Globe,
        },
        {
          label: "Databases",
          value: String(data.stats.databases),
          detail: "Database terdaftar",
          percent: data.stats.databasesLimit > 0 ? dbPct : undefined,
          icon: Database,
        },
        {
          label: "Disk usage",
          value: isUnlimitedDisk ? "Unlimited" : `${diskPct}%`,
          detail: isUnlimitedDisk
            ? `${data.stats.diskUsedMb} MB digunakan`
            : `${data.stats.diskUsedMb} / ${data.stats.diskQuotaMb} MB`,
          percent: isUnlimitedDisk ? undefined : diskPct,
          icon: HardDrive,
        },
        {
          label: "Cron jobs",
          value: String(data.stats.cronJobs),
          detail: "Jadwal tersimpan",
          icon: Clock,
        },
        {
          label: "Backups",
          value: String(data.stats.backups),
          detail: "Backup tersimpan",
          icon: Archive,
        },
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
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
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
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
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
              <div className="mb-5 px-4 py-3 rounded-2xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-900">
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  <span>
                    Domain utama <strong>{data.primaryDomain}</strong> sudah aktif
                    {data.cfStatus === "active"
                      ? " & DNS Zone Cloudflare aktif."
                      : "."}
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-600 text-white">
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
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              Perpanjang via WA
            </a>
          </div>
        )}

      <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        {metricCards.map((card) => (
          <MetricCard key={card.label} {...card} />
        ))}
      </div>

      <section className="mb-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-800">Overview</h2>
          {isAdmin && mon && (
            <span className="text-[10px] text-slate-400">
              Uptime {Math.floor(mon.uptimeSeconds / 86400)}h{" "}
              {Math.floor((mon.uptimeSeconds % 86400) / 3600)}j{" "}
              {Math.floor((mon.uptimeSeconds % 3600) / 60)}m
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {overviewCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => go(card.href)}
                className="group flex items-center justify-between rounded-md border border-slate-100 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-200 hover:bg-blue-50/40"
              >
                <div>
                  <div className="text-[11px] font-medium text-slate-500">{card.label}</div>
                  <div className="mt-1 text-sm font-semibold text-slate-800 group-hover:text-[#1d4ed8]">
                    {card.count}
                  </div>
                </div>
                <Icon className="h-4 w-4 text-[#2563eb]" />
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-800">
              {isAdmin ? "Software" : "Quick access"}
            </h2>
            <span className="text-[10px] text-slate-400">
              {isAdmin ? "Service status" : "Hosting tools"}
            </span>
          </div>
          {isAdmin ? (
            softwareList && softwareList.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {softwareList.map((service) => (
                  <div
                    key={service.name}
                    className="flex min-h-20 flex-col justify-between rounded-md border border-slate-100 p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <Server className="h-4 w-4 shrink-0 text-[#2563eb]" />
                      <span className="truncate text-[11px] font-medium text-slate-700">
                        {service.name}
                      </span>
                    </div>
                    <span
                      className={`mt-2 inline-flex items-center gap-1 text-[10px] ${
                        service.active ? "text-blue-700" : "text-red-600"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          service.active ? "bg-blue-500" : "bg-red-500"
                        }`}
                      />
                      {service.active ? "Running" : "Stopped"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex min-h-28 items-center justify-center text-xs text-slate-400">
                Mengambil status layanan...
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quickTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.title}
                    href={tool.href}
                    onClick={(event) => {
                      if (spa) {
                        event.preventDefault();
                        spa.navigate(tool.href);
                      }
                    }}
                    className="group flex min-h-20 flex-col justify-between rounded-md border border-slate-100 p-2.5 transition-colors hover:border-blue-200 hover:bg-blue-50/40"
                  >
                    <Icon className="h-4 w-4 text-[#2563eb]" />
                    <span className="mt-2 text-[11px] font-medium text-slate-700 group-hover:text-[#1d4ed8]">
                      {tool.title}
                    </span>
                    <span className="text-[9px] text-slate-400">{tool.desc}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-7">
          {isAdmin ? (
            <ResourceChart samples={trend} mon={mon} />
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Activity className="h-4 w-4 text-[#2563eb]" />
                  Resource usage
                </h2>
                <span className="text-[10px] text-slate-400">
                  {data.primaryDomain}
                </span>
              </div>
              <div className="space-y-4 py-1">
              {[
                {
                  label: "Disk usage",
                  value: isUnlimitedDisk
                    ? `${data.stats.diskUsedMb} MB / Unlimited`
                    : `${data.stats.diskUsedMb} / ${data.stats.diskQuotaMb} MB`,
                  percent: isUnlimitedDisk ? undefined : diskPct,
                },
                {
                  label: "Websites",
                  value: data.stats.webDomainsLimit > 0
                    ? `${data.stats.webDomains} / ${data.stats.webDomainsLimit}`
                    : `${data.stats.webDomains} terdaftar`,
                  percent: data.stats.webDomainsLimit > 0 ? domainPct : undefined,
                },
                {
                  label: "Databases",
                  value: data.stats.databasesLimit > 0
                    ? `${data.stats.databases} / ${data.stats.databasesLimit}`
                    : `${data.stats.databases} terdaftar`,
                  percent: data.stats.databasesLimit > 0 ? dbPct : undefined,
                },
              ].map((resource) => (
                <div key={resource.label}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-medium text-slate-600">{resource.label}</span>
                    <span className="text-slate-500">{resource.value}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#2563eb] transition-all"
                      style={{ width: `${resource.percent ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </section>
      </div>
    </PanelShell>
  );
}
