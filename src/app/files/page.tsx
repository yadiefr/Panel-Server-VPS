"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  File as FileIcon,
  FileCode2,
  FilePlus,
  Folder,
  FolderPlus,
  HardDrive,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface FileEntry {
  name: string;
  type: "dir" | "file" | "link";
  size: number;
  mtime: number;
  permissions: string;
}

interface FolderTab {
  id: string;
  path: string;
  label: string;
}

function formatSize(bytes: number, type: FileEntry["type"]): string {
  if (type === "dir") return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ms: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function isArchive(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.endsWith(".zip") ||
    lower.endsWith(".tar.gz") ||
    lower.endsWith(".tgz") ||
    lower.endsWith(".tar")
  );
}

function isCodeFile(name: string): boolean {
  return /\.(php|html?|css|js|jsx|ts|tsx|json|md|txt|env|htaccess|ini|conf|sql|xml|ya?ml|sh|log)$/i.test(
    name
  );
}

const PROTECTED_DOMAIN_FOLDERS = new Set([
  "cgi-bin",
  "document_errors",
  "logs",
  "private",
  "public_html",
  "stats",
]);

function isProtectedEntry(
  currentPath: string,
  homeDir: string,
  entry: FileEntry
): boolean {
  if (entry.type !== "dir" || !homeDir) return false;
  const rel = currentPath.startsWith(homeDir)
    ? currentPath.slice(homeDir.length).replace(/^\/+|\/+$/g, "")
    : "";
  const parts = rel ? rel.split("/").filter(Boolean) : [];
  // Inside /home/<user>/web -> domain folders are protected
  if (parts.length === 0) return true;
  // Inside /home/<user>/web/<domain> -> system folders are protected
  if (parts.length === 1 && PROTECTED_DOMAIN_FOLDERS.has(entry.name)) return true;
  return false;
}

function folderLabelFromPath(p: string, homeDir: string): string {
  if (!p || p === homeDir) return "web";
  const parts = p.split("/").filter(Boolean);
  return parts[parts.length - 1] || "web";
}

