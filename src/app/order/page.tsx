"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Globe,
  HardDrive,
  Lock,
  MessageCircle,
  Search,
  Server,
  ShieldCheck,
  User,
  XCircle,
} from "lucide-react";

interface DomainCheckItem {
  name: string;
  available: boolean;
  isPremium?: boolean;
  sellPriceIdr: number | null;
}

interface OrderSuccess {
  id: string;
  domain: string;
  packageName: string;
  domainSellIdr: number;
  packagePriceIdr: number;
  totalPriceIdr: number;
  username: string;
  paymentUrl?: string | null;
}

const HOSTING_PACKAGES = [
  {
    id: "lite",
    name: "Litespeed Hosting - Lite",
    storage: "3 GB SSD",
    priceIdr: 10000,
    desc: "Cocok untuk portofolio & landing page",
  },
  {
    id: "starter",
    name: "Litespeed Hosting - Starter",
    storage: "5 GB SSD",
    priceIdr: 20000,
    desc: "Ideal untuk website sekolah & UMKM",
  },
  {
    id: "developer",
    name: "Litespeed Hosting - Developer",
    storage: "15 GB SSD",
    priceIdr: 40000,
    desc: "Pas untuk Laravel & multi-project",
    popular: true,
  },
  {
    id: "professional",
    name: "Litespeed Hosting - Professional",
    storage: "25 GB SSD",
    priceIdr: 80000,
    desc: "Untuk toko online & web instansi",
  },
  {
    id: "expert",
    name: "Litespeed Hosting - Expert",
    storage: "50 GB SSD",
    priceIdr: 150000,
    desc: "Kapasitas besar untuk banyak aplikasi",
  },
] as const;

