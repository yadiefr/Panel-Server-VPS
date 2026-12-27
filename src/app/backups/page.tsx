"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Archive, Download, Plus, RotateCcw, Trash2 } from "lucide-react";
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
  const [backupLimit, setBackupLimit] = useState<number>(1);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [creating, setCreating] = useState(false);
  const [busyFile, setBusyFile] = useState<string | null>(null);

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
      if (typeof data.limit === "number" && data.limit > 0) {
        setBackupLimit(data.limit);
      }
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
      setMessage({ type: "ok", text: "Backup akun berhasil dibuat." });
      await loadAll();
    } finally {
      setCreating(false);
    }
  }

  async function handleRestore(filename: string) {
    if (
      !window.confirm(
        `Restore akun Anda dari backup "${filename}"?\n\nFile website dan database saat ini akan dikembalikan ke kondisi backup tersebut.`
      )
    ) {
      return;
    }
    setMessage(null);
    setBusyFile(filename);
    try {
      const res = await fetch("/api/backups", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal me-restore backup." });
        return;
      }
      setMessage({ type: "ok", text: `Backup "${filename}" berhasil di-restore!` });
      await loadAll();
    } finally {
      setBusyFile(null);
    }
  }

  async function handleDelete(filename: string) {
    if (!window.confirm(`Hapus permanen file backup "${filename}"?`)) {
      return;
    }
    setMessage(null);
    setBusyFile(filename);
    try {
      const res = await fetch(`/api/backups?file=${encodeURIComponent(filename)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menghapus backup." });
        return;
      }
      setMessage({ type: "ok", text: `Backup "${filename}" berhasil dihapus.` });
      await loadAll();
    } finally {
      setBusyFile(null);
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">Memuat...</div>;
  }

  const limitReached = backupLimit > 0 && backups.length >= backupLimit;

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Archive className="w-5 h-5 text-blue-600" />
            Backups
          </h1>
          <p className="text-sm text-slate-500">
            Cadangkan, unduh, atau pulihkan (restore) file website dan database akun Anda. Kuota: <strong>{backups.length}/{backupLimit}</strong>.
          </p>
        </div>
        <button
          onClick={handleCreateBackup}
          disabled={creating || limitReached}
          title={limitReached ? "Hapus backup lama terlebih dahulu untuk membuat backup baru" : ""}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {creating
            ? "Memproses..."
            : limitReached
              ? `Batas Tercapai (${backups.length}/${backupLimit})`
              : "Buat Backup Sekarang"}
        </button>
      </div>

      {limitReached && (
        <div className="mb-4 px-4 py-2.5 rounded-lg text-xs border bg-blue-50 border-blue-200 text-blue-800">
          Kuota backup akun Anda sudah penuh (<strong>{backups.length}/{backupLimit}</strong>). Klik tombol <strong>Hapus</strong> pada backup lama terlebih dahulu jika ingin membuat backup baru.
        </div>
      )}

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
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Belum ada backup. Klik tombol &quot;Buat Backup Sekarang&quot; di atas.
                  </td>
                </tr>
              ) : (
                backups.map((b) => {
                  const busy = busyFile === b.filename;
                  return (
                    <tr key={b.filename} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-800">{b.filename}</td>
                      <td className="px-5 py-3 uppercase text-xs text-slate-600">{b.type}</td>
                      <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{b.sizeMb} MB</td>
                      <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{b.createdAt}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={`/api/backups/download?file=${encodeURIComponent(b.filename)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </a>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRestore(b.filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            <RotateCcw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                            Restore
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(b.filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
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
