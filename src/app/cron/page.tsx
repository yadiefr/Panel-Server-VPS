"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock, Plus, Trash2 } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { CronJobItem, SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

const PRESETS = [
  { label: "Setiap menit", m: "*", h: "*", d: "*", mo: "*", w: "*" },
  { label: "Setiap jam", m: "0", h: "*", d: "*", mo: "*", w: "*" },
  { label: "Setiap hari (02:00)", m: "0", h: "2", d: "*", mo: "*", w: "*" },
  { label: "Setiap minggu (Senin 03:00)", m: "0", h: "3", d: "*", mo: "*", w: "1" },
];

export default function CronPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedJobs = getCached<CronJobItem[]>("cron");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [jobs, setJobs] = useState<CronJobItem[]>(cachedJobs ?? []);
  const [minute, setMinute] = useState("0");
  const [hour, setHour] = useState("2");
  const [day, setDay] = useState("*");
  const [month, setMonth] = useState("*");
  const [wday, setWday] = useState("*");
  const [command, setCommand] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    const [meRes, res] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/cron"),
    ]);
    if (meRes.status === 401 || res.status === 401) {
      router.replace("/login");
      return;
    }
    const me = await meRes.json();
    setUser(me.user);
    setDemoMode(me.demoMode);
    setCached("me", { user: me.user, demoMode: me.demoMode });

    if (res.ok) {
      const data = await res.json();
      const list = data.jobs || [];
      setJobs(list);
      setCached("cron", list);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minute, hour, day, month, wday, command }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menambah cron job." });
        return;
      }
      setCommand("");
      setMessage({ type: "ok", text: "Cron job berhasil ditambahkan." });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus cron job ini?")) return;
    const res = await fetch("/api/cron", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: "Cron job dihapus." });
      await loadAll();
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#ff6c2c]" />
          Cron Jobs
        </h1>
        <p className="text-sm text-slate-500">
          Jadwalkan eksekusi script PHP, Laravel scheduler, atau perintah otomatis lainnya.
        </p>
      </div>

      {message && (
        <div
          className={`mb-4 px-4 py-2.5 rounded-lg text-sm border ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {message.text}
        </div>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-slate-700">Tambah Cron Job Baru</h2>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setMinute(p.m);
                  setHour(p.h);
                  setDay(p.d);
                  setMonth(p.mo);
                  setWday(p.w);
                }}
                className="px-2.5 py-1 text-xs rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="grid grid-cols-5 gap-2">
            {[
              ["Minute", minute, setMinute],
              ["Hour", hour, setHour],
              ["Day", day, setDay],
              ["Month", month, setMonth],
              ["Weekday", wday, setWday],
            ].map(([label, val, setter]) => (
              <div key={label as string}>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {label as string}
                </label>
                <input
                  type="text"
                  value={val as string}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 text-center font-mono"
                />
              </div>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="/usr/bin/php8.3 /home/user/web/domain.com/public_html/cron.php"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 font-mono"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? "Menyimpan..." : "Tambah Job"}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">Daftar Cron Jobs ({jobs.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Jadwal</th>
                <th className="px-5 py-3">Command</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-8 text-center text-slate-500">
                    Belum ada cron job aktif.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 whitespace-nowrap">
                      <code className="text-xs bg-slate-100 px-2 py-0.5 rounded font-semibold">
                        {j.minute} {j.hour} {j.day} {j.month} {j.wday}
                      </code>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 break-all">
                      {j.command}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => handleDelete(j.id)}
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
