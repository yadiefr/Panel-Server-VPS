"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Settings, Shield } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import AdminPage from "@/app/admin/page";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function AccountsPage() {
  const router = useRouter();
  const spa = useSpa();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (meRes) => {
        if (meRes.status === 401) {
          router.replace("/login");
          return;
        }
        const me = await meRes.json();
        setUser(me.user);
        setDemoMode(me.demoMode);
        setCached("me", { user: me.user, demoMode: me.demoMode });
      })
      .finally(() => setLoading(false));
  }, [router]);

  function go(href: string) {
    if (spa) spa.navigate(href);
    else router.push(href);
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">
        Memuat...
      </div>
    );
  }

  // Admin: Accounts & Clients merged into one full management view
  if (user.role === "admin") {
    return <AdminPage />;
  }

  // Client: clean personal account overview
  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="space-y-4">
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

          <button
            type="button"
            onClick={() => go("/settings")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-medium cursor-pointer transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            Account Settings
          </button>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-800">Detail Akses Akun</h2>
          <p className="text-xs text-slate-500 mt-1">
            Anda login sebagai pengguna standar. Gunakan menu <strong>Settings</strong> untuk mengelola profil atau password, dan <strong>Terminal</strong> untuk akses shell.
          </p>
        </section>
      </div>
    </PanelShell>
  );
}