export default function FilesPage() {
  const router = useRouter();
  const spa = useSpa();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [homeDir, setHomeDir] = useState(
    cachedMe?.user ? `/home/${cachedMe.user.username}/web` : ""
  );
  const [currentPath, setCurrentPath] = useState("");
  const [tabs, setTabs] = useState<FolderTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("tab-1");

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [checkedNames, setCheckedNames] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [showNewMenu, setShowNewMenu] = useState(false);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [needPassword, setNeedPassword] = useState(false);
  const [sshPassword, setSshPassword] = useState("");
  const [connecting, setConnecting] = useState(false);

  const [editor, setEditor] = useState<{ path: string; name: string; content: string } | null>(null);
  const [savingEditor, setSavingEditor] = useState(false);
  const [showHidden, setShowHidden] = useState(true);

  const uploadInputRef = useRef<HTMLInputElement>(null);

  function syncActiveTab(path: string, home: string) {
    const label = folderLabelFromPath(path, home);
    setTabs((prev) => {
      if (prev.length === 0) {
        return [{ id: "tab-1", path, label }];
      }
      return prev.map((t) => (t.id === activeTabId ? { ...t, path, label } : t));
    });
  }

  async function loadDir(targetPath?: string, tabIdOverride?: string) {
    setBusy(true);
    setMessage(null);
    setCheckedNames([]);
    try {
      const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : "";
      const res = await fetch(`/api/files${qs}`);
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      if (res.status === 428 || data.needPassword) {
        setNeedPassword(true);
        setMessage({
          type: "err",
          text: data.error || "Masukkan password akun hosting untuk membuka File Manager.",
        });
        return;
      }
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuka folder." });
        return;
      }
      setNeedPassword(false);
      setHomeDir(data.home);
      setCurrentPath(data.path);
      setEntries(data.entries || []);

      const label = folderLabelFromPath(data.path, data.home);
      const targetTab = tabIdOverride || activeTabId;
      setTabs((prev) => {
        if (prev.length === 0) return [{ id: "tab-1", path: data.path, label }];
        const exists = prev.some((t) => t.id === targetTab);
        if (!exists) return [...prev, { id: targetTab, path: data.path, label }];
        return prev.map((t) => (t.id === targetTab ? { ...t, path: data.path, label } : t));
      });
      if (tabIdOverride) setActiveTabId(tabIdOverride);
    } catch {
      setMessage({ type: "err", text: "Tidak dapat terhubung ke server." });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    Promise.all([fetch("/api/auth/me"), fetch("/api/domains")])
      .then(async ([res, domRes]) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        setUser(data.user);
        setDemoMode(data.demoMode);
        setCached("me", { user: data.user, demoMode: data.demoMode });

        let initialDir = `/home/${data.user.username}/web`;
        if (domRes.ok) {
          const domData = await domRes.json();
          const firstDomain = domData.domains?.[0]?.domain;
          if (firstDomain) {
            initialDir = `/home/${data.user.username}/web/${firstDomain}`;
          }
        }
        await loadDir(initialDir, "tab-1");
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleAddTab() {
    const newId = `tab-${Date.now()}`;
    const target = homeDir || currentPath;
    setTabs((prev) => [
      ...prev,
      { id: newId, path: target, label: folderLabelFromPath(target, homeDir) },
    ]);
    loadDir(target, newId);
  }

  function handleCloseTab(id: string) {
    if (tabs.length <= 1) return;
    const nextTabs = tabs.filter((t) => t.id !== id);
    setTabs(nextTabs);
    if (activeTabId === id) {
      const fallback = nextTabs[nextTabs.length - 1];
      setActiveTabId(fallback.id);
      loadDir(fallback.path, fallback.id);
    }
  }

  function go(href: string) {
    if (spa) spa.navigate(href);
    else router.push(href);
  }

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/terminal/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: sshPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Autentikasi gagal." });
        return;
      }
      setSshPassword("");
      setNeedPassword(false);
      await loadDir(data.cwd || homeDir);
    } finally {
      setConnecting(false);
    }
  }

  function joinPath(base: string, name: string): string {
    return base.endsWith("/") ? `${base}${name}` : `${base}/${name}`;
  }

  function goUp() {
    if (!currentPath || currentPath === homeDir) return;
    const parts = currentPath.split("/").filter(Boolean);
    parts.pop();
    const parent = `/${parts.join("/")}`;
    const next = parent.startsWith(homeDir) ? parent : homeDir;
    syncActiveTab(next, homeDir);
    loadDir(next);
  }

  async function handleNewFolder() {
    setShowNewMenu(false);
    const name = prompt("Nama folder baru:");
    if (!name?.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mkdir", path: currentPath, name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuat folder." });
        return;
      }
      setMessage({ type: "ok", text: `Folder "${name.trim()}" berhasil dibuat.` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  async function handleNewFile() {
    setShowNewMenu(false);
    const name = prompt("Nama file baru (contoh: index.php):");
    if (!name?.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "createFile", path: currentPath, name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuat file." });
        return;
      }
      setMessage({ type: "ok", text: `File "${name.trim()}" berhasil dibuat.` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("path", currentPath);
      Array.from(files).forEach((f) => form.append("files", f));
      const res = await fetch("/api/files/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengupload file." });
        return;
      }
      setMessage({
        type: "ok",
        text: `Berhasil upload ${data.uploaded.length} file: ${data.uploaded.join(", ")}`,
      });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  }

  async function handleOpenEditor(entry: FileEntry) {
    if (entry.type !== "file") return;
    const target = joinPath(currentPath, entry.name);
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "readFile", path: target }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal membuka file." });
        return;
      }
      setEditor({ path: target, name: entry.name, content: data.content });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditor() {
    if (!editor) return;
    setSavingEditor(true);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "writeFile",
          path: editor.path,
          content: editor.content,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menyimpan file." });
        return;
      }
      setMessage({ type: "ok", text: `File "${editor.name}" berhasil disimpan.` });
      setEditor(null);
      await loadDir(currentPath);
    } finally {
      setSavingEditor(false);
    }
  }

  async function handleRename(entry: FileEntry) {
    const newName = prompt(`Ubah nama "${entry.name}" menjadi:`, entry.name);
    if (!newName?.trim() || newName.trim() === entry.name) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rename",
          path: currentPath,
          oldName: entry.name,
          newName: newName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengubah nama." });
        return;
      }
      setMessage({ type: "ok", text: `"${entry.name}" diubah menjadi "${newName.trim()}".` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(entry: FileEntry) {
    if (
      !confirm(
        `Hapus ${entry.type === "dir" ? "folder" : "file"} "${entry.name}" secara permanen?`
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          path: currentPath,
          name: entry.name,
          isDir: entry.type === "dir",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menghapus." });
        return;
      }
      setMessage({ type: "ok", text: `"${entry.name}" telah dihapus.` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkDelete() {
    if (checkedNames.length === 0) return;
    if (!confirm(`Hapus ${checkedNames.length} item terpilih secara permanen?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      for (const name of checkedNames) {
        const entry = entries.find((e) => e.name === name);
        if (!entry) continue;
        await fetch("/api/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "delete",
            path: currentPath,
            name: entry.name,
            isDir: entry.type === "dir",
          }),
        });
      }
      setMessage({ type: "ok", text: `${checkedNames.length} item telah dihapus.` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  async function handleExtract(entry: FileEntry) {
    if (!confirm(`Ekstrak arsip "${entry.name}" ke folder saat ini?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "extract",
          path: currentPath,
          name: entry.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal mengekstrak arsip." });
        return;
      }
      setMessage({ type: "ok", text: `Arsip "${entry.name}" berhasil diekstrak.` });
      await loadDir(currentPath);
    } finally {
      setBusy(false);
    }
  }

  function handleDownload(entry: FileEntry) {
    const target = joinPath(currentPath, entry.name);
    window.open(`/api/files/download?path=${encodeURIComponent(target)}`, "_blank");
  }

  const relativePath = currentPath.startsWith(homeDir)
    ? currentPath.slice(homeDir.length).replace(/^\/+/, "")
    : "";
  const crumbs = relativePath ? relativePath.split("/").filter(Boolean) : [];

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (!showHidden && e.name.startsWith(".")) return false;
      if (q && !e.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, showHidden, searchQuery]);

  const dirCount = visibleEntries.filter((e) => e.type === "dir").length;
  const fileCount = visibleEntries.filter((e) => e.type !== "dir").length;
  const selectableEntries = visibleEntries.filter(
    (e) => !isProtectedEntry(currentPath, homeDir, e)
  );
  const allChecked =
    selectableEntries.length > 0 && checkedNames.length === selectableEntries.length;

  function toggleAll() {
    if (allChecked) setCheckedNames([]);
    else setCheckedNames(selectableEntries.map((e) => e.name));
  }

  function toggleOne(name: string) {
    setCheckedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb] text-sm text-slate-600">
        Memuat File Manager...
      </div>
    );
  }

  return (
    <PanelShell user={user} demoMode={demoMode}>
      {needPassword && (
        <section className="mb-4 bg-blue-50 border border-blue-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-blue-900 font-semibold text-sm mb-1.5">
            <KeyRound className="w-4 h-4 text-blue-600" />
            Verifikasi Sesi File Manager
          </div>
          <p className="text-xs text-blue-800 mb-3">
            Masukkan password akun hosting Anda agar File Manager terhubung aman sebagai user{" "}
            <strong>{user.username}</strong>.
          </p>
          <form onSubmit={handleConnect} className="flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="password"
              required
              value={sshPassword}
              onChange={(e) => setSshPassword(e.target.value)}
              placeholder={`Password untuk ${user.username}`}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-blue-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={connecting}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {connecting ? "Menghubungkan..." : "Buka File Manager"}
            </button>
          </form>
        </section>
      )}

      {message && (
        <div
          className={`mb-3 px-4 py-2.5 rounded-lg text-xs border flex items-center justify-between ${
            message.type === "ok"
              ? "bg-blue-50 border-blue-200 text-blue-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{message.text}</span>
          <button
            onClick={() => setMessage(null)}
            className="ml-3 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* aaPanel-style Multi-Tab File Manager */}
      <section className="space-y-0">
        {/* Top Folder Tabs */}
        <div className="flex items-end gap-1 overflow-x-auto px-1">
          {tabs.map((t) => {
            const active = t.id === activeTabId;
            return (
              <div
                key={t.id}
                onClick={() => {
                  if (!active) loadDir(t.path, t.id);
                }}
                className={`group inline-flex items-center gap-2 px-3 py-2 rounded-t-lg text-xs font-medium border border-b-0 cursor-pointer transition-colors shrink-0 ${
                  active
                    ? "bg-white border-slate-200 text-slate-800"
                    : "bg-slate-100/80 border-transparent text-slate-500 hover:bg-white/70 hover:text-slate-700"
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-amber-400 fill-amber-300/70 shrink-0" />
                <span className="max-w-[140px] truncate">{t.label}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(t.id);
                    }}
                    className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Tutup tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleAddTab}
            className="mb-1 ml-0.5 w-7 h-7 rounded-md bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center justify-center shrink-0 shadow-xs cursor-pointer transition-colors"
            title="Buka tab folder baru"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Main White Card */}
        <div className="bg-white rounded-b-xl rounded-tr-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Row 1: Breadcrumb Path Bar + Search */}
          <div className="px-3.5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
            <div className="flex items-center flex-1 min-w-[260px] gap-1.5">
              <div className="flex items-center flex-1 h-9 rounded-lg border border-slate-200 bg-white overflow-x-auto px-1">
                <button
                  type="button"
                  disabled={busy || needPassword || currentPath === homeDir}
                  onClick={goUp}
                  className="p-1.5 rounded text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-35 cursor-pointer shrink-0"
                  title="Kembali"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => loadDir(homeDir)}
                  className="px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer shrink-0"
                >
                  web
                </button>
                {crumbs.map((seg, idx) => {
                  const target = `${homeDir}/${crumbs.slice(0, idx + 1).join("/")}`;
                  return (
                    <div key={target} className="flex items-center shrink-0">
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                      <button
                        type="button"
                        onClick={() => loadDir(target)}
                        className="px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                      >
                        {seg}
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={busy || needPassword}
                onClick={() => loadDir(currentPath || homeDir)}
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-600 text-slate-600 inline-flex items-center justify-center shrink-0 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex items-center w-full sm:w-auto">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Files"
                className="h-9 w-full sm:w-52 px-3 text-xs rounded-l-lg border border-r-0 border-slate-200 bg-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                className="h-9 px-3 rounded-r-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center justify-center cursor-pointer"
                aria-label="Cari file"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Row 2: aaPanel Action Toolbar */}
          <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/40 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || needPassword}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:text-blue-700 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              Upload
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleUpload}
            />

            <div className="relative">
              <button
                type="button"
                disabled={busy || needPassword}
                onClick={() => setShowNewMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:text-blue-700 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                New
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>
              {showNewMenu && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setShowNewMenu(false)}
                  />
                  <div className="absolute left-0 mt-1 w-40 rounded-lg bg-white border border-slate-200 shadow-lg py-1 z-20 text-xs">
                    <button
                      type="button"
                      onClick={handleNewFile}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2 cursor-pointer"
                    >
                      <FilePlus className="w-3.5 h-3.5 text-blue-600" />
                      New empty file
                    </button>
                    <button
                      type="button"
                      onClick={handleNewFolder}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2 cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                      New directory
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => go("/terminal")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:text-blue-700 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
            >
              <Terminal className="w-3.5 h-3.5 text-slate-600" />
              Terminal
            </button>

            <button
              type="button"
              disabled={busy || needPassword}
              onClick={() => loadDir(homeDir)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:text-blue-700 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <HardDrive className="w-3.5 h-3.5 text-slate-600" />
              web/
            </button>

            {checkedNames.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete ({checkedNames.length})
              </button>
            )}

            <div className="flex-1" />

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={showHidden}
                onChange={(e) => setShowHidden(e.target.checked)}
                className="rounded border-slate-300 accent-blue-600"
              />
              Hidden
            </label>

            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                  viewMode === "grid"
                    ? "bg-blue-600 text-white"
                    : "text-slate-500 hover:text-blue-600"
                }`}
                title="Grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                  viewMode === "list"
                    ? "bg-blue-600 text-white"
                    : "text-slate-500 hover:text-blue-600"
                }`}
                title="List view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Content Area: List Table or Grid */}
          {viewMode === "list" ? (
            <div className="overflow-x-auto min-h-[380px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="pl-4 pr-2 py-2.5 w-9">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={toggleAll}
                        className="rounded border-slate-300 accent-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2.5">File Name</th>
                    <th className="px-3 py-2.5 w-36">PMSN/Owner</th>
                    <th className="px-3 py-2.5 w-28">Size</th>
                    <th className="px-3 py-2.5 w-44">Modified Time</th>
                    <th className="px-4 py-2.5 w-44 text-right">Operation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-16 text-center text-slate-400 text-xs">
                        {busy ? "Memuat isi folder..." : "Folder ini kosong."}
                      </td>
                    </tr>
                  ) : (
                    visibleEntries.map((entry) => {
                      const isProtected = isProtectedEntry(currentPath, homeDir, entry);
                      const isChecked = !isProtected && checkedNames.includes(entry.name);
                      return (
                        <tr
                          key={entry.name}
                          className={`group transition-colors ${
                            isChecked ? "bg-blue-50/70" : "hover:bg-blue-50/40"
                          }`}
                        >
                          <td className="pl-4 pr-2 py-2.5">
                            {isProtected ? (
                              <Lock
                                className="w-3.5 h-3.5 text-slate-400"
                                aria-label="Folder dilindungi"
                              />
                            ) : (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleOne(entry.name)}
                                className="rounded border-slate-300 accent-blue-600 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (entry.type === "dir") {
                                  loadDir(joinPath(currentPath, entry.name));
                                } else {
                                  handleOpenEditor(entry);
                                }
                              }}
                              className="flex items-center gap-2.5 font-medium text-slate-800 hover:text-blue-600 cursor-pointer text-left"
                            >
                              {entry.type === "dir" ? (
                                <Folder className="w-4 h-4 text-amber-400 fill-amber-300/80 shrink-0" />
                              ) : isArchive(entry.name) ? (
                                <Archive className="w-4 h-4 text-purple-600 shrink-0" />
                              ) : isCodeFile(entry.name) ? (
                                <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                              ) : (
                                <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span className="truncate max-w-[360px]">{entry.name}</span>
                            </button>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                            {entry.permissions || "755"} / {user.username}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {entry.type === "dir" ? (
                              <span className="text-blue-600 font-medium">Directory</span>
                            ) : (
                              formatSize(entry.size, entry.type)
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 font-mono text-[11px]">
                            {formatDate(entry.mtime)}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 text-[11px]">
                              {entry.type === "file" && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditor(entry)}
                                  className="text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                              {entry.type === "file" && (
                                <button
                                  type="button"
                                  onClick={() => handleDownload(entry)}
                                  className="text-slate-600 hover:text-blue-700 font-medium cursor-pointer"
                                >
                                  Download
                                </button>
                              )}
                              {isArchive(entry.name) && (
                                <button
                                  type="button"
                                  onClick={() => handleExtract(entry)}
                                  className="text-purple-600 hover:text-purple-800 font-medium cursor-pointer"
                                >
                                  Extract
                                </button>
                              )}
                              {isProtected ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium">
                                  <Lock className="w-3 h-3" />
                                  Protected
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRename(entry)}
                                    className="text-slate-600 hover:text-blue-700 font-medium cursor-pointer"
                                  >
                                    Rename
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(entry)}
                                    className="text-red-500 hover:text-red-700 font-medium cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 min-h-[380px]">
              {visibleEntries.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  {busy ? "Memuat isi folder..." : "Folder ini kosong."}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                  {visibleEntries.map((entry) => {
                    const isChecked = checkedNames.includes(entry.name);
                    return (
                      <div
                        key={entry.name}
                        onClick={() => toggleOne(entry.name)}
                        onDoubleClick={() => {
                          if (entry.type === "dir") {
                            loadDir(joinPath(currentPath, entry.name));
                          } else {
                            handleOpenEditor(entry);
                          }
                        }}
                        className={`p-3 rounded-xl border text-center cursor-pointer transition-all select-none ${
                          isChecked
                            ? "border-blue-500 bg-blue-50"
                            : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex justify-center mb-2">
                          {entry.type === "dir" ? (
                            <Folder className="w-10 h-10 text-amber-400 fill-amber-300/70" />
                          ) : isArchive(entry.name) ? (
                            <Archive className="w-10 h-10 text-purple-600" />
                          ) : isCodeFile(entry.name) ? (
                            <FileCode2 className="w-10 h-10 text-blue-600" />
                          ) : (
                            <FileIcon className="w-10 h-10 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-slate-700 truncate">
                          {entry.name}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {entry.type === "dir" ? "Folder" : formatSize(entry.size, entry.type)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Bottom Status Bar */}
          <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div>
              Total <strong className="text-slate-700">{dirCount}</strong> directories,{" "}
              <strong className="text-slate-700">{fileCount}</strong> files
              {checkedNames.length > 0 && (
                <span className="ml-2 text-blue-600 font-medium">
                  ({checkedNames.length} selected)
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span>{currentPath || homeDir}</span>
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                Total {visibleEntries.length}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Built-in Code Editor Modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl flex flex-col max-h-[90vh] overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-blue-400" />
                  {editor.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate font-mono">{editor.path}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingEditor}
                  onClick={handleSaveEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEditor ? "Menyimpan..." : "Save Changes"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  className="p-1.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <textarea
              value={editor.content}
              onChange={(e) => setEditor({ ...editor, content: e.target.value })}
              spellCheck={false}
              className="flex-1 min-h-[420px] p-4 font-mono text-xs sm:text-sm bg-[#0f172a] text-slate-100 focus:outline-none resize-none leading-relaxed"
            />
          </div>
        </div>
      )}
    </PanelShell>
  );
}
