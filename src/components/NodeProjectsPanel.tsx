"use client";

import { useEffect, useState } from "react";
import {
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Server,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";

interface NodeProjectItem {
  id: string;
  owner: string;
  name: string;
  domain: string;
  cwd: string;
  startCmd: string;
  port: number;
  envText: string;
  pid: number | null;
  status: "running" | "stopped";
  createdAt: string;
  startedAt: string | null;
}

interface DomainOption {
  domain: string;
  documentRoot: string;
}

export default function NodeProjectsPanel({
  searchQuery = "",
  domains = [],
}: {
  searchQuery?: string;
  domains?: DomainOption[];
}) {
  const [projects, setProjects] = useState<NodeProjectItem[]>([]);
  const [nodeVersion, setNodeVersion] = useState("");
  const [defaultWebRoot, setDefaultWebRoot] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [cwd, setCwd] = useState("");
  const [startCmd, setStartCmd] = useState("npm start");
  const [port, setPort] = useState("3005");
  const [envText, setEnvText] = useState("");
  const [creating, setCreating] = useState(false);

  const [logModal, setLogModal] = useState<{ name: string; content: string } | null>(null);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  async function loadProjects() {
    setLoading(true);
    try {
      const res = await fetch("/api/node");
      if (!res.ok) return;
      const data = await res.json();
      setProjects(data.projects || []);
      setNodeVersion(data.nodeVersion || "");
      setDefaultWebRoot(data.defaultWebRoot || "");
      setCwd((prev) => prev || data.defaultWebRoot || "");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProjects();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setMessage(null);
    try {
      const res = await fetch("/api/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name,
          domain,
          cwd,
          startCmd,
          port: Number(port),
          envText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Gagal menambah proyek Node.js." });
        return;
      }
      setShowAdd(false);
      setName("");
      setDomain("");
      setStartCmd("npm start");
      setPort(String(Number(port) + 1));
      setEnvText("");
      if (data.cloudflare?.configured && data.cloudflare?.ok) {
        setMessage({
          type: "ok",
          text: `Proyek "${data.project.name}" ditambahkan & domain ${data.project.domain} otomatis terhubung ke Cloudflare Tunnel (port ${data.project.port}).`,
        });
      } else if (data.cloudflare?.warning) {
        setMessage({
          type: "ok",
          text: `Proyek "${data.project.name}" ditambahkan. Catatan Cloudflare: ${data.cloudflare.warning}`,
        });
      } else {
        setMessage({
          type: "ok",
          text: `Proyek "${data.project.name}" berhasil ditambahkan.`,
        });
      }
      await loadProjects();
    } finally {
      setCreating(false);
    }
  }

  async function runAction(id: string, action: "start" | "stop" | "restart" | "delete", projName: string) {
    if (action === "delete" && !confirm(`Hapus proyek Node.js "${projName}"?`)) return;
    setBusyId(id);
    setMessage(null);
    try {
      const res = await fetch("/api/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || `Gagal menjalankan ${action}.` });
        return;
      }
      setMessage({
        type: "ok",
        text:
          action === "delete"
            ? `Proyek "${projName}" dihapus.`
            : `Proyek "${projName}" berhasil di-${action}.`,
      });
      await loadProjects();
    } finally {
      setBusyId(null);
    }
  }

  async function openLogs(id: string, projName: string) {
    setActiveLogId(id);
    setLoadingLogs(true);
    setLogModal({ name: projName, content: "Memuat output..." });
    try {
      const res = await fetch("/api/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logs", id }),
      });
      const data = await res.json();
      setLogModal({
        name: projName,
        content: res.ok ? data.logs : data.error || "Gagal memuat output.",
      });
    } finally {
      setLoadingLogs(false);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const filtered = projects.filter((p) =>
    q
      ? p.name.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        String(p.port).includes(q)
      : true
  );

  return (
    <div>
      {message && (
        <div
          className={`mx-4 mt-3 px-3.5 py-2 rounded-lg text-xs border flex items-center justify-between ${
            message.type === "ok"
              ? "bg-blue-50 border-blue-200 text-blue-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="ml-3 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Node Project
          </button>
          <button
            type="button"
            onClick={loadProjects}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
          <Server className="w-3.5 h-3.5" />
          Node.js {nodeVersion || "v22"}
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <th className="py-3 px-4">Project</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Port</th>
              <th className="py-3 px-4">Start Command</th>
              <th className="py-3 px-4">Directory</th>
              <th className="py-3 px-4 text-right">Operate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {loading && filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  Memuat proyek Node.js...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  Belum ada proyek Node.js. Klik{" "}
                  <strong className="text-blue-600">Add Node Project</strong> untuk mulai menjalankan aplikasi Node.js/Next.js/Express.
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const running = p.status === "running";
                const busy = busyId === p.id;
                return (
                  <tr key={p.id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{p.name}</div>
                      {p.domain && (
                        <div className="text-[11px] text-blue-600">{p.domain}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                          running
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            running ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {running ? `Running (PID ${p.pid})` : "Stopped"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{p.port}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {p.startCmd}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 max-w-[220px] truncate">
                      {p.cwd}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {running ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runAction(p.id, "stop", p.name)}
                            className="px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                          >
                            <Square className="w-3 h-3" />
                            Stop
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => runAction(p.id, "start", p.name)}
                            className="px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            Start
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(p.id, "restart", p.name)}
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" />
                          Restart
                        </button>
                        <button
                          type="button"
                          onClick={() => openLogs(p.id, p.name)}
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Terminal className="w-3 h-3" />
                          Output
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(p.id, "delete", p.name)}
                          className="px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add Project Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Add Node.js Project</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Project Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="mis. api-backend"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Port * (3001–65535)
                  </label>
                  <input
                    type="number"
                    required
                    min={3001}
                    max={65535}
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Working Directory *
                </label>
                <input
                  type="text"
                  required
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                  placeholder={defaultWebRoot || "/home/user/web/domain/public_html"}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Start Command *
                  </label>
                  <input
                    type="text"
                    required
                    value={startCmd}
                    onChange={(e) => setStartCmd(e.target.value)}
                    placeholder="npm start / node server.js"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Domain Terdaftar (opsional)
                  </label>
                  <select
                    value={domain}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDomain(val);
                      const matched = domains.find((d) => d.domain === val);
                      if (matched?.documentRoot) {
                        setCwd(matched.documentRoot);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">— Tanpa domain (lokal) —</option>
                    {domains.map((d) => (
                      <option key={d.domain} value={d.domain}>
                        {d.domain}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Environment Variables (opsional, satu `KEY=VALUE` per baris)
                </label>
                <textarea
                  rows={3}
                  value={envText}
                  onChange={(e) => setEnvText(e.target.value)}
                  placeholder={"NODE_ENV=production\nAPI_KEY=..."}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {creating ? "Menyimpan..." : "Simpan Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Output Viewer Modal */}
      {logModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="font-semibold text-xs truncate">
                Output — {logModal.name}
              </div>
              <div className="flex items-center gap-2">
                {activeLogId && (
                  <button
                    type="button"
                    onClick={() => openLogs(activeLogId, logModal.name)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingLogs ? "animate-spin" : ""}`} />
                    Refresh
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLogModal(null)}
                  className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="flex-1 min-h-[300px] overflow-auto p-4 bg-[#0f172a] text-slate-200 font-mono text-xs whitespace-pre-wrap">
              {logModal.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
