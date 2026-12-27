"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2, Lock, ShieldCheck, Server } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function SecurityPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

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

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">Memuat...</div>;
  }

  const protections = [
    {
      title: "Cloudflare Tunnel & Edge WAF",
      desc: "IP asli server tersembunyi tanpa port forwarding publik. Semua trafik HTTP/HTTPS difilter oleh jaringan Cloudflare.",
      status: "Aktif",
    },
    {
      title: "Universal SSL / HTTPS",
      desc: "Koneksi panel dan seluruh domain klien dilindungi enkripsi TLS/HTTPS otomatis melalui Cloudflare.",
      status: "Aktif",
    },
    {
      title: "Isolasi Akun Linux Multi-Tenant",
      desc: `Akun ${user.username} terisolasi penuh pada user Linux sendiri — file tidak dapat diakses oleh klien lain.`,
      status: "Aktif",
    },
    {
      title: "Fail2ban Brute-Force Protection",
      desc: "Memblokir otomatis IP yang melakukan percobaan login SSH/FTP/web berulang kali.",
      status: "Aktif",
    },
    {
      title: "phpMyAdmin Single Sign-On (SSO)",
      desc: "Akses login manual guest ke phpMyAdmin ditutup. Hanya user terdaftar yang bisa masuk lewat tombol SSO.",
      status: "Aktif",
    },
    {
      title: "Session Cookie HttpOnly + HMAC",
      desc: "Token sesi panel & kredensial SFTP sementara dienkripsi AES-256-GCM dan tidak dapat dibaca JavaScript.",
      status: "Aktif",
    },
  ];

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-600" />
          Security &amp; Protection
        </h1>
        <p className="text-sm text-slate-500">
          Status perlindungan aktif untuk akun hosting dan seluruh website Anda.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {protections.map((item) => (
          <div
            key={item.title}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" /> {item.status}
              </span>
            </div>
            <h2 className="font-bold text-slate-800 text-sm pt-1">{item.title}</h2>
            <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 bg-blue-50 border border-blue-200 rounded-2xl p-5 flex items-start gap-3 text-sm text-blue-900">
        <Server className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <strong>Tips keamanan untuk website PHP/Laravel:</strong> gunakan password kuat untuk akun hosting &amp; database, pastikan <code>APP_DEBUG=false</code> di file <code>.env</code> saat website sudah produksi, dan lakukan backup rutin di menu <strong>Backups</strong>.
        </div>
      </div>
    </PanelShell>
  );
}
