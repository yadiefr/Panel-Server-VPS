"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowUp,
  ChevronRight,
  Download,
  Edit3,
  File as FileIcon,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  KeyRound,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import type { SessionUser } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface FileEntry {
  name: string;
  type: "dir" | "file" | "link";
  size: number;
  mtime: number;
  permissions: string;
}

function formatSize(bytes: number, type: FileEntry["type"]): string {
  if (type === "dir") return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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

export default function FilesPage() {
  const router = useRouter();
  const cachedMe = getCached<{ user: SessionUser; demoMode: boolean }>("me");
  const [user, setUser] = useState<SessionUser | null>(cachedMe?.user ?? null);
  const [demoMode, setDemoMode] = useState(cachedMe?.demoMode ?? false);
  const [loading, setLoading] = useState(!cachedMe);

  const [homeDir, setHomeDir] = useState(cachedMe?.user ? `/home/${cachedMe.user.username}` : "");
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [selected, setSelected] = useState<FileEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [needPassword, setNeedPassword] = useState(false);
  const [sshPassword, setSshPassword] = useState("");
  const [connecting, setConnecting] = useState(false);

  const [editor, setEditor] = useState<{ path: string; name: string; content: string } | null>(null);
  const [savingEditor, setSavingEditor] = useState(false);
  const [showFtpInfo, setShowFtpInfo] = useState(false);
  const [showHidden, setShowHidden] = useState(true);

  const uploadInputRef = useRef<HTMLInputElement>(null);

  async function loadDir(targetPath?: string) {
    setBusy(true);
    setMessage(null);
    setSelected(null);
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
        setMessage({ type: "err", text: data.error || "Masukkan password akun hosting untuk membuka File Manager." });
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

        let initialDir = `/home/${data.user.username}`;
        if (domRes.ok) {
          const domData = await domRes.json();
          const firstDomain = domData.domains?.[0]?.domain;
          if (firstDomain) {
            initialDir = `/home/${data.user.username}/web/${firstDomain}`;
          }
        }
        await loadDir(initialDir);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    loadDir(parent.startsWith(homeDir) ? parent : homeDir);
  }

  async function handleNewFolder() {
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

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-sm text-slate-600">
        Memuat...
      </div>
    );
  }

  const relativePath = currentPath.startsWith(homeDir)
    ? currentPath.slice(homeDir.length).replace(/^\/+/, "")
    : "";
  const crumbs = relativePath ? relativePath.split("/").filter(Boolean) : [];
  const visibleEntries = showHidden
    ? entries
    : entries.filter((e) => !e.name.startsWith("."));

  return (
    <PanelShell user={user} demoMode={demoMode}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-[#ff6c2c]" />
            File Manager
          </h1>
          <p className="text-sm text-slate-500">
            Kelola file website PHP, upload, edit kode, rename, hapus, dan ekstrak arsip ZIP langsung dari browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFtpInfo((v) => !v)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
        >
          {showFtpInfo ? "Tutup Info FTP/SFTP" : "Info Koneksi FTP/SFTP"}
        </button>
      </div>

      {needPassword && (
        <section className="mb-4 bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-1.5">
            <KeyRound className="w-4 h-4" />
            Verifikasi Sesi File Manager
          </div>
          <p className="text-xs text-amber-800 mb-3">
            Masukkan password akun hosting Anda agar File Manager terhubung aman dan terisolasi sebagai user <strong>{user.username}</strong>.
          </p>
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
              {connecting ? "Menghubungkan..." : "Buka File Manager"}
            </button>
          </form>
        </section>
      )}

      {message && (
        <div
          className={`mb-4 px-4 py-2.5 rounded-lg text-sm border flex items-center justify-between ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="ml-3 opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* cPanel-style File Manager Card */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Top Action Toolbar */}
        <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy || needPassword}
            onClick={handleNewFile}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:border-[#ff6c2c] hover:text-[#ff6c2c] text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" /> + File
          </button>
          <button
            type="button"
            disabled={busy || needPassword}
            onClick={handleNewFolder}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:border-[#ff6c2c] hover:text-[#ff6c2c] text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" /> + Folder
          </button>
          <button
            type="button"
            disabled={busy || needPassword}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Upload
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleUpload}
          />

          <div className="w-px h-5 bg-slate-300 mx-1 hidden sm:block" />

          <button
            type="button"
            disabled={busy || needPassword || !selected || selected.type !== "file"}
            onClick={() => selected && handleOpenEditor(selected)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            type="button"
            disabled={busy || needPassword || !selected || selected.type !== "file"}
            onClick={() => selected && handleDownload(selected)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Download
          </button>
          <button
            type="button"
            disabled={busy || needPassword || !selected}
            onClick={() => selected && handleRename(selected)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Rename
          </button>
          <button
            type="button"
            disabled={busy || needPassword || !selected || !isArchive(selected.name)}
            onClick={() => selected && handleExtract(selected)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" /> Extract
          </button>
          <button
            type="button"
            disabled={busy || needPassword || !selected}
            onClick={() => selected && handleDelete(selected)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-red-200 hover:bg-red-50 text-xs font-medium text-red-600 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>

          <div className="flex-1" />

          <label className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(e) => setShowHidden(e.target.checked)}
              className="rounded border-slate-300 accent-[#ff6c2c]"
            />
            Hidden files
          </label>
          <button
            type="button"
            disabled={busy || needPassword || currentPath === homeDir}
            onClick={goUp}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" /> Up
          </button>
          <button
            type="button"
            disabled={busy || needPassword}
            onClick={() => loadDir(currentPath || homeDir)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {/* Breadcrumb Path Bar */}
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-1 text-xs overflow-x-auto">
          <button
            type="button"
            onClick={() => loadDir(homeDir)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 text-slate-700 font-semibold shrink-0 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 text-[#ff6c2c]" />
            {homeDir || "~"}
          </button>
          {crumbs.map((seg, idx) => {
            const target = `${homeDir}/${crumbs.slice(0, idx + 1).join("/")}`;
            return (
              <div key={target} className="flex items-center gap-1 shrink-0">
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => loadDir(target)}
                  className="px-2 py-1 rounded hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
                >
                  {seg}
                </button>
              </div>
            );
          })}
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => loadDir(`${homeDir}/web`)}
            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium shrink-0 cursor-pointer"
          >
            Ke folder web/
          </button>
        </div>

        {/* File Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5 w-28">Size</th>
                <th className="px-4 py-2.5 w-44">Last Modified</th>
                <th className="px-4 py-2.5 w-24">Perms</th>
                <th className="px-4 py-2.5 w-36 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500 text-sm">
                    {busy ? "Memuat isi folder..." : "Folder ini kosong."}
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry) => {
                  const isSel = selected?.name === entry.name;
                  return (
                    <tr
                      key={entry.name}
                      onClick={() => setSelected(entry)}
                      onDoubleClick={() => {
                        if (entry.type === "dir") {
                          loadDir(joinPath(currentPath, entry.name));
                        } else {
                          handleOpenEditor(entry);
                        }
                      }}
                      className={`cursor-pointer select-none ${
                        isSel ? "bg-[#ff6c2c]/10" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-4 py-2 flex items-center gap-2.5 font-medium text-slate-800">
                        {entry.type === "dir" ? (
                          <Folder className="w-4 h-4 text-amber-500 fill-amber-400/30 shrink-0" />
                        ) : isArchive(entry.name) ? (
                          <Archive className="w-4 h-4 text-purple-600 shrink-0" />
                        ) : isCodeFile(entry.name) ? (
                          <FileCode2 className="w-4 h-4 text-sky-600 shrink-0" />
                        ) : (
                          <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate">{entry.name}</span>
                      </td>
                      <td className="px-4 py-2 text-xs text-slate-600">
                        {formatSize(entry.size, entry.type)}
                      </td>
                      <td className="px-4 py-2 text-xs text-slate-600">
                        {formatDate(entry.mtime)}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-slate-500">
                        {entry.permissions}
                      </td>
                      <td className="px-4 py-2 text-right space-x-1 whitespace-nowrap">
                        {entry.type === "file" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditor(entry);
                            }}
                            className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {entry.type === "file" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDownload(entry);
                            }}
                            className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                            title="Download"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isArchive(entry.name) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleExtract(entry);
                            }}
                            className="p-1 rounded hover:bg-purple-100 text-purple-700 cursor-pointer"
                            title="Extract"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(entry);
                          }}
                          className="p-1 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Collapsible FTP/SFTP Info */}
      {showFtpInfo && (
        <section id="ftp" className="mt-4 bg-white rounded-xl border border-slate-200 p-4 shadow-xs text-sm">
          <div className="font-bold text-slate-800 mb-2">Koneksi SFTP / FTP (FileZilla / WinSCP / VS Code)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Host</span>
              <code className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold">
                {process.env.NEXT_PUBLIC_PANEL_DOMAIN || "panel.cloudcomputingif23.my.id"}
              </code>
            </div>
            <div>
              <span className="text-slate-500 block">Username</span>
              <code className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold">{user.username}</code>
            </div>
            <div>
              <span className="text-slate-500 block">Protokol / Port</span>
              <span className="font-medium text-slate-800">FTP (21) / SFTP (22)</span>
            </div>
            <div>
              <span className="text-slate-500 block">Folder Website</span>
              <code className="bg-slate-100 px-1.5 py-0.5 rounded">/home/{user.username}/web/&lt;domain&gt;/public_html</code>
            </div>
          </div>
        </section>
      )}

      {/* Built-in Code Editor Modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-4xl flex flex-col max-h-[90vh] overflow-hidden">
            <div className="px-4 py-3 bg-[#1b2434] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{editor.name}</div>
                <div className="text-[11px] text-slate-400 truncate font-mono">{editor.path}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingEditor}
                  onClick={handleSaveEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff6c2c] hover:bg-[#e85a1c] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
