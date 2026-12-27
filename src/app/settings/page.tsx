"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KeyRound, Settings as SettingsIcon, User } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function SettingsPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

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
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage({ type: "err", text: "Konfirmasi password baru tidak sama." });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengganti password." });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage({
        type: "ok",
        text: "Password berhasil diubah! Berlaku untuk Panel, File Manager, Git™, dan Terminal.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-blue-600" />
          Account Settings
        </h1>
        <p className="text-sm text-slate-500">
          Lihat detail akun dan ganti password hosting Anda kapan saja.
        </p>
      </div>

      {message && (
        <div
          className={`mb-4 px-4 py-2.5 rounded-xl text-sm border ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <User className="w-4 h-4 text-blue-600" />
            Informasi Akun
          </h2>
          <div className="divide-y divide-slate-100 text-sm">
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Username</span>
              <span className="font-semibold text-slate-800">{user.username}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Role</span>
              <span className="uppercase text-xs font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                {user.role}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Home Directory</span>
              <code className="text-xs bg-slate-100 px-2 py-0.5 rounded">/home/{user.username}</code>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Web Stack</span>
              <span className="font-medium text-slate-800">Nginx + Multi-PHP + MariaDB</span>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <KeyRound className="w-4 h-4 text-blue-600" />
            Ganti Password
          </h2>
          {user.role === "admin" ? (
            <p className="text-sm text-slate-500 leading-relaxed">
              Demi keamanan, password akun <strong>admin</strong> dikelola langsung melalui file konfigurasi server (<code>.env.local</code>).
            </p>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Password Lama</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Password Baru (min 8 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ulangi Password Baru</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {saving ? "Menyimpan..." : "Simpan Password Baru"}
              </button>
            </form>
          )}
        </section>
      </div>
    </PanelShell>
  );
}
