"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Globe, Loader2, ShieldCheck, X } from "lucide-react";

interface NameserverModalProps {
  domain: string;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}

export default function NameserverModal({
  domain,
  onClose,
  onSaved,
}: NameserverModalProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [mode, setMode] = useState<"cloudflare" | "custom">("cloudflare");
  const [cfNs, setCfNs] = useState<string[]>([]);
  const [currentNs, setCurrentNs] = useState<string[]>([]);
  const [registrarManaged, setRegistrarManaged] = useState(false);
  const [registrarError, setRegistrarError] = useState<string | null>(null);

  const [ns1, setNs1] = useState("");
  const [ns2, setNs2] = useState("");
  const [ns3, setNs3] = useState("");
  const [ns4, setNs4] = useState("");

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/domains/nameservers?domain=${encodeURIComponent(domain)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Gagal memuat data nameserver.");
          return;
        }
        setCfNs(data.cloudflareNameservers || []);
        setCurrentNs(data.currentNameservers || []);
        setRegistrarManaged(Boolean(data.registrarManaged));
        setRegistrarError(data.registrarError || null);

        if (data.usingCloudflare) {
          setMode("cloudflare");
        } else {
          setMode("custom");
          const cur: string[] = data.currentNameservers || [];
          setNs1(cur[0] || "");
          setNs2(cur[1] || "");
          setNs3(cur[2] || "");
          setNs4(cur[3] || "");
        }
      })
      .catch(() => setError("Tidak dapat terhubung ke server."))
      .finally(() => setLoading(false));
  }, [domain]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    const payload =
      mode === "cloudflare"
        ? { domain, mode: "cloudflare" as const }
        : {
            domain,
            mode: "custom" as const,
            nameservers: [ns1, ns2, ns3, ns4].map((v) => v.trim()).filter(Boolean),
          };

    try {
      const res = await fetch("/api/domains/nameservers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan nameserver.");
        return;
      }
      setCurrentNs(data.nameservers || []);
      const okMsg =
        mode === "cloudflare"
          ? `Nameserver "${domain}" dikembalikan ke default Cloudflare.`
          : `Nameserver custom untuk "${domain}" berhasil diperbarui.`;
      setSuccess(okMsg);
      if (onSaved) onSaved(okMsg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-blue-600 shrink-0" />
            <h3 className="text-sm font-bold text-slate-800 truncate">
              Kelola Nameserver — {domain}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Memuat konfigurasi nameserver...
            </div>
          ) : (
            <>
              {error && (
                <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
                  {error}
                </div>
              )}
              {success && (
                <div className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              {!registrarManaged && (
                <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Domain Eksternal</div>
                    <div className="mt-0.5">
                      {registrarError ||
                        "Domain ini tidak terdaftar melalui reseller kami. Anda tetap bisa mengarahkan domain menggunakan nameserver Cloudflare di bawah pada registrar asal Anda."}
                    </div>
                  </div>
                </div>
              )}

              {/* Option 1: Default Cloudflare NS */}
              <label
                className={`block rounded-xl border p-3.5 cursor-pointer transition-colors ${
                  mode === "cloudflare"
                    ? "border-blue-500 bg-blue-50/50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="nsMode"
                    checked={mode === "cloudflare"}
                    onChange={() => setMode("cloudflare")}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                      Default Cloudflare Nameserver
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-semibold">
                        Default
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Direkomendasikan agar DNS otomatis, Cloudflare Tunnel, dan HTTPS/Edge SSL tetap berjalan otomatis.
                    </p>
                    {cfNs.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {cfNs.map((ns) => (
                          <code
                            key={ns}
                            className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700"
                          >
                            {ns}
                          </code>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </label>

              {/* Option 2: Custom NS */}
              <label
                className={`block rounded-xl border p-3.5 cursor-pointer transition-colors ${
                  mode === "custom"
                    ? "border-blue-500 bg-blue-50/50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="nsMode"
                    checked={mode === "custom"}
                    onChange={() => setMode("custom")}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-800">Custom Nameserver</div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Gunakan nameserver penyedia lain. Catatan: DNS & Tunnel otomatis Cloudflare tidak akan aktif selama memakai NS custom.
                    </p>
                  </div>
                </div>
              </label>

              {mode === "custom" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nameserver 1 *
                    </label>
                    <input
                      type="text"
                      required
                      value={ns1}
                      onChange={(e) => setNs1(e.target.value)}
                      placeholder="ns1.example.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nameserver 2 *
                    </label>
                    <input
                      type="text"
                      required
                      value={ns2}
                      onChange={(e) => setNs2(e.target.value)}
                      placeholder="ns2.example.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nameserver 3 (opsional)
                    </label>
                    <input
                      type="text"
                      value={ns3}
                      onChange={(e) => setNs3(e.target.value)}
                      placeholder="ns3.example.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nameserver 4 (opsional)
                    </label>
                    <input
                      type="text"
                      value={ns4}
                      onChange={(e) => setNs4(e.target.value)}
                      placeholder="ns4.example.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {currentNs.length > 0 && (
                <div className="pt-1 text-[11px] text-slate-500">
                  NS aktif saat ini:{" "}
                  <span className="font-mono text-slate-700">{currentNs.join(", ")}</span>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving || !registrarManaged}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Nameserver"}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