function formatRp(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export default function PublicOrderPage() {
  // Step 1: Domain search
  const [query, setQuery] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [results, setResults] = useState<DomainCheckItem[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<DomainCheckItem | null>(null);

  // Step 2: Mode (Domain + Hosting vs Domain Saja) & Package
  const [orderMode, setOrderMode] = useState<"bundle" | "domain_only">("bundle");
  const [packageId, setPackageId] = useState<string>("developer");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    if (mode === "domain" || mode === "domain_only") {
      setOrderMode("domain_only");
    }
    const pkg = params.get("pkg");
    if (pkg && HOSTING_PACKAGES.some((p) => p.id === pkg)) {
      setPackageId(pkg);
    }
  }, []);

  // Step 3: Account & WHOIS details
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState("");
  const [postalCode, setPostalCode] = useState("");

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [createdOrder, setCreatedOrder] = useState<OrderSuccess | null>(null);

  const selectedPkg = useMemo(
    () => HOSTING_PACKAGES.find((p) => p.id === packageId) ?? HOSTING_PACKAGES[0],
    [packageId]
  );

  const isDomainOnly = orderMode === "domain_only";
  const totalPriceIdr =
    (selectedDomain?.sellPriceIdr ?? 0) + (isDomainOnly ? 0 : selectedPkg.priceIdr);

  async function handleCheckDomain(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setCheckError("");
    setChecking(true);
    setResults([]);
    setSelectedDomain(null);
    try {
      const res = await fetch("/api/public/check-domain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckError(data.error || "Gagal mengecek domain.");
        return;
      }
      const list: DomainCheckItem[] = data.results || [];
      setResults(list);
      const firstAvail = list.find((r) => r.available && r.sellPriceIdr !== null);
      if (firstAvail) setSelectedDomain(firstAvail);
    } catch {
      setCheckError("Terjadi gangguan jaringan saat mengecek domain.");
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    if (!selectedDomain || !selectedDomain.available) {
      setSubmitError("Silakan cek dan pilih domain yang tersedia terlebih dahulu.");
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError("Password dan Konfirmasi Password tidak sama.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: orderMode,
          domain: selectedDomain.name,
          packageId: isDomainOnly ? undefined : selectedPkg.id,
          username: username.trim().toLowerCase(),
          password,
          email: email.trim(),
          fullName: fullName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          state: province.trim() || city.trim(),
          postalCode: postalCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Gagal mengirim pesanan.");
        return;
      }
      setCreatedOrder(data.order);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setSubmitError("Terjadi gangguan jaringan saat mengirim pesanan.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-800">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="https://cloudcomputingif23.my.id" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <div className="font-extrabold text-slate-900 text-sm">Cloud IF23</div>
              <div className="text-[11px] text-slate-500 font-medium">Order Domain &amp; Hosting</div>
            </div>
          </Link>
          <div className="flex items-center gap-2.5">
            <Link
              href="https://cloudcomputingif23.my.id"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-blue-600 hover:bg-blue-50"
            >
              Beranda
            </Link>
            <a
              href="https://panel.cloudcomputingif23.my.id/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Lock className="w-3.5 h-3.5" />
              Login Panel
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {createdOrder ? (
          <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Pesanan Berhasil Dibuat!
            </h1>
            <p className="text-sm text-slate-600 mt-1.5">
              Simpan Kode Order di bawah ini dan lakukan pembayaran sesuai total tagihan. Setelah pembayaran dikonfirmasi admin, domain &amp; akun hosting Anda akan diaktifkan otomatis.
            </p>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Kode Order</span>
                <span className="font-mono font-bold text-slate-900">{createdOrder.id}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Domain (1 Tahun)</span>
                <span className="font-bold text-blue-600">{createdOrder.domain}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Paket Hosting</span>
                <span className="font-semibold text-slate-800">{createdOrder.packageName}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Username Panel</span>
                <span className="font-mono font-semibold text-slate-800">{createdOrder.username}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between gap-3 text-base">
                <span className="font-bold text-slate-800">Total Tagihan</span>
                <span className="font-extrabold text-blue-600">
                  {formatRp(createdOrder.totalPriceIdr)}
                </span>
              </div>
            </div>

            <div className="mt-5 p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed">
              <strong>Langkah selanjutnya:</strong> Hubungi admin Cloud IF23 dengan menyebutkan Kode Order{" "}
              <code className="font-bold">{createdOrder.id}</code> untuk proses pembayaran &amp; aktivasi. Setelah aktif, Anda dapat langsung login di{" "}
              <a href="https://panel.cloudcomputingif23.my.id/login" className="underline font-semibold">
                panel.cloudcomputingif23.my.id/login
              </a>{" "}
              menggunakan username <code className="font-bold">{createdOrder.username}</code> dan password yang tadi Anda buat.
              <div className="mt-3 flex flex-wrap gap-2.5">
                {createdOrder.paymentUrl && (
                  <a
                    href={createdOrder.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Bayar Otomatis (QRIS / VA / E-Wallet)
                  </a>
                )}
                <a
                  href={`https://wa.me/6289650011916?text=${encodeURIComponent(
                    `Halo Admin Cloud IF23, saya sudah membuat pesanan dengan detail:\n\n` +
                    `Kode Order: ${createdOrder.id}\n` +
                    `Domain: ${createdOrder.domain}\n` +
                    `Paket: ${createdOrder.packageName}\n` +
                    `Username Panel: ${createdOrder.username}\n` +
                    `Total Tagihan: ${formatRp(createdOrder.totalPriceIdr)}\n\n` +
                    `Mohon info pembayaran & aktivasi. Terima kasih!`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-xs transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Hubungi Admin via WhatsApp (089650011916)
                </a>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  setCreatedOrder(null);
                  setSelectedDomain(null);
                  setResults([]);
                  setQuery("");
                  setPassword("");
                  setConfirmPassword("");
                }}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Buat Pesanan Lain
              </button>
              <a
                href="https://panel.cloudcomputingif23.my.id/login"
                className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                Ke Halaman Login
              </a>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Pesan Domain &amp; Hosting
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Cek ketersediaan domain, pilih paket hosting Cloud IF23, dan isi data akun Anda dalam satu langkah.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left 2 Columns */}
              <div className="lg:col-span-2 space-y-6">
                {/* Step 1: Domain */}
                <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                  <div className="flex items-center gap-2.5 mb-4">
                    <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <Globe className="w-4.5 h-4.5 text-blue-600" />
                      Cari &amp; Pilih Domain
                    </h2>
                  </div>

                  <form onSubmit={handleCheckDomain} className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Contoh: tokokamu atau tokokamu.my.id"
                        className="w-full h-11 pl-10 pr-3 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={checking}
                      className="h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {checking ? "Mengecek..." : "Cek Domain"}
                    </button>
                  </form>

                  <p className="text-[11px] text-slate-500 mt-2">
                    Ekstensi tersedia: <code>.my.id</code>, <code>.id</code>, <code>.web.id</code>, <code>.biz.id</code>, <code>.com</code>.
                  </p>

                  {checkError && (
                    <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {checkError}
                    </div>
                  )}

                  {results.length > 0 && (
                    <div className="mt-4 divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {results.map((r) => {
                        const isSelected = selectedDomain?.name === r.name;
                        const selectable = r.available && r.sellPriceIdr !== null;
                        return (
                          <div
                            key={r.name}
                            onClick={() => selectable && setSelectedDomain(r)}
                            className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition ${isSelected
                              ? "bg-blue-50/80"
                              : selectable
                                ? "bg-white hover:bg-slate-50 cursor-pointer"
                                : "bg-slate-50/60 opacity-75"
                              }`}
                          >
                            <div className="flex items-center gap-2.5">
                              {selectable ? (
                                <CheckCircle2
                                  className={`w-4.5 h-4.5 shrink-0 ${isSelected ? "text-blue-600" : "text-emerald-600"
                                    }`}
                                />
                              ) : (
                                <XCircle className="w-4.5 h-4.5 text-red-500 shrink-0" />
                              )}
                              <div>
                                <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                                  {r.name}
                                  {r.isPremium && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 text-amber-800">
                                      Premium
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {selectable ? "Tersedia untuk didaftarkan" : "Sudah terdaftar"}
                                </div>
                              </div>
                            </div>

                            {selectable && (
                              <div className="flex items-center gap-3">
                                <div className="text-right">
                                  <div className="text-sm font-extrabold text-blue-600">
                                    {formatRp(r.sellPriceIdr)}
                                  </div>
                                  <div className="text-[11px] text-slate-500">/tahun</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDomain(r);
                                  }}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${isSelected
                                    ? "bg-blue-600 text-white"
                                    : "border border-blue-200 text-blue-600 hover:bg-blue-50"
                                    }`}
                                >
                                  {isSelected ? "Dipilih" : "Pilih"}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Step 2: Mode & Hosting Package */}
                <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                        2
                      </span>
                      <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                        <Server className="w-4.5 h-4.5 text-blue-600" />
                        Pilih Jenis Pembelian
                      </h2>
                    </div>

                    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setOrderMode("bundle")}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                          !isDomainOnly
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 hover:text-blue-600"
                        }`}
                      >
                        Domain + Hosting
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderMode("domain_only")}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                          isDomainOnly
                            ? "bg-blue-600 text-white shadow-xs"
                            : "text-slate-600 hover:text-blue-600"
                        }`}
                      >
                        Domain Saja
                      </button>
                    </div>
                  </div>

                  {isDomainOnly ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-blue-900 leading-relaxed">
                      <div className="font-bold text-sm text-blue-800 flex items-center gap-1.5 mb-1">
                        <Globe className="w-4 h-4 text-blue-600" />
                        Registrasi Domain Saja (Tanpa Paket Hosting)
                      </div>
                      Anda hanya membayar biaya registrasi domain 1 tahun. Domain otomatis menggunakan{" "}
                      <strong>nameserver default Cloudflare</strong> sehingga mudah diarahkan ke server mana pun.
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {HOSTING_PACKAGES.map((pkg) => {
                      const active = packageId === pkg.id;
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setPackageId(pkg.id)}
                          className={`text-left p-4 rounded-xl border transition cursor-pointer relative ${active
                            ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20"
                            : "border-slate-200 bg-white hover:border-blue-300"
                            }`}
                        >
                          {"popular" in pkg && pkg.popular && (
                            <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                              Populer
                            </span>
                          )}
                          <div className="font-bold text-sm text-slate-900 pr-16">
                            {pkg.name.replace("Litespeed Hosting - ", "")}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 mt-1">
                            <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                            {pkg.storage} Storage
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">{pkg.desc}</div>
                          <div className="text-base font-extrabold text-blue-600 mt-2.5">
                            {formatRp(pkg.priceIdr)}
                            <span className="text-xs font-normal text-slate-500"> /bln</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  )}
                </section>

                {/* Step 3: Form Data */}
                <form
                  id="order-form"
                  onSubmit={handleSubmitOrder}
                  className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs"
                >
                  <div className="flex items-center gap-2.5 mb-4">
                    <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                      3
                    </span>
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <User className="w-4.5 h-4.5 text-blue-600" />
                      {isDomainOnly
                        ? "Data Akun Domain & Pemilik"
                        : "Data Akun Panel & Pemilik Domain"}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          {isDomainOnly ? "Username Akun Domain *" : "Username Panel *"}
                        </label>
                        <span className="text-[11px] text-slate-400">{username.length}/16</span>
                      </div>
                      <input
                        type="text"
                        required
                        maxLength={16}
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                        }
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                        placeholder="Minimal 4 karakter"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Diawali huruf kecil, 4–16 karakter (huruf, angka, _).
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Aktif *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {isDomainOnly ? "Password Akun Domain *" : "Password Panel *"}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Dienkripsi aman di server.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Konfirmasi Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi password"
                        className={`w-full h-10 px-3 text-sm rounded-lg border ${confirmPassword && confirmPassword !== password
                          ? "border-red-400 focus:border-red-500"
                          : confirmPassword && confirmPassword === password
                            ? "border-emerald-400 focus:border-emerald-500"
                            : "border-slate-300"
                          }`}
                      />
                      {confirmPassword && confirmPassword !== password && (
                        <p className="text-[11px] text-red-600 mt-1">
                          Password tidak sama.
                        </p>
                      )}
                      {confirmPassword && confirmPassword === password && (
                        <p className="text-[11px] text-emerald-600 mt-1">
                          Password cocok.
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Lengkap *
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        No. HP / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Kota *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Provinsi *
                      </label>
                      <input
                        type="text"
                        required
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                        className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                      />
                    </div>

                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Alamat Lengkap *
                        </label>
                        <input
                          type="text"
                          required
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Kode Pos *
                        </label>
                        <input
                          type="text"
                          required
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value.replace(/[^0-9]/g, ""))}
                          className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300"
                        />
                      </div>
                    </div>
                  </div>

                  {submitError && (
                    <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !selectedDomain}
                    className="lg:hidden mt-5 w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? "Mengirim Pesanan..."
                      : `Kirim Pesanan • ${formatRp(totalPriceIdr)}`}
                  </button>
                </form>
              </div>

              {/* Right Column: Sticky Summary */}
              <aside className="lg:sticky lg:top-24 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                <h2 className="text-sm font-bold text-slate-900 mb-4">Ringkasan Pesanan</h2>

                <div className="space-y-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-800">Domain (1 Tahun)</div>
                      <div className="text-xs text-slate-500">
                        {selectedDomain ? selectedDomain.name : "Belum dipilih"}
                      </div>
                    </div>
                    <div className="font-bold text-slate-900 shrink-0">
                      {selectedDomain ? formatRp(selectedDomain.sellPriceIdr) : "—"}
                    </div>
                  </div>

                  {!isDomainOnly && (
                  <div className="flex items-start justify-between gap-3 pt-3 border-t border-slate-100">
                    <div>
                      <div className="font-semibold text-slate-800">Paket Hosting</div>
                      <div className="text-xs text-slate-500">
                        {selectedPkg.name.replace("Litespeed Hosting - ", "")} ({selectedPkg.storage})
                      </div>
                    </div>
                    <div className="font-bold text-slate-900 shrink-0">
                      {formatRp(selectedPkg.priceIdr)}
                    </div>
                  </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
                    <div className="font-bold text-slate-900">Total Tagihan</div>
                    <div className="text-xl font-extrabold text-blue-600">
                      {formatRp(totalPriceIdr)}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  form="order-form"
                  disabled={submitting || !selectedDomain}
                  className="mt-5 w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Mengirim Pesanan..." : "Kirim Pesanan Sekarang"}
                </button>

                <div className="mt-4 flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Termasuk HTTPS SSL otomatis, DNS Cloudflare, Multi-PHP 8.2–8.4, MariaDB, dan auto-deploy Laravel.
                  </span>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
