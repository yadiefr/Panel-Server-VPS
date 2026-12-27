"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  Users,
  X,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { ClientAccount, SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

export default function AdminPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const cachedAccounts = getCached<ClientAccount[]>("admin_accounts");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [accounts, setAccounts] = useState<ClientAccount[]>(cachedAccounts ?? []);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [domain, setDomain] = useState("");
  const [phpVersion, setPhpVersion] = useState("8.3");
  const [diskQuotaMb, setDiskQuotaMb] = useState("0");
  const [assignUser, setAssignUser] = useState("");
  const [assignDomain, setAssignDomain] = useState("");
  const [assignPhp, setAssignPhp] = useState("8.3");
  const [assigning, setAssigning] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [cfInfo, setCfInfo] = useState<{
    domain: string;
    nameServers: string[];
    status?: string;
    warning?: string;
  } | null>(null);
  const [loading, setLoading] = useState(!cachedMe);
  const [submitting, setSubmitting] = useState(false);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [newPass, setNewPass] = useState("");
  const [showNewPass, setShowNewPass] = useState(false);
  const [resettingPass, setResettingPass] = useState(false);
  const [togglingSuspend, setTogglingSuspend] = useState<string | null>(null);
  const [changingPkg, setChangingPkg] = useState<string | null>(null);
  const [monitoring, setMonitoring] = useState<{
    uptimeSeconds: number;
    cpus: number;
    loadAvg: number[];
    memory: { totalGb: number; usedGb: number; freeGb: number; percent: number };
    disk: { totalGb: number; usedGb: number; freeGb: number; percent: number };
    services: Array<{ name: string; active: boolean; status: string }>;
  } | null>(null);
  const [loadingMon, setLoadingMon] = useState(false);
  const [progress, setProgress] = useState<{
    title: string;
    percent: number;
    active: boolean;
    steps: Array<{ text: string; status: "running" | "ok" | "err" | "info" }>;
  } | null>(null);

  async function loadMonitoring() {
    setLoadingMon(true);
    try {
      const res = await fetch("/api/admin/monitoring");
      if (res.ok) {
        setMonitoring(await res.json());
      }
    } finally {
      setLoadingMon(false);
    }
  }

  async function loadAll() {
    const [meRes, res] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/admin/users"),
    ]);
    if (meRes.status === 401) {
      router.replace("/login");
      return;
    }
    const me = await meRes.json();
    if (me.user?.role !== "admin") {
      router.replace("/");
      return;
    }
    setUser(me.user);
    setDemoMode(me.demoMode);
    setCached("me", { user: me.user, demoMode: me.demoMode });

    if (res.ok) {
      const data = await res.json();
      const list = data.accounts || [];
      setAccounts(list);
      setCached("admin_accounts", list);
      if (list[0]) setAssignUser((prev) => prev || list[0].username);
    }
    setLoading(false);
    void loadMonitoring();
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setCfInfo(null);
    setSubmitting(true);

    const targetUser = username.trim().toLowerCase();
    const targetDomain = domain.trim().toLowerCase();
    const targetPhp = phpVersion;

    const pushStep = (
      percent: number,
      text: string,
      status: "running" | "ok" | "err" | "info",
      active = true
    ) => {
      setProgress((prev) => ({
        title: prev?.title || "Memproses pembuatan akun & domain...",
        percent,
        active,
        steps: [...(prev?.steps || []), { text, status }],
      }));
    };

    setProgress({
      title: `Memproses pembuatan akun "${targetUser}"...`,
      percent: 10,
      active: true,
      steps: [{ text: `1. Membuat akun klien "${targetUser}" & mengaktifkan akses SSH...`, status: "running" }],
    });

    try {
      // Step 1: Create client account (without domain first so progress updates accurately)
      const userRes = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: targetUser,
          email: email.trim().toLowerCase(),
          password,
          pkg: "default",
          diskQuotaMb: Number(diskQuotaMb) || 0,
        }),
      });
      const userData = await userRes.json();
      if (!userRes.ok) {
        pushStep(100, `Gagal membuat akun: ${userData.error || "Terjadi kesalahan."}`, "err", false);
        setMessage({ type: "err", text: userData.error || "Gagal membuat akun klien." });
        return;
      }

      pushStep(targetDomain ? 45 : 100, `Akun klien "${userData.username}" berhasil dibuat & SSH aktif.`, "ok", Boolean(targetDomain));

      // Step 2: Register domain + Cloudflare auto-provisioning (if provided)
      if (targetDomain) {
        pushStep(
          60,
          `2. Mendaftarkan domain "${targetDomain}" (PHP ${targetPhp}) & mengkonfigurasi Cloudflare...`,
          "running",
          true
        );

        const domRes = await fetch("/api/admin/domains", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: userData.username,
            domain: targetDomain,
            phpVersion: targetPhp,
          }),
        });
        const domData = await domRes.json();

        if (!domRes.ok) {
          pushStep(
            100,
            `Domain gagal didaftarkan: ${domData.error || "Terjadi kesalahan."}`,
            "err",
            false
          );
          setMessage({
            type: "err",
            text: `Akun "${userData.username}" berhasil dibuat, tetapi domain gagal: ${domData.error || "Gagal."}`,
          });
        } else {
          pushStep(100, `Domain "${domData.domain}" (PHP ${targetPhp}) aktif di server.`, "ok", false);
          if (domData.cloudflare?.configured) {
            if (domData.cloudflare.ok) {
              setCfInfo({
                domain: domData.domain,
                nameServers: domData.cloudflare.nameServers || [],
                status: domData.cloudflare.zoneStatus,
              });
              pushStep(
                100,
                `Cloudflare Tunnel, DNS CNAME, & SSL Flexible otomatis dikonfigurasi.`,
                "ok",
                false
              );
            } else {
              setCfInfo({
                domain: domData.domain,
                nameServers: [],
                warning: domData.cloudflare.warning,
              });
              pushStep(
                100,
                `Peringatan Cloudflare: ${domData.cloudflare.warning}`,
                "info",
                false
              );
            }
          }
          setMessage({
            type: "ok",
            text: `Akun klien "${userData.username}" beserta domain "${domData.domain}" (PHP ${targetPhp}) berhasil dibuat${domData.cloudflare?.ok ? " & otomatis masuk Cloudflare!" : "."}`,
          });
        }
      } else {
        setMessage({ type: "ok", text: `Akun klien "${userData.username}" berhasil dibuat.` });
      }

      setUsername("");
      setEmail("");
      setPassword("");
      setDomain("");
      await loadAll();
    } catch {
      pushStep(100, "Koneksi ke server terputus saat memproses permintaan.", "err", false);
      setMessage({ type: "err", text: "Koneksi ke server terputus." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignDomain(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setAssigning(true);
    try {
      const res = await fetch("/api/admin/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: assignUser,
          domain: assignDomain.trim(),
          phpVersion: assignPhp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          type: "err",
          text: data.error || "Gagal menambahkan domain ke klien.",
        });
        return;
      }
      setAssignDomain("");
      if (data.cloudflare?.configured) {
        if (data.cloudflare.ok) {
          setCfInfo({
            domain: data.domain,
            nameServers: data.cloudflare.nameServers || [],
            status: data.cloudflare.zoneStatus,
          });
        } else {
          setCfInfo({
            domain: data.domain,
            nameServers: [],
            warning: data.cloudflare.warning,
          });
        }
      } else {
        setCfInfo(null);
      }
      setMessage({
        type: "ok",
        text: `Domain "${data.domain}" (PHP ${data.phpVersion}) berhasil ditambahkan ke akun "${data.username}"${data.cloudflare?.ok ? " & otomatis didaftarkan ke Cloudflare Tunnel!" : "."}`,
      });
      await loadAll();
    } finally {
      setAssigning(false);
    }
  }

  async function handleToggleShell(target: string, shell: "bash" | "nologin") {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: target, shell }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error || "Gagal mengubah akses SSH/Terminal." });
      return;
    }
    setMessage({
      type: "ok",
      text: `Akses SSH/Terminal untuk "${target}" diubah ke "${shell}".`,
    });
  }

  function generatePassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
    let out = "";
    const arr = new Uint32Array(12);
    crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) {
      out += chars[arr[i] % chars.length];
    }
    setNewPass(out);
    setShowNewPass(true);
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResettingPass(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: resetTarget, password: newPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mereset password klien." });
        return;
      }
      setMessage({
        type: "ok",
        text: `Password akun "${resetTarget}" berhasil direset (berlaku untuk Panel, SSH/Terminal, Git, dan File Manager).`,
      });
      setResetTarget(null);
      setNewPass("");
      setShowNewPass(false);
    } finally {
      setResettingPass(false);
    }
  }

  async function handleSuspendToggle(target: string, currentlySuspended: boolean) {
    const nextAction = currentlySuspended ? "unsuspend" : "suspend";
    if (
      !confirm(
        currentlySuspended
          ? `Aktifkan kembali akun "${target}"?`
          : `Suspend akun "${target}"? Website klien akan dinonaktifkan sementara tanpa menghapus data.`
      )
    )
      return;
    setTogglingSuspend(target);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target, action: nextAction }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengubah status akun." });
        return;
      }
      setAccounts((prev) => {
        const next = prev.map((acc) =>
          acc.username === target ? { ...acc, suspended: !currentlySuspended } : acc
        );
        setCached("admin_accounts", next);
        return next;
      });
      setMessage({
        type: "ok",
        text: currentlySuspended
          ? `Akun "${target}" berhasil diaktifkan kembali.`
          : `Akun "${target}" berhasil di-suspend.`,
      });
    } finally {
      setTogglingSuspend(null);
    }
  }

  async function handlePackageChange(target: string, newQuotaMb: number) {
    setChangingPkg(target);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target, diskQuotaMb: newQuotaMb }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengubah paket klien." });
        return;
      }
      setAccounts((prev) => {
        const next = prev.map((acc) =>
          acc.username === target
            ? { ...acc, package: data.package, diskQuotaMb: newQuotaMb }
            : acc
        );
        setCached("admin_accounts", next);
        return next;
      });
      setMessage({
        type: "ok",
        text: `Paket akun "${target}" berhasil diubah ke ${
          newQuotaMb > 0 ? `${Math.round(newQuotaMb / 1024)} GB` : "Unlimited"
        }.`,
      });
    } finally {
      setChangingPkg(null);
    }
  }

  async function handleExtendHosting(target: string, days = 30) {
    if (!confirm(`Perpanjang masa aktif hosting akun "${target}" sebesar +${days} hari?`)) {
      return;
    }
    setMessage(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target, extendDays: days }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal memperpanjang masa aktif hosting." });
        return;
      }
      setAccounts((prev) => {
        const next = prev.map((acc) =>
          acc.username === target
            ? {
                ...acc,
                hostingExpiresAt: data.hostingExpiresAt,
                hostingDaysLeft: data.hostingDaysLeft,
                ...(data.unsuspended ? { suspended: false } : {}),
              }
            : acc
        );
        setCached("admin_accounts", next);
        return next;
      });
      setMessage({
        type: "ok",
        text: `Masa aktif hosting "${target}" diperpanjang +${days} hari (s/d ${new Date(
          data.hostingExpiresAt
        ).toLocaleDateString("id-ID")})${
          data.unsuspended ? " & akun otomatis diaktifkan kembali." : "."
        }`,
      });
    } catch {
      setMessage({ type: "err", text: "Gangguan jaringan saat memperpanjang hosting." });
    }
  }

  async function handleRunAutoSuspend() {
    if (
      !confirm(
        "Cek semua akun klien dan otomatis suspend yang masa aktif hostingnya sudah habis?\n\n(Data file & database klien tetap aman, hanya website yang dinonaktifkan sementara.)"
      )
    ) {
      return;
    }
    setMessage(null);
    try {
      const res = await fetch("/api/admin/auto-suspend", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menjalankan auto-suspend." });
        return;
      }
      const list = Array.isArray(data.suspended) ? data.suspended : [];
      setMessage({
        type: "ok",
        text:
          list.length > 0
            ? `Auto-suspend selesai: ${list.length} akun disuspend (${list.join(", ")}).`
            : `Auto-suspend selesai: tidak ada akun expired yang perlu disuspend (dicek ${data.checked} akun).`,
      });
      await loadAll();
    } catch {
      setMessage({ type: "err", text: "Gangguan jaringan saat menjalankan auto-suspend." });
    }
  }

  async function handleDelete(target: string) {
    if (!confirm(`Hapus akun klien "${target}" beserta semua domain dan databasenya?`)) return;
    setDeletingUser(target);
    setMessage(null);
    setCfInfo(null);
    setProgress({
      title: `Menghapus akun klien "${target}"...`,
      percent: 25,
      active: true,
      steps: [
        {
          text: `1. Menghapus user "${target}", domain, database, dan file di server...`,
          status: "running",
        },
      ],
    });
    try {
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data.error || "Gagal menghapus akun klien.";
        setProgress((prev) => ({
          title: `Gagal menghapus akun "${target}"`,
          percent: 100,
          active: false,
          steps: [...(prev?.steps || []), { text: errText, status: "err" }],
        }));
        setMessage({ type: "err", text: errText });
        return;
      }
      setAccounts((prev) => {
        const next = prev.filter((a) => a.username !== target);
        setCached("admin_accounts", next);
        return next;
      });
      setAssignUser((prev) => (prev === target ? "" : prev));
      const extraSteps: Array<{ text: string; status: "running" | "ok" | "err" | "info" }> = [
        { text: `User "${target}" beserta domain & databasenya berhasil dihapus.`, status: "ok" },
      ];
      if (Array.isArray(data.cloudflareResults)) {
        for (const cf of data.cloudflareResults) {
          if (!cf.configured) continue;
          if (cf.ok) {
            const parts: string[] = [];
            if (cf.tunnelRemoved) parts.push("Tunnel");
            if (cf.zoneDeleted) parts.push("Zone/DNS");
            extraSteps.push({
              text: `Cloudflare: "${cf.domain}" dihapus (${parts.length ? parts.join(" & ") : "sudah bersih"}).`,
              status: "ok",
            });
          } else {
            extraSteps.push({
              text: `Peringatan Cloudflare (${cf.domain}): ${cf.warning || "gagal dihapus"}.`,
              status: "info",
            });
          }
        }
      }
      setProgress((prev) => ({
        title: `Akun "${target}" selesai dihapus`,
        percent: 100,
        active: false,
        steps: [...(prev?.steps || []), ...extraSteps],
      }));
      setMessage({ type: "ok", text: `Akun "${target}" telah dihapus.` });
    } catch {
      setProgress((prev) => ({
        title: `Gagal menghapus akun "${target}"`,
        percent: 100,
        active: false,
        steps: [
          ...(prev?.steps || []),
          { text: "Koneksi ke server terputus saat menghapus user.", status: "err" },
        ],
      }));
      setMessage({ type: "err", text: "Koneksi ke server terputus." });
    } finally {
      setDeletingUser(null);
    }
  }

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">Memuat...</div>;
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-[#ff6c2c]" />
          Kelola Akun Klien (Admin)
        </h1>
        <p className="text-sm text-slate-500">
          Buat atau hapus akun hosting klien di server. Klien nantinya login menggunakan username &amp; password ini.
        </p>
      </div>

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

      {progress && (
        <div className="mb-4 p-4 rounded-xl bg-[#0f172a] border border-slate-700 text-slate-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-200">{progress.title}</span>
            <span className="font-mono text-[#ff6c2c]">{progress.percent}%</span>
          </div>
          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#ff6c2c] transition-all duration-500 rounded-full"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="space-y-1 font-mono text-xs pt-1">
            {progress.steps.map((s, i) => (
              <div
                key={i}
                className={
                  s.status === "ok"
                    ? "text-emerald-400"
                    : s.status === "err"
                    ? "text-red-400"
                    : s.status === "info"
                    ? "text-amber-300"
                    : "text-sky-300"
                }
              >
                {s.status === "ok"
                  ? "✓ "
                  : s.status === "err"
                  ? "✗ "
                  : s.status === "info"
                  ? "! "
                  : "⟳ "}
                {s.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {cfInfo && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-sky-50 border border-sky-200 text-sm text-sky-900">
          {cfInfo.warning ? (
            <div>
              <strong>Peringatan Cloudflare ({cfInfo.domain}):</strong> {cfInfo.warning}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="font-semibold">
                Domain <code>{cfInfo.domain}</code> otomatis masuk ke Cloudflare Tunnel &amp; DNS!
                {cfInfo.status && (
                  <span className="ml-2 text-xs font-normal uppercase bg-sky-100 px-2 py-0.5 rounded-full">
                    {cfInfo.status}
                  </span>
                )}
              </div>
              {cfInfo.nameServers.length > 0 && (
                <div className="text-xs text-sky-800">
                  Minta klien mengganti Nameserver di registrar domain ke:
                  <div className="mt-1 flex flex-wrap gap-2">
                    {cfInfo.nameServers.map((ns) => (
                      <code
                        key={ns}
                        className="bg-white border border-sky-200 px-2.5 py-1 rounded font-semibold text-sky-900 select-all"
                      >
                        {ns}
                      </code>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {monitoring && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-slate-700 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#ff6c2c]" />
              Monitoring Server Real-Time
            </h2>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>
                Uptime: <strong>{Math.floor(monitoring.uptimeSeconds / 3600)}j {Math.floor((monitoring.uptimeSeconds % 3600) / 60)}m</strong>
              </span>
              <span>
                Load: <strong>{monitoring.loadAvg.join(" / ")}</strong> ({monitoring.cpus} vCPU)
              </span>
              <button
                type="button"
                onClick={loadMonitoring}
                disabled={loadingMon}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingMon ? "animate-spin" : ""}`} /> Refresh
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-700">RAM</span>
                <span className="text-slate-500">
                  {monitoring.memory.usedGb} GB / {monitoring.memory.totalGb} GB ({monitoring.memory.percent}%)
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${monitoring.memory.percent >= 85 ? "bg-red-500" : monitoring.memory.percent >= 65 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${monitoring.memory.percent}%` }}
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-700">Disk /</span>
                <span className="text-slate-500">
                  {monitoring.disk.usedGb} GB / {monitoring.disk.totalGb} GB ({monitoring.disk.percent}%)
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${monitoring.disk.percent >= 85 ? "bg-red-500" : monitoring.disk.percent >= 65 ? "bg-amber-500" : "bg-sky-500"}`}
                  style={{ width: `${monitoring.disk.percent}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {monitoring.services.map((svc) => (
              <span
                key={svc.name}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  svc.active
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${svc.active ? "bg-emerald-500" : "bg-red-500"}`}
                />
                {svc.name}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-700 mb-3">Buat Akun Klien Baru</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
          <div className="md:col-span-4">
            <input
              type="text"
              required
              maxLength={16}
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              placeholder="username (mis. klien3)"
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-500 px-0.5">
              <span>Huruf kecil, angka, underscore (awal huruf)</span>
              <span className={username.length >= 16 ? "text-amber-600 font-semibold" : ""}>
                {username.length}/16
              </span>
            </div>
          </div>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email klien"
            className="md:col-span-4 h-10 px-3 text-sm rounded-lg border border-slate-300"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="password (min 8 karakter)"
            className="md:col-span-4 h-10 px-3 text-sm rounded-lg border border-slate-300"
          />
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="domain klien (opsional, mis. tokoklien.com)"
            className="md:col-span-5 h-10 px-3 text-sm rounded-lg border border-slate-300"
          />
          <select
            value={phpVersion}
            onChange={(e) => setPhpVersion(e.target.value)}
            className="md:col-span-2 h-10 px-3 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="8.2">PHP 8.2</option>
            <option value="8.3">PHP 8.3</option>
            <option value="8.4">PHP 8.4</option>
          </select>
          <select
            value={diskQuotaMb}
            onChange={(e) => setDiskQuotaMb(e.target.value)}
            className="md:col-span-2 h-10 px-3 text-sm rounded-lg border border-slate-300 bg-white"
            title="Paket / Kuota Disk"
          >
            <option value="0">Disk: Unlimited</option>
            <option value="3072">Lite (3 GB)</option>
            <option value="5120">Starter (5 GB)</option>
            <option value="15360">Developer (15 GB)</option>
            <option value="25600">Professional (25 GB)</option>
            <option value="51200">Expert (50 GB)</option>
          </select>
          <button
            type="submit"
            disabled={submitting}
            className="md:col-span-3 h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {submitting ? "Membuat..." : "Buat Akun"}
          </button>
        </form>
        <p className="text-xs text-slate-500 mt-2.5">
          Isi domain agar otomatis terdaftar di akun klien tersebut. Setelah itu, arahkan Public Hostname domain di Cloudflare Tunnel ke <code className="bg-slate-100 px-1 rounded">http://192.168.10.87:80</code>.
        </p>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-xs">
        <h2 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#ff6c2c]" />
          Tambah Domain ke Klien yang Sudah Ada
        </h2>
        <form onSubmit={handleAssignDomain} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <select
            required
            value={assignUser}
            onChange={(e) => setAssignUser(e.target.value)}
            className="md:col-span-3 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
          >
            {accounts.length === 0 ? (
              <option value="">Belum ada klien</option>
            ) : (
              accounts.map((a) => (
                <option key={a.username} value={a.username}>
                  {a.username}
                </option>
              ))
            )}
          </select>
          <input
            type="text"
            required
            value={assignDomain}
            onChange={(e) => setAssignDomain(e.target.value)}
            placeholder="domain klien (mis. tokoklien.com)"
            className="md:col-span-4 px-3 py-2 text-sm rounded-lg border border-slate-300"
          />
          <select
            value={assignPhp}
            onChange={(e) => setAssignPhp(e.target.value)}
            className="md:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
          >
            <option value="8.2">PHP 8.2</option>
            <option value="8.3">PHP 8.3</option>
            <option value="8.4">PHP 8.4</option>
          </select>
          <button
            type="submit"
            disabled={assigning || accounts.length === 0}
            className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2434] hover:bg-[#27344b] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {assigning ? "Menambahkan..." : "Tambah ke Klien"}
          </button>
        </form>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-700">Daftar Akun Klien ({accounts.length})</h2>
          <button
            type="button"
            onClick={() => void handleRunAutoSuspend()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5" />
            Cek Expired &amp; Suspend
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Username</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Domains</th>
                <th className="px-5 py-3">Hosting Exp</th>
                <th className="px-5 py-3">Domain Exp</th>
                <th className="px-5 py-3">Disk</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    Belum ada akun klien.
                  </td>
                </tr>
              ) : (
                accounts.map((a) => {
                  const hDays = typeof a.hostingDaysLeft === "number" ? a.hostingDaysLeft : null;
                  const dDays = typeof a.domainDaysLeft === "number" ? a.domainDaysLeft : null;
                  const hBadge =
                    hDays === null
                      ? "bg-slate-100 text-slate-600"
                      : hDays <= 0
                        ? "bg-red-100 text-red-700"
                        : hDays <= 7
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-50 text-emerald-700";
                  const dBadge =
                    dDays === null
                      ? "bg-slate-100 text-slate-600"
                      : dDays <= 0
                        ? "bg-red-100 text-red-700"
                        : dDays <= 30
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-50 text-emerald-700";
                  return (
                  <tr key={a.username} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        {a.username}
                        {a.suspended && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-red-100 text-red-700">
                            Suspended
                          </span>
                        )}
                      </div>
                      {a.primaryDomain && (
                        <div className="text-[11px] text-slate-500">{a.primaryDomain}</div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{a.email}</td>
                    <td className="px-5 py-3 text-slate-700">{a.webDomains}</td>
                    <td className="px-5 py-3 text-xs whitespace-nowrap">
                      {a.hostingExpiresAt ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-slate-700">
                            {new Date(a.hostingExpiresAt).toLocaleDateString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${hBadge}`}>
                              {hDays !== null && hDays <= 0 ? "Expired" : hDays !== null ? `${hDays} hr` : "-"}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleExtendHosting(a.username, 30)}
                              className="px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold cursor-pointer"
                              title="Perpanjang masa aktif hosting +30 hari"
                            >
                              +30 Hr
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleExtendHosting(a.username, 30)}
                          className="px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold cursor-pointer"
                        >
                          Set +30 Hr
                        </button>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs whitespace-nowrap">
                      {a.domainExpiresAt ? (
                        <div className="space-y-0.5">
                          <div className="font-medium text-slate-700">
                            {new Date(a.domainExpiresAt).toLocaleDateString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                          <span className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold ${dBadge}`}>
                            {dDays !== null && dDays <= 0 ? "Expired" : dDays !== null ? `${dDays} hr` : "-"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Eksternal</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      <div className="flex items-center gap-2">
                        <span className="text-xs whitespace-nowrap">{a.diskUsedMb} MB /</span>
                        <select
                          value={String(a.diskQuotaMb ?? 0)}
                          disabled={changingPkg === a.username}
                          onChange={(e) => handlePackageChange(a.username, Number(e.target.value))}
                          className="px-2 py-0.5 text-xs rounded border border-slate-300 bg-white disabled:opacity-50"
                          title="Ubah paket / kuota disk klien"
                        >
                          <option value="0">Unlimited</option>
                          <option value="3072">Lite (3 GB)</option>
                          <option value="5120">Starter (5 GB)</option>
                          <option value="15360">Developer (15 GB)</option>
                          <option value="25600">Pro (25 GB)</option>
                          <option value="51200">Expert (50 GB)</option>
                        </select>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() => handleSuspendToggle(a.username, a.suspended)}
                        disabled={togglingSuspend === a.username}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer disabled:opacity-50 ${
                          a.suspended
                            ? "text-emerald-700 hover:bg-emerald-50"
                            : "text-orange-700 hover:bg-orange-50"
                        }`}
                        title={a.suspended ? "Aktifkan kembali akun" : "Suspend akun sementara"}
                      >
                        {a.suspended ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Aktifkan
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" /> Suspend
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setResetTarget(a.username);
                          setNewPass("");
                          setShowNewPass(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                        title="Reset password klien"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Reset Pass
                      </button>
                      <button
                        onClick={() => handleToggleShell(a.username, "bash")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 rounded cursor-pointer"
                        title="Aktifkan bash untuk Terminal & Git"
                      >
                        <Terminal className="w-3.5 h-3.5" /> Aktifkan SSH
                      </button>
                      <button
                        onClick={() => handleDelete(a.username)}
                        disabled={deletingUser === a.username}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingUser === a.username ? "Menghapus..." : "Hapus"}
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1b2434] text-white flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#ff6c2c]" />
                Reset Password: <code className="text-amber-300">{resetTarget}</code>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-5 space-y-4">
              <p className="text-xs text-slate-500">
                Password baru akan langsung berlaku untuk login <strong>Panel</strong>,{" "}
                <strong>File Manager</strong>, <strong>Git™</strong>, dan{" "}
                <strong>Terminal / SSH</strong>.
              </p>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Password Baru (min 8 karakter)
                  </label>
                  <button
                    type="button"
                    onClick={generatePassword}
                    className="text-xs font-semibold text-[#ff6c2c] hover:underline cursor-pointer"
                  >
                    Generate Acak
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPass ? "text" : "password"}
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Masukkan password baru..."
                    className="w-full h-10 pl-3 pr-10 text-sm rounded-lg border border-slate-300 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Lihat password"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resettingPass || newPass.length < 8}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#ff6c2c] hover:bg-[#e85a1c] disabled:opacity-60 cursor-pointer"
                >
                  {resettingPass ? "Menyimpan..." : "Simpan Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PanelShell>
  );
}
