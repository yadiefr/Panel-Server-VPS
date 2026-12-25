"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FileText, KeyRound, RefreshCw } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser, WebDomain } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function LogsPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedDomains = getCached<{ domains: WebDomain[]; supportedPhp: string[] }>("domains");

  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [domains, setDomains] = useState<WebDomain[]>(cachedDomains?.domains ?? []);
  const [domain, setDomain] = useState(cachedDomains?.domains?.[0]?.domain ?? "");
  const [logType, setLogType] = useState<"laravel" | "nginx">("laravel");
  const [content, setContent] = useState("");
  const [logPath, setLogPath] = useState("");
  const [exists, setExists] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needPassword, setNeedPassword] = useState(false);
  const [sshPassword, setSshPassword] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(!cachedMe);

  async function fetchLog(targetDomain: string, targetType: "laravel" | "nginx") {
    if (!targetDomain) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/logs?domain=${encodeURIComponent(targetDomain)}&type=${targetType}&lines=120`
      );
      const data = await res.json();
      if (res.status === 428 || data.needPassword) {
        setNeedPassword(true);
        setError(data.error || "Masukkan password akun hosting untuk melihat log.");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Gagal membaca log.");
        return;
      }
      setNeedPassword(false);
      setLogPath(data.logPath || "");
      setExists(Boolean(data.exists));
      setContent(data.content || "");
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setBusy(false);
    }
  }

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
          if (list[0]) {
            const first = list[0].domain;
            setDomain(first);
            await fetchLog(first, "laravel");
          }
        }
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setError("");
    try {
      const res = await fetch("/api/terminal/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: sshPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Autentikasi gagal.");
        return;
      }
      setSshPassword("");
      setNeedPassword(false);
      await fetchLog(domain, logType);
    } finally {
      setConnecting(false);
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#ff6c2c]" />
            Error Log Viewer
          </h1>
          <p className="text-sm text-slate-500">
            Pantau <strong>laravel.log</strong> dan log error web server domain Anda langsung dari browser.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || !domain}
          onClick={() => fetchLog(domain, logType)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b2434] hover:bg-[#27344b] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
          Refresh Log
        </button>
      </div>

      {needPassword && (
        <section className="mb-4 bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-1.5">
            <KeyRound className="w-4 h-4" />
            Verifikasi Sesi Log Viewer
          </div>
          <p className="text-xs text-amber-800 mb-3">{error}</p>
          <form onSubmit={handleConnect} className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="password"
              required
              value={sshPassword}
              onChange={(e) => setSshPassword(e.target.value)}
              placeholder={`Password untuk ${user.username}`}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-amber-300 bg-white"
            />
            <button
              type="submit"
              disabled={connecting}
              className="px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold cursor-pointer"
            >
              {connecting ? "Menghubungkan..." : "Buka Log"}
            </button>
          </form>
        </section>
      )}

      {error && !needPassword && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mb-4 bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3 shadow-xs">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Domain:</label>
          <select
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              fetchLog(e.target.value, logType);
            }}
            className="h-9 px-3 text-sm rounded-lg border border-slate-300 bg-white"
          >
            {domains.length === 0 ? (
              <option value="">Belum ada domain</option>
            ) : (
              domains.map((d) => (
                <option key={d.domain} value={d.domain}>
                  {d.domain}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setLogType("laravel");
              fetchLog(domain, "laravel");
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              logType === "laravel"
                ? "bg-[#ff6c2c] text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Laravel Log
          </button>
          <button
            type="button"
            onClick={() => {
              setLogType("nginx");
              fetchLog(domain, "nginx");
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              logType === "nginx"
                ? "bg-[#ff6c2c] text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Web Error Log
          </button>
        </div>

        {logPath && (
          <code className="text-[11px] bg-slate-100 px-2 py-1 rounded text-slate-600 ml-auto truncate max-w-full">
            {logPath}
          </code>
        )}
      </div>

      <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0f172a] text-slate-100 font-mono text-xs shadow-lg">
        <div className="px-4 py-2.5 bg-[#1e293b] border-b border-slate-700 flex items-center justify-between text-slate-300">
          <span className="font-semibold">
            {logType === "laravel" ? "storage/logs/laravel.log" : "Nginx / PHP Error Log"} (120 baris terakhir)
          </span>
          {busy && <span className="text-amber-300">Memuat...</span>}
        </div>
        <div className="p-4 h-[440px] overflow-y-auto">
          {!exists ? (
            <div className="text-slate-400">
              File log belum ada (belum ada error yang tercatat pada file ini).
            </div>
          ) : content ? (
            <pre className="whitespace-pre-wrap break-words leading-relaxed text-slate-200">
              {content}
            </pre>
          ) : (
            <div className="text-slate-400">
              {busy ? "Membaca log..." : "Log kosong — tidak ada error."}
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
}
