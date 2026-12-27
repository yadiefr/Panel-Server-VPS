"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Copy, Check, FolderOpen } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

function CopyBtn({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600 cursor-pointer"
      title="Salin"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

export default function FtpPage() {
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

  const host = "192.168.10.87";
  const publicHost = process.env.NEXT_PUBLIC_PANEL_DOMAIN || "panel.cloudcomputingif23.my.id";
  const homeDir = `/home/${user.username}`;

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-blue-600" />
          FTP / SFTP Accounts
        </h1>
        <p className="text-sm text-slate-500">
          Gunakan informasi berikut untuk terhubung via FileZilla, WinSCP, Cyberduck, atau VS Code.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800 mb-4">Kredensial Akun Anda</h2>
          <div className="divide-y divide-slate-100 text-sm">
            {[
              ["Username", user.username],
              ["Password", "Sama dengan password login panel Anda"],
              ["Host (LAN / Bridge)", host],
              ["Domain Utama", publicHost],
              ["Port FTP (vsftpd)", "21"],
              ["Port SFTP (SSH)", "22"],
              ["Home Directory", homeDir],
            ].map(([label, val]) => (
              <div key={label} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">{label}</span>
                <div className="flex items-center gap-1 min-w-0">
                  <code className="text-xs font-semibold bg-slate-100 px-2 py-1 rounded text-slate-800 truncate">
                    {val}
                  </code>
                  {label !== "Password" && <CopyBtn value={val} />}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-600" />
            Panduan Singkat Upload File
          </h2>
          <ol className="text-sm text-slate-600 space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>Untuk upload cepat dari browser (tanpa aplikasi tambahan), gunakan menu <strong>Files</strong> di sidebar kiri.</li>
            <li>Jika menggunakan <strong>FileZilla / WinSCP</strong> di satu jaringan LAN dengan server, pakai protokol <strong>SFTP (port 22)</strong> ke host <code>{host}</code>.</li>
            <li>Simpan file website PHP Anda di dalam folder <code>/home/{user.username}/web/&lt;domain&gt;/public_html</code>.</li>
            <li>Untuk project <strong>Laravel</strong>, pastikan repo di-clone langsung ke <code>public_html</code> (server akan otomatis mengarahkan root ke <code>public/</code>).</li>
          </ol>
        </section>
      </div>
    </PanelShell>
  );
}
