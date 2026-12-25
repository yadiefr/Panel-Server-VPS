"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Archive, Plus } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { BackupItem, SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function BackupsPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedBackups = getCached<BackupItem[]>("backups");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [backups, setBackups] = useState<BackupItem[]>(cachedBackups ?? []);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [creating, setCreating] = useState(false);

  async function loadAll() {
    const [meRes, res] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/backups"),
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
      const list = data.backups || [];
      setBackups(list);
      setCached("backups", list);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateBackup() {
    setMessage(null);
    setCreating(true);
    try {
      const res = await fetch("/api/backups", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuat backup." });
        return;
      }
      setMessage({ type: "ok", text: "Backup akun berhasil dijadwalkan/dibuat." });
      await loadAll();
    } finally {
      setCreating(false);
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Archive className="w-5 h-5 text-[#ff6c2c]" />
            Backups
          </h1>
          <p className="text-sm text-slate-500">
            Arsip backup lengkap file website dan database akun Anda.
          </p>
        </div>
        <button
          onClick={handleCreateBackup}
          disabled={creating}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {creating ? "Memproses..." : "Buat Backup Sekarang"}
        </button>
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

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">Riwayat Backup ({backups.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Nama File</th>
                <th className="px-5 py-3">Tipe</th>
                <th className="px-5 py-3">Ukuran</th>
                <th className="px-5 py-3">Tanggal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                    Belum ada backup. Klik tombol &quot;Buat Backup Sekarang&quot; di atas.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-800">{b.filename}</td>
                    <td className="px-5 py-3 uppercase text-xs text-slate-600">{b.type}</td>
                    <td className="px-5 py-3 text-slate-600">{b.sizeMb} MB</td>
                    <td className="px-5 py-3 text-slate-600">{b.createdAt}</td>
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
