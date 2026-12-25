"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Clock,
  Code2,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  Server,
  ShieldCheck,
  Terminal,
  Upload,
  Users,
} from "lucide-react";
import PanelShell from "@/components/PanelShell";
import { useSpa } from "@/components/SpaContext";
import type { SessionUser, UserStats } from "@/lib/types";
import { getCached, setCached } from "@/lib/client-cache";

interface DashboardResponse {
  user: SessionUser;
  stats: UserStats;
  primaryDomain: string;
  demoMode: boolean;
  phpMyAdminUrl: string;
}

interface ToolItem {
  title: string;
  desc: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  external?: boolean;
  adminOnly?: boolean;
}

interface ToolCategory {
  name: string;
  items: ToolItem[];
}

function ProgressRow({
  label,
  used,
  limit,
  unit = "",
}: {
  label: string;
  used: number;
  limit: number;
  unit?: string;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 8;
  const barColor =
    limit > 0 && pct >= 85
      ? "bg-red-500"
      : limit > 0 && pct >= 65
      ? "bg-amber-500"
      : "bg-sky-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-500">
          {used}
          {unit} / {limit > 0 ? `${limit}${unit}` : "∞"}
        </span>
      </div>
      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const spa = useSpa();
  const router = useRouter();
  const [data, setData] = useState<DashboardResponse | null>(() =>
    getCached<DashboardResponse>("dashboard")
  );
  const [localSearch, setLocalSearch] = useState("");
  const search = spa?.search ?? localSearch;
  const setSearch = spa?.setSearch ?? setLocalSearch;
  const [loading, setLoading] = useState(() => !getCached("dashboard"));

  useEffect(() => {
    fetch("/api/dashboard")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return null;
        }
        return (await res.json()) as DashboardResponse;
      })
      .then((json) => {
        if (json) {
          setData(json);
          setCached("dashboard", json);
          setCached("me", { user: json.user, demoMode: json.demoMode });
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  const categories: ToolCategory[] = useMemo(() => {
    return [
      {
        name: "Developer Tools",
        items: [
          {
            title: "Terminal",
            desc: "Akses bash SSH terisolasi per akun",
            href: "/terminal",
            icon: Terminal,
          },
          {
            title: "Git™ Version Control",
            desc: "Git clone, pull, branch, & deploy repo",
            href: "/git",
            icon: GitBranch,
          },
        ],
      },
      {
        name: "Files",
        items: [
          {
            title: "File Manager",
            desc: "Kelola file web PHP & folder public_html",
            href: "/files",
            icon: FolderOpen,
          },
          {
            title: "FTP / SFTP Accounts",
            desc: "Panduan akses FileZilla & WinSCP",
            href: "/files#ftp",
            icon: Upload,
          },
          {
            title: "Backups",
            desc: "Buat & lihat arsip backup akun",
            href: "/backups",
            icon: Archive,
          },
        ],
      },
      {
        name: "Databases",
        items: [
          {
            title: "MariaDB Databases",
            desc: "Buat database & user aplikasi PHP",
            href: "/databases",
            icon: Database,
          },
          {
            title: "phpMyAdmin",
            desc: "Login SSO aman & kelola tabel SQL",
            href: "/databases",
            icon: ExternalLink,
          },
        ],
      },
      {
        name: "Domains",
        items: [
          {
            title: "Domains & Subdomains",
            desc: "Daftar domain aktif & document root",
            href: "/domains",
            icon: Globe,
          },
          {
            title: "MultiPHP Manager",
            desc: "Pilih PHP 8.2, 8.3, atau 8.4 per domain",
            href: "/domains",
            icon: Code2,
          },
          {
            title: "SSL / Cloudflare Status",
            desc: "Koneksi HTTPS aman via Cloudflare",
            href: "/domains",
            icon: ShieldCheck,
          },
        ],
      },
      {
        name: "Advanced",
        items: [
          {
            title: "Cron Jobs",
            desc: "Jadwalkan script PHP / artisan otomatis",
            href: "/cron",
            icon: Clock,
          },
          {
            title: "Error Logs",
            desc: "Pantau laravel.log & error web server",
            href: "/logs",
            icon: FileText,
          },
          {
            title: "Server Info",
            desc: "Nginx + PHP-FPM + MariaDB",
            href: "/files#server",
            icon: Server,
          },
        ],
      },
      {
        name: "Administration",
        items: [
          {
            title: "Kelola Akun Klien",
            desc: "Tambah & hapus user hosting klien",
            href: "/admin",
            icon: Users,
            adminOnly: true,
          },
        ],
      },
    ];
  }, []);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => {
          if (item.adminOnly && data?.user.role !== "admin") return false;
          if (!q) return true;
          return (
            item.title.toLowerCase().includes(q) ||
            item.desc.toLowerCase().includes(q) ||
            cat.name.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, search, data?.user.role]);

  if (loading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f1f5f9] text-slate-600 text-sm">
        Memuat panel hosting...
      </div>
    );
  }

  return (
    <PanelShell
      user={data.user}
      demoMode={data.demoMode}
      searchQuery={search}
      onSearchChange={setSearch}
    >
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-800">Tools</h1>
        <p className="text-sm text-slate-500">
          Selamat datang,{" "}
          <span className="font-semibold text-slate-700">
            {data.user.username}
          </span>
          . Kelola website PHP, domain, dan database Anda di satu tempat.
        </p>
      </div>

      {data.demoMode && (
        <div className="mb-5 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800 flex items-start gap-2.5">
          <Server className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
          <div>
            <strong>Mode Demo aktif:</strong> Data yang tampil adalah simulasi.
            Hubungkan kredensial API server di{" "}
            <code className="bg-amber-100 px-1 rounded">.env.local</code> untuk mengaktifkan mode produksi.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Main Categorized Tool Cards */}
        <div className="xl:col-span-8 space-y-5">
          {filteredCategories.map((cat) => (
            <section
              key={cat.name}
              className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
            >
              <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
                  {cat.name}
                </h2>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {cat.items.map((item) => {
                  const Icon = item.icon;
                  const cardContent = (
                    <div className="flex items-start gap-3 p-3 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 transition-all group h-full">
                      <div className="w-9 h-9 rounded-lg bg-[#1b2434]/5 group-hover:bg-[#ff6c2c]/10 flex items-center justify-center shrink-0 transition-colors">
                        <Icon className="w-4.5 h-4.5 text-[#1b2434] group-hover:text-[#ff6c2c] transition-colors" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-800 group-hover:text-[#ff6c2c] transition-colors flex items-center gap-1">
                          <span className="truncate">{item.title}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                  );

                  if (item.external) {
                    return (
                      <a
                        key={item.title}
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {cardContent}
                      </a>
                    );
                  }
                  return (
                    <Link
                      key={item.title}
                      href={item.href}
                      onClick={(e) => {
                        if (spa && !item.href.startsWith("http")) {
                          e.preventDefault();
                          const cleanPath = item.href.split("#")[0] || "/";
                          spa.navigate(cleanPath);
                        }
                      }}
                    >
                      {cardContent}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* Right Sidebar: cPanel-style General Info & Statistics */}
        <aside className="xl:col-span-4 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
                General Information
              </h2>
            </div>
            <div className="p-4 divide-y divide-slate-100 text-sm">
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Current User</span>
                <span className="font-semibold text-slate-800">
                  {data.stats.username}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Primary Domain</span>
                <span className="font-semibold text-sky-700 truncate">
                  {data.primaryDomain}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Package</span>
                <span className="font-medium text-slate-800">
                  {data.stats.package}
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Web Stack</span>
                <span className="font-medium text-slate-800">
                  Nginx + PHP-FPM
                </span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Home Directory</span>
                <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                  /home/{data.stats.username}
                </code>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-500">Gateway</span>
                <span className="font-medium text-emerald-700">
                  Cloudflare Tunnel
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
                Statistics
              </h2>
            </div>
            <div className="p-4 space-y-3.5">
              <ProgressRow
                label="Disk Usage"
                used={data.stats.diskUsedMb}
                limit={data.stats.diskQuotaMb}
                unit=" MB"
              />
              <ProgressRow
                label="Bandwidth"
                used={data.stats.bandwidthUsedMb}
                limit={data.stats.bandwidthQuotaMb}
                unit=" MB"
              />
              <ProgressRow
                label="Domains"
                used={data.stats.webDomains}
                limit={data.stats.webDomainsLimit}
              />
              <ProgressRow
                label="MariaDB Databases"
                used={data.stats.databases}
                limit={data.stats.databasesLimit}
              />
              <ProgressRow
                label="Cron Jobs"
                used={data.stats.cronJobs}
                limit={data.stats.cronJobsLimit}
              />
              <ProgressRow
                label="Backups"
                used={data.stats.backups}
                limit={data.stats.backupsLimit}
              />
            </div>
          </div>
        </aside>
      </div>
    </PanelShell>
  );
}
