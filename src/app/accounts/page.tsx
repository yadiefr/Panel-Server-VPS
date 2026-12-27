"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Settings,
  Shield,
  UserCheck,
  Users,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import type { ClientAccount, SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function AccountsPage() {
  const router = useRouter();
  const spa = useSpa();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [accounts, setAccounts] = useState<ClientAccount[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadData() {
    setLoading(true);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401) {
        router.replace("/login");
        return;
      }
      const me = await meRes.json();
      setUser(me.user);
      setDemoMode(me.demoMode);
      setCached("me", { user: me.user, demoMode: me.demoMode });

      if (me.user?.role === "admin") {
        const res = await fetch("/api/admin/users");
        if (res.ok) {
          const data = await res.json();
          setAccounts(data.accounts || data.users || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function go(href: string) {
    if (spa) spa.navigate(href);
    else router.push(href);
  }

  if (!user) return null;

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="space-y-4">
        {/* Current Account Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600 text-white text-lg font-bold flex items-center justify-center uppercase shadow-sm">
              {user.username.slice(0, 1)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">{user.username}</h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                  <Shield className="w-3 h-3" />
                  {user.role}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {user.email || "Akun panel hosting aktif"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => go("/settings")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-medium cursor-pointer transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              Account Settings
            </button>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => go("/admin")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                Manage Clients
              </button>
            )}
          </div>
        </section>

        {/* Admin: Hosting Accounts List */}
        {user.role === "admin" ? (
          <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-800">
                  Hosting Accounts ({accounts.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Username</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Domains</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading && accounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Memuat daftar akun...
                      </td>
                    </tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Belum ada akun hosting tambahan.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.username} className="hover:bg-blue-50/40 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-800">
                          {acc.username}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{acc.email || "-"}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              acc.suspended
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-blue-50 text-blue-700 border border-blue-200"
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {acc.suspended ? "Suspended" : "Active"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {typeof acc.webDomains === "number" ? acc.webDomains : "-"}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => go("/admin")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            <KeyRound className="w-3 h-3" />
                            Kelola
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-800">Detail Akses Akun</h2>
            <p className="text-xs text-slate-500 mt-1">
              Anda login sebagai pengguna standar. Gunakan menu <strong>Settings</strong> untuk mengelola profil atau password, dan <strong>Terminal</strong> untuk akses shell.
            </p>
          </section>
        )}
      </div>
    </PanelShell>
  );
}
