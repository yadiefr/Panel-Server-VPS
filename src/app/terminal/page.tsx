"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { KeyRound, Play, Terminal as TerminalIcon, Trash2 } from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface LogEntry {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number;
}

const SHORTCUTS = [
  "pwd",
  "whoami",
  "ls -la",
  "php -v",
  "git --version",
  "git status",
  "git pull",
  "df -h ~",
];

export default function TerminalPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [cwd, setCwd] = useState("~");
  const [command, setCommand] = useState("");
  const [running, setRunning] = useState(false);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [needPassword, setNeedPassword] = useState(false);
  const [sshPassword, setSshPassword] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries]);

  useEffect(() => {
    if (!running && !needPassword && !loading) {
      inputRef.current?.focus();
    }
  }, [running, needPassword, loading]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnectError("");
    setConnecting(true);
    try {
      const res = await fetch("/api/terminal/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: sshPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setConnectError(data.error || "Gagal terhubung ke SSH.");
        return;
      }
      setCwd(data.cwd || "~");
      setSshPassword("");
      setNeedPassword(false);
    } finally {
      setConnecting(false);
    }
  }

  async function execute(cmdToRun: string) {
    const trimmed = cmdToRun.trim();
    if (!trimmed) return;
    if (trimmed === "clear") {
      setEntries([]);
      setCommand("");
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }

    setRunning(true);
    setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    setCommand("");

    try {
      const res = await fetch("/api/terminal/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: trimmed, cwd }),
      });
      const data = await res.json();
      if (res.status === 428 || data.needPassword) {
        setNeedPassword(true);
        setConnectError(data.error || "Masukkan password akun hosting untuk membuka sesi SSH.");
        return;
      }
      if (!res.ok) {
        setEntries((prev) => [
          ...prev,
          { command: trimmed, cwd, stdout: "", stderr: data.error || "Error", exitCode: 1 },
        ]);
        return;
      }
      setEntries((prev) => [
        ...prev,
        {
          command: trimmed,
          cwd,
          stdout: data.stdout || "",
          stderr: data.stderr || "",
          exitCode: data.exitCode ?? 0,
        },
      ]);
      if (data.cwd) setCwd(data.cwd);
    } catch {
      setEntries((prev) => [
        ...prev,
        { command: trimmed, cwd, stdout: "", stderr: "Koneksi terputus.", exitCode: 1 },
      ]);
    } finally {
      setRunning(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (history.length === 0) return;
      const next = Math.min(history.length - 1, historyIdx + 1);
      setHistoryIdx(next);
      setCommand(history[next]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIdx <= 0) {
        setHistoryIdx(-1);
        setCommand("");
        return;
      }
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setCommand(history[next]);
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
            <TerminalIcon className="w-5 h-5 text-[#ff6c2c]" />
            Terminal
          </h1>
          <p className="text-sm text-slate-500">
            Jalankan perintah langsung sebagai user{" "}
            <code className="bg-slate-200 px-1.5 py-0.5 rounded font-semibold text-slate-700">
              {user.username}
            </code>{" "}
            (terisolasi penuh via SSH lokal).
          </p>
        </div>
        <button
          onClick={() => setEntries([])}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" /> Clear Output
        </button>
      </div>

      {needPassword && (
        <section className="mb-4 bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-1.5">
            <KeyRound className="w-4 h-4" />
            Verifikasi Sesi SSH Diperlukan
          </div>
          <p className="text-xs text-amber-800 mb-3">
            {connectError || "Masukkan password Linux/hosting akun ini untuk mengaktifkan Terminal & Git."}
          </p>
          <form onSubmit={handleConnect} className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="password"
              required
              value={sshPassword}
              onChange={(e) => setSshPassword(e.target.value)}
              placeholder={`Password SSH untuk ${user.username}`}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-amber-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/40"
            />
            <button
              type="submit"
              disabled={connecting}
              className="px-4 py-2 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {connecting ? "Menghubungkan..." : "Hubungkan SSH"}
            </button>
          </form>
        </section>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5">
        {SHORTCUTS.map((sc) => (
          <button
            key={sc}
            type="button"
            disabled={running}
            onClick={() => execute(sc)}
            className="px-2.5 py-1 text-xs font-mono rounded-full bg-white border border-slate-300 hover:border-[#ff6c2c] hover:text-[#ff6c2c] text-slate-700 cursor-pointer disabled:opacity-50"
          >
            {sc}
          </button>
        ))}
      </div>

      <div className="rounded-xl overflow-hidden border border-slate-800 shadow-lg bg-[#0f172a] text-slate-100 font-mono text-xs sm:text-sm">
        <div className="px-4 py-2 bg-[#1e293b] border-b border-slate-700 flex items-center justify-between text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="ml-2 font-semibold text-slate-200">
              {user.username}@ubuntu-server:{cwd}
            </span>
          </div>
          <span className="text-slate-400">bash (SSH isolated)</span>
        </div>

        <div
          onClick={() => {
            if (!window.getSelection()?.toString()) {
              inputRef.current?.focus();
            }
          }}
          className="p-4 h-[420px] overflow-y-auto space-y-4 cursor-text"
        >
          {entries.length === 0 && (
            <div className="text-slate-400 leading-relaxed">
              Selamat datang di Web Terminal HostPanel.
              <br />
              Contoh perintah: <span className="text-emerald-400">git clone</span>,{" "}
              <span className="text-emerald-400">git pull</span>,{" "}
              <span className="text-emerald-400">ls -la</span>,{" "}
              <span className="text-emerald-400">php -v</span>,{" "}
              <span className="text-emerald-400">clear</span>.
            </div>
          )}

          {entries.map((entry, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-emerald-400 font-semibold">
                  {user.username}@server:{entry.cwd}$
                </span>
                <span className="text-white">{entry.command}</span>
                {entry.exitCode !== 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                    exit {entry.exitCode}
                  </span>
                )}
              </div>
              {entry.stdout && (
                <pre className="whitespace-pre-wrap break-words text-slate-200 pl-1 leading-snug">
                  {entry.stdout}
                </pre>
              )}
              {entry.stderr && (
                <pre className="whitespace-pre-wrap break-words text-amber-300 pl-1 leading-snug">
                  {entry.stderr}
                </pre>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            execute(command);
          }}
          className="px-4 py-3 bg-[#1e293b] border-t border-slate-700 flex items-center gap-2"
        >
          <span className="text-emerald-400 font-semibold shrink-0 hidden sm:inline">
            {cwd}$
          </span>
          <input
            ref={inputRef}
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={running}
            placeholder={running ? "Menjalankan perintah..." : "Ketik perintah lalu Enter..."}
            autoFocus
            className="flex-1 bg-transparent text-white focus:outline-none placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={running || !command.trim()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>
        </form>
      </div>
    </PanelShell>
  );
}
