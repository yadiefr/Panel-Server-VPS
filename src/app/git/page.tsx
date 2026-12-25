"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Download,
  GitBranch,
  History,
  KeyRound,
  RefreshCw,
  Terminal,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function GitPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[]; supportedPhp: string[] }>("domains");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [domain, setDomain] = useState(cachedDomains?.domains?.[0]?.domain ?? "");
  const [subPath, setSubPath] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [checkoutBranch, setCheckoutBranch] = useState("");

  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<{
    command: string;
    targetDir: string;
    stdout: string;
    stderr: string;
    exitCode: number;
    detectedFramework?: "laravel" | null;
  } | null>(null);
  const [error, setError] = useState("");

  const [needPassword, setNeedPassword] = useState(false);
  const [sshPassword, setSshPassword] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(!cachedMe);

  useEffect(() => {
    Promise.all([fetch("/api/auth/me"), fetch("/api/domains")])
      .then(async ([meRes, domRes]) => {
        if (meRes.status === 401) {
          router.replace("/login");
          return;
        }
        const me = await meRes.json();
        setUser(me.user);
        setDemoMode(me.demoMode);
        setCached("me", { user: me.user, demoMode: me.demoMode });
        if (domRes.ok) {
          const domData = await domRes.json();
          const list = (domData.domains || []) as WebDomain[];
          setDomains(list);
          setCached("domains", {
            domains: list,
            supportedPhp: domData.supportedPhp || ["8.2", "8.3", "8.4"],
          });
          if (list[0]) setDomain((prev) => prev || list[0].domain);
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setConnecting(true);
    try {
      const res = await fetch("/api/terminal/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: sshPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal terhubung ke SSH.");
        return;
      }
      setSshPassword("");
      setNeedPassword(false);
    } finally {
      setConnecting(false);
    }
  }

  async function runGit(
    action: "clone" | "pull" | "status" | "log" | "fetch" | "branches" | "checkout"
  ) {
    setError("");
    setRunning(true);
    try {
      const res = await fetch("/api/git", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          domain,
          subPath,
          repoUrl,
          branch: action === "checkout" ? checkoutBranch : branch,
        }),
      });
      const data = await res.json();
      if (res.status === 428 || data.needPassword) {
        setNeedPassword(true);
        setError(data.error || "Masukkan password akun hosting untuk menjalankan Git.");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Perintah Git gagal.");
        return;
      }
      setOutput({
        command: data.command,
        targetDir: data.targetDir,
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        exitCode: data.exitCode ?? 0,
        detectedFramework: data.detectedFramework || null,
      });
    } finally {
      setRunning(false);
    }
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">
        Memuat...
      </div>
    );
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-[#ff6c2c]" />
          Git™ Version Control
        </h1>
        <p className="text-sm text-slate-500">
          Deploy dan update website PHP langsung dari GitHub, GitLab, atau Bitbucket (`git clone`, `git pull`, `status`, `branch`, `log`).
        </p>
      </div>

      {needPassword && (
        <section className="mb-5 bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-1.5">
            <KeyRound className="w-4 h-4" />
            Verifikasi Sesi SSH Diperlukan
          </div>
          <p className="text-xs text-amber-800 mb-3">
            {error || "Masukkan password akun hosting Anda agar Git berjalan aman sebagai user Anda sendiri."}
          </p>
          <form onSubmit={handleConnect} className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="password"
              required
              value={sshPassword}
              onChange={(e) => setSshPassword(e.target.value)}
              placeholder={`Password SSH untuk ${user.username}`}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-amber-300 bg-white"
            />
            <button
              type="submit"
              disabled={connecting}
              className="px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold cursor-pointer"
            >
              {connecting ? "Menghubungkan..." : "Hubungkan SSH"}
            </button>
          </form>
        </section>
      )}

      {error && !needPassword && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-5">
          {/* Target Folder */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-700">1. Lokasi Repository</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Domain
                </label>
                {domains.length > 0 ? (
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                  >
                    {domains.map((d) => (
                      <option key={d.domain} value={d.domain}>
                        {d.domain}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="tokoklien.com"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Subfolder (opsional)
                </label>
                <input
                  type="text"
                  value={subPath}
                  onChange={(e) => setSubPath(e.target.value)}
                  placeholder="kosong = public_html"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                />
              </div>
            </div>
            <div className="text-xs text-slate-500">
              Path:{" "}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                /home/{user.username}/web/{domain || "<domain>"}/public_html
                {subPath ? `/${subPath}` : ""}
              </code>
            </div>
          </section>

          {/* Clone Repo */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-700">2. Git Clone Repository</h2>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                URL Repository (HTTPS / SSH)
              </label>
              <input
                type="text"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/username/project-php.git"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Branch (opsional, mis. main)"
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300"
              />
              <button
                type="button"
                disabled={running || !repoUrl.trim() || !domain.trim()}
                onClick={() => runGit("clone")}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Git Clone
              </button>
            </div>
          </section>

          {/* Quick Actions */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-700">3. Aksi Cepat (Repo yang Sudah Ada)</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running || !domain.trim()}
                onClick={() => runGit("pull")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Git Pull
              </button>
              <button
                type="button"
                disabled={running || !domain.trim()}
                onClick={() => runGit("status")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" /> Git Status
              </button>
              <button
                type="button"
                disabled={running || !domain.trim()}
                onClick={() => runGit("fetch")}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Git Fetch
              </button>
              <button
                type="button"
                disabled={running || !domain.trim()}
                onClick={() => runGit("branches")}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" /> Branches
              </button>
              <button
                type="button"
                disabled={running || !domain.trim()}
                onClick={() => runGit("log")}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" /> Log (10)
              </button>
            </div>
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <input
                type="text"
                value={checkoutBranch}
                onChange={(e) => setCheckoutBranch(e.target.value)}
                placeholder="Nama branch untuk checkout..."
                className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300"
              />
              <button
                type="button"
                disabled={running || !checkoutBranch.trim() || !domain.trim()}
                onClick={() => runGit("checkout")}
                className="px-3.5 py-1.5 rounded-lg bg-[#1b2434] hover:bg-[#27344b] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Checkout
              </button>
            </div>
          </section>
        </div>

        {/* Output Console */}
        <div className="lg:col-span-6">
          <div className="rounded-xl overflow-hidden border border-slate-800 shadow-lg bg-[#0f172a] text-slate-100 font-mono text-xs h-full min-h-[360px] flex flex-col">
            <div className="px-4 py-2.5 bg-[#1e293b] border-b border-slate-700 flex items-center justify-between">
              <span className="font-semibold text-slate-200">Git Output Console</span>
              {output && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    output.exitCode === 0
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-red-500/20 text-red-300"
                  }`}
                >
                  exit {output.exitCode}
                </span>
              )}
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-2">
              {running ? (
                <div className="text-amber-300">Menjalankan perintah Git...</div>
              ) : !output ? (
                <div className="text-slate-400">
                  Pilih domain lalu klik <strong>Git Clone</strong>, <strong>Git Pull</strong>, atau <strong>Git Status</strong> untuk melihat hasilnya di sini.
                </div>
              ) : (
                <>
                  <div className="text-emerald-400 break-all">$ {output.command}</div>
                  {output.detectedFramework === "laravel" && (
                    <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-sans text-xs">
                      ✓ Project <strong>Laravel</strong> terdeteksi otomatis — template Nginx domain telah diaktifkan ke <code>laravel</code> (root <code>public/</code>).
                    </div>
                  )}
                  {output.stdout && (
                    <pre className="whitespace-pre-wrap break-words text-slate-200 leading-snug">
                      {output.stdout}
                    </pre>
                  )}
                  {output.stderr && (
                    <pre className="whitespace-pre-wrap break-words text-amber-300 leading-snug">
                      {output.stderr}
                    </pre>
                  )}
                  {!output.stdout && !output.stderr && (
                    <div className="text-slate-400">(Selesai tanpa output)</div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </PanelShell>
  );
}
