"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Database, ExternalLink, Plus, Trash2 } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { DatabaseItem, SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function DatabasesPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDb = getCached<{ databases: DatabaseItem[]; prefix: string; phpMyAdminUrl: string }>("databases");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [databases, setDatabases] = useState<DatabaseItem[]>(cachedDb?.databases ?? []);
  const [clientDatabases, setClientDatabases] = useState<Array<DatabaseItem & { owner: string }>>([]);
  const [totalClients, setTotalClients] = useState(0);
  const [totalDatabases, setTotalDatabases] = useState(0);
  const [isAdminView, setIsAdminView] = useState(cachedMe?.user?.role === "admin");
  const [prefix, setPrefix] = useState(cachedDb?.prefix ?? "");
  const [pmaUrl, setPmaUrl] = useState(
    cachedDb?.phpMyAdminUrl ?? "https://db.cloudcomputingif23.my.id/phpmyadmin/"
  );
  const [dbName, setDbName] = useState("");
  const [dbUser, setDbUser] = useState("");
  const [dbPassword, setDbPassword] = useState("");
  const [dbPasswordConfirm, setDbPasswordConfirm] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [submitting, setSubmitting] = useState(false);
  const [openingPma, setOpeningPma] = useState(false);

  async function openPhpMyAdminSso(database?: string) {
    setOpeningPma(true);
    setMessage(null);
    try {
      const res = await fetch("/api/databases/sso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ database }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.ssoConfigured === false) {
          window.open(pmaUrl, "_blank", "noopener,noreferrer");
          return;
        }
        setMessage({ type: "err", text: data.error || "Gagal membuka phpMyAdmin SSO." });
        return;
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch {
      setMessage({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setOpeningPma(false);
    }
  }

  async function loadAll() {
    const [meRes, dbRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/databases"),
    ]);
    if (meRes.status === 401 || dbRes.status === 401) {
      router.replace("/login");
      return;
    }
    const me = await meRes.json();
    setUser(me.user);
    setDemoMode(me.demoMode);
    setCached("me", { user: me.user, demoMode: me.demoMode });

    if (dbRes.ok) {
      const data = await dbRes.json();
      setIsAdminView(Boolean(data.isAdmin));
      if (data.isAdmin) {
        setClientDatabases(data.clientDatabases || []);
        setTotalClients(data.totalClients || 0);
        setTotalDatabases(data.totalDatabases || 0);
      } else {
        const dbs = data.databases || [];
        const pfx = data.prefix || "";
        const url = data.phpMyAdminUrl || pmaUrl;
        setDatabases(dbs);
        setPrefix(pfx);
        setPmaUrl(url);
        setCached("databases", { databases: dbs, prefix: pfx, phpMyAdminUrl: url });
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (dbPassword.length < 8) {
      setMessage({ type: "err", text: "Password database minimal 8 karakter." });
      return;
    }
    if (dbPassword !== dbPasswordConfirm) {
      setMessage({ type: "err", text: "Konfirmasi password tidak cocok. Silakan periksa kembali." });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/databases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dbName, dbUser, dbPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuat database." });
        return;
      }
      setDbName("");
      setDbUser("");
      setDbPassword("");
      setDbPasswordConfirm("");
      setMessage({ type: "ok", text: "Database MariaDB berhasil dibuat." });
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(database: string) {
    if (!confirm(`Hapus database "${database}" beserta seluruh datanya?`)) return;
    setMessage(null);
    const res = await fetch("/api/databases", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ database }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error || "Gagal menghapus database." });
      return;
    }
    setMessage({ type: "ok", text: `Database ${database} berhasil dihapus.` });
    await loadAll();
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">Memuat...</div>;
  }

  if (isAdminView) {
    return (
      <PanelShell user={user} demoMode={demoMode}>
        <div className="mb-5">
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            Database Klien (Ringkasan Admin)
          </h1>
          <p className="text-sm text-slate-500">
            Menampilkan total dan daftar seluruh database MariaDB milik klien terdaftar.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Database Klien
            </div>
            <div className="text-3xl font-extrabold text-blue-600 mt-2">
              {totalDatabases}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Akun Klien
            </div>
            <div className="text-3xl font-extrabold text-slate-800 mt-2">
              {totalClients}
            </div>
          </div>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
            <h2 className="text-sm font-bold text-slate-700">
              Daftar Database Semua Klien ({clientDatabases.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Klien</th>
                  <th className="px-5 py-3">Database</th>
                  <th className="px-5 py-3">User DB</th>
                  <th className="px-5 py-3">Host</th>
                  <th className="px-5 py-3">Charset</th>
                  <th className="px-5 py-3">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clientDatabases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                      Belum ada database yang dibuat oleh klien.
                    </td>
                  </tr>
                ) : (
                  clientDatabases.map((db) => (
                    <tr key={`${db.owner}:${db.database}`} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700">
                          {db.owner}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{db.database}</td>
                      <td className="px-5 py-3 text-slate-700">{db.dbUser}</td>
                      <td className="px-5 py-3">
                        <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">{db.host}</code>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{db.charset}</td>
                      <td className="px-5 py-3 text-slate-600">{db.diskMb} MB</td>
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

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            MariaDB Databases
          </h1>
          <p className="text-sm text-slate-500">
            Buat database untuk aplikasi PHP/WordPress/Laravel Anda.
          </p>
        </div>
        <button
          type="button"
          disabled={openingPma}
          onClick={() => openPhpMyAdminSso(databases[0]?.database)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2434] hover:bg-[#27344b] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4" />
          {openingPma ? "Membuka..." : "Buka phpMyAdmin (SSO)"}
        </button>
      </div>

      {message && (
        <div
          className={`mb-4 px-4 py-2.5 rounded-lg text-sm border ${
            message.type === "ok"
              ? "bg-blue-50 border-blue-200 text-blue-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {message.text}
        </div>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-700 mb-3">Buat Database Baru</h2>
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-3 flex">
            <span className="inline-flex items-center px-2.5 text-xs bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg text-slate-600">
              {prefix}
            </span>
            <input
              type="text"
              required
              value={dbName}
              onChange={(e) => setDbName(e.target.value)}
              placeholder="nama_db"
              className="w-full px-3 py-2 text-sm rounded-r-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <div className="lg:col-span-3 flex">
            <span className="inline-flex items-center px-2.5 text-xs bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg text-slate-600">
              {prefix}
            </span>
            <input
              type="text"
              required
              value={dbUser}
              onChange={(e) => setDbUser(e.target.value)}
              placeholder="db_user"
              className="w-full px-3 py-2 text-sm rounded-r-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <input
            type="password"
            required
            minLength={8}
            value={dbPassword}
            onChange={(e) => setDbPassword(e.target.value)}
            placeholder="Password DB (min 8 karakter)"
            className="lg:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          <input
            type="password"
            required
            minLength={8}
            value={dbPasswordConfirm}
            onChange={(e) => setDbPasswordConfirm(e.target.value)}
            placeholder="Konfirmasi Password DB"
            className={`lg:col-span-2 px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 ${
              dbPasswordConfirm && dbPassword !== dbPasswordConfirm
                ? "border-red-400 focus:ring-red-500/20 focus:border-red-500"
                : "border-slate-300 focus:ring-blue-500/20 focus:border-blue-500"
            }`}
          />
          <button
            type="submit"
            disabled={submitting || (Boolean(dbPasswordConfirm) && dbPassword !== dbPasswordConfirm)}
            className="lg:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {submitting ? "Membuat..." : "Buat Database"}
          </button>
        </form>
        {dbPasswordConfirm && dbPassword !== dbPasswordConfirm && (
          <p className="mt-2 text-xs text-red-600 font-medium">
            Konfirmasi password tidak cocok dengan Password DB.
          </p>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
          <h2 className="text-sm font-bold text-slate-700">Daftar Database ({databases.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Database</th>
                <th className="px-5 py-3">User</th>
                <th className="px-5 py-3">Host</th>
                <th className="px-5 py-3">Charset</th>
                <th className="px-5 py-3">Size</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {databases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Belum ada database. Buat database baru di atas.
                  </td>
                </tr>
              ) : (
                databases.map((db) => (
                  <tr key={db.database} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-800">{db.database}</td>
                    <td className="px-5 py-3 text-slate-700">{db.dbUser}</td>
                    <td className="px-5 py-3">
                      <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">{db.host}</code>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{db.charset}</td>
                    <td className="px-5 py-3 text-slate-600">{db.diskMb} MB</td>
                    <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={openingPma}
                        onClick={() => openPhpMyAdminSso(db.database)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 rounded cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> phpMyAdmin
                      </button>
                      <button
                        onClick={() => handleDelete(db.database)}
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
