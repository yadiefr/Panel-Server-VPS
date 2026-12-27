"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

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
  const r = 44;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-28 h-28">
        <svg className="w-28 h-28 -rotate-90" viewBox="0 0 110 110">
          <circle cx="55" cy="55" r={r} fill="none" stroke="#e2e8f0" strokeWidth="9" />
          <circle
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke={clamped >= 85 ? "#ef4444" : clamped >= 65 ? "#f59e0b" : color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xl font-extrabold text-slate-800">{clamped}%</span>
        </div>
      </div>
      <div className="mt-2 text-sm font-semibold text-slate-800">{label}</div>
      <div className="text-xs text-slate-500">{sublabel}</div>
    </div>
  );
}

export default function MonitorPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [mon, setMon] = useState<MonitorData | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [refreshing, setRefreshing] = useState(false);

  async function loadMon() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/monitoring");
      if (res.ok) setMon(await res.json());
    } finally {
      setRefreshing(false);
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
        await loadMon();
      })
      .finally(() => setLoading(false));
  }, [router]);

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">Memuat...</div>;
  }

  const loadPct = mon ? Math.min(100, Math.round((mon.loadAvg[0] / Math.max(1, mon.cpus)) * 100)) : 0;

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-600" />
            Server Monitor
          </h1>
          <p className="text-sm text-slate-500">
            Pemantauan real-time CPU, RAM, Disk, dan seluruh service sistem.
          </p>
        </div>
        <button
          type="button"
          onClick={loadMon}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {mon && (
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
              <h2 className="text-sm font-bold text-slate-800">Sys Status</h2>
              <span className="text-xs text-slate-500">
                Uptime:{" "}
                <strong className="text-slate-700">
                  {Math.floor(mon.uptimeSeconds / 86400)}h{" "}
                  {Math.floor((mon.uptimeSeconds % 86400) / 3600)}j{" "}
                  {Math.floor((mon.uptimeSeconds % 3600) / 60)}m
                </strong>
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              <RingGauge
                label="Load Status"
                sublabel={`Load: ${mon.loadAvg[0]}`}
                percent={loadPct}
                color="#2563eb"
              />
              <RingGauge
                label="CPU Cores"
                sublabel={`${mon.cpus} vCPU`}
                percent={Math.min(100, Math.round(mon.loadAvg[1] * 25))}
                color="#0ea5e9"
              />
              <RingGauge
                label="RAM Usage"
                sublabel={`${mon.memory.usedGb} / ${mon.memory.totalGb} GB`}
                percent={mon.memory.percent}
                color="#2563eb"
              />
              <RingGauge
                label="Disk (/)"
                sublabel={`${mon.disk.usedGb} / ${mon.disk.totalGb} GB`}
                percent={mon.disk.percent}
                color="#10b981"
              />
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <h2 className="text-sm font-bold text-slate-800 mb-4">Services / Software</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {mon.services.map((svc) => (
                <div
                  key={svc.name}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                >
                  <span className="font-semibold text-sm text-slate-800">{svc.name}</span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full ${
                      svc.active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${svc.active ? "bg-emerald-500" : "bg-red-500"}`}
                    />
                    {svc.active ? "Running" : "Stopped"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </PanelShell>
  );
}
