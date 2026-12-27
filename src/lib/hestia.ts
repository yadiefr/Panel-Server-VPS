import fs from "fs";
import https from "https";
import type {
  BackupItem,
  ClientAccount,
  CronJobItem,
  DatabaseItem,
  UserStats,
  WebDomain,
} from "./types";

const localHttpsAgent = new https.Agent({
  rejectUnauthorized: false,
});

export function isDemoMode(): boolean {
  if (process.env.HESTIA_DEMO_MODE === "false") {
    return !(process.env.HESTIA_ACCESS_KEY && process.env.HESTIA_SECRET_KEY);
  }
  return true;
}

export const SUPPORTED_PHP_VERSIONS = ["8.2", "8.3", "8.4"] as const;

/* ===========================
   LIGHTWEIGHT IN-MEMORY CACHE
   =========================== */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 120_000; // 2 minutes (auto-invalidated on any write)
const globalForCache = globalThis as unknown as {
  __hostpanelCache?: Map<string, CacheEntry<unknown>>;
};

function getCache(): Map<string, CacheEntry<unknown>> {
  if (!globalForCache.__hostpanelCache) {
    globalForCache.__hostpanelCache = new Map();
  }
  return globalForCache.__hostpanelCache;
}

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const cache = getCache();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as T;
  }
  const value = await fn();
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

function invalidateUserCache(username: string): void {
  const cache = getCache();
  const prefix = `${username}:`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix) || key === "admin:users") {
      cache.delete(key);
    }
  }
}

const BACKEND_ERROR_MAP: Record<string, string> = {
  "1": "Parameter tidak lengkap.",
  "2": "Format data tidak valid.",
  "3": "Data tidak ditemukan di server.",
  "4": "Sudah terdaftar di server (di akun ini atau akun lain).",
  "5": "Akun atau objek sedang ditangguhkan (suspended).",
  "6": "Objek tidak sedang ditangguhkan.",
  "7": "Sedang digunakan dan tidak dapat diubah/dihapus.",
  "8": "Sudah mencapai batas kuota paket hosting.",
  "9": "Password tidak memenuhi syarat keamanan.",
  "10": "Akses ditolak.",
  "11": "Fitur sedang dinonaktifkan di server.",
  "12": "Gagal memproses konfigurasi server.",
  "13": "Kapasitas disk tidak mencukupi.",
  "14": "Beban server sedang tinggi, coba beberapa saat lagi.",
  "15": "Koneksi ke layanan server gagal.",
  "16": "Gagal memperbarui akun FTP.",
  "17": "Gagal memproses database.",
  "19": "Gagal memperbarui konfigurasi.",
  "20": "Gagal me-reload layanan web server.",
  "21": "Gagal memproses backup.",
};

function formatBackendError(action: string, rawCode: string): string {
  const code = rawCode.trim();
  const detail = BACKEND_ERROR_MAP[code];
  return detail
    ? `${action}: ${detail}`
    : `${action} (kode ${code}).`;
}

interface HestiaRawResponse {
  status: number;
  body: string;
}

async function callHestia(
  cmd: string,
  args: string[] = [],
  returnCode = false
): Promise<HestiaRawResponse> {
  const host = process.env.HESTIA_HOST || "127.0.0.1";
  const port = Number(process.env.HESTIA_PORT || 8083);
  const accessKey = process.env.HESTIA_ACCESS_KEY || "";
  const secretKey = process.env.HESTIA_SECRET_KEY || "";

  const params = new URLSearchParams();
  params.set("hash", `${accessKey}:${secretKey}`);
  params.set("returncode", returnCode ? "yes" : "no");
  params.set("cmd", cmd);
  args.forEach((arg, idx) => {
    params.set(`arg${idx + 1}`, arg);
  });

  const payload = params.toString();

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: host,
        port,
        path: "/api/",
        method: "POST",
        agent: localHttpsAgent,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(payload),
        },
        timeout: 60000,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode || 500, body: data });
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Server API timeout — silakan refresh halaman untuk cek status."));
    });
    req.write(payload);
    req.end();
  });
}

function parseJsonObject<T>(raw: string): Record<string, T> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
    return {};
  } catch {
    return {};
  }
}

function toMb(val: string | number | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function toLimit(val: string | number | undefined): number {
  if (val === "unlimited" || val === undefined || val === "") return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

/* ===========================
   IN-MEMORY DEMO DATA STORE
   =========================== */
interface DemoStore {
  users: Record<string, ClientAccount & { password: string }>;
  domains: Record<string, WebDomain[]>;
  databases: Record<string, DatabaseItem[]>;
  cronJobs: Record<string, CronJobItem[]>;
  backups: Record<string, BackupItem[]>;
}

const globalForDemo = globalThis as unknown as { __hostpanelDemo?: DemoStore };

function getDemoStore(): DemoStore {
  if (!globalForDemo.__hostpanelDemo) {
    globalForDemo.__hostpanelDemo = {
      users: {
        klien1: {
          username: "klien1",
          password: "password123",
          email: "owner@tokoklien.com",
          package: "default",
          webDomains: 2,
          databases: 1,
          diskUsedMb: 342,
          suspended: false,
          createdAt: "2026-12-20",
        },
        klien2: {
          username: "klien2",
          password: "password123",
          email: "admin@kliniksehat.id",
          package: "default",
          webDomains: 1,
          databases: 1,
          diskUsedMb: 128,
          suspended: false,
          createdAt: "2026-12-21",
        },
      },
      domains: {
        klien1: [
          {
            domain: "tokoklien.com",
            ip: "10.0.2.15",
            phpVersion: "8.3",
            ssl: true,
            diskMb: 280,
            bandwidthMb: 1450,
            documentRoot: "/home/klien1/web/tokoklien.com/public_html",
            suspended: false,
          },
          {
            domain: "blog.tokoklien.com",
            ip: "10.0.2.15",
            phpVersion: "8.2",
            ssl: true,
            diskMb: 62,
            bandwidthMb: 210,
            documentRoot: "/home/klien1/web/blog.tokoklien.com/public_html",
            suspended: false,
          },
        ],
        klien2: [
          {
            domain: "kliniksehat.id",
            ip: "10.0.2.15",
            phpVersion: "8.4",
            ssl: true,
            diskMb: 128,
            bandwidthMb: 430,
            documentRoot: "/home/klien2/web/kliniksehat.id/public_html",
            suspended: false,
          },
        ],
        admin: [
          {
            domain: process.env.NEXT_PUBLIC_PANEL_DOMAIN || "panel.domainanda.com",
            ip: "10.0.2.15",
            phpVersion: "8.3",
            ssl: true,
            diskMb: 120,
            bandwidthMb: 540,
            documentRoot: "/home/admin/web/panel.domainanda.com/public_html",
            suspended: false,
          },
        ],
      },
      databases: {
        klien1: [
          {
            database: "klien1_toko",
            dbUser: "klien1_tokouser",
            host: "localhost",
            type: "mysql",
            diskMb: 24,
            charset: "utf8mb4",
          },
        ],
        klien2: [
          {
            database: "klien2_klinik",
            dbUser: "klien2_app",
            host: "localhost",
            type: "mysql",
            diskMb: 14,
            charset: "utf8mb4",
          },
        ],
        admin: [],
      },
      cronJobs: {
        klien1: [
          {
            id: "1",
            minute: "0",
            hour: "2",
            day: "*",
            month: "*",
            wday: "*",
            command: "/usr/bin/php8.3 /home/klien1/web/tokoklien.com/public_html/artisan schedule:run",
            suspended: false,
          },
        ],
        klien2: [],
        admin: [],
      },
      backups: {
        klien1: [
          {
            filename: "klien1.2026-12-22_02-00-00.tar",
            sizeMb: 215,
            createdAt: "2026-12-22 02:00",
            type: "full",
          },
        ],
        klien2: [],
        admin: [],
      },
    };
  }
  return globalForDemo.__hostpanelDemo;
}

/* ===========================
   PUBLIC API FUNCTIONS
   =========================== */

export async function verifyClientCredentials(
  username: string,
  password: string
): Promise<boolean> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const u = store.users[username];
    return Boolean(u && u.password === password && !u.suspended);
  }
  const res = await callHestia("v-check-user-password", [username, password], true);
  return res.body.trim() === "0";
}

export async function getUserStats(username: string): Promise<UserStats> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const domains = store.domains[username] || [];
    const dbs = store.databases[username] || [];
    const crons = store.cronJobs[username] || [];
    const backups = store.backups[username] || [];
    const diskUsed = domains.reduce((sum, d) => sum + d.diskMb, 0) + dbs.reduce((sum, d) => sum + d.diskMb, 0);
    const bwUsed = domains.reduce((sum, d) => sum + d.bandwidthMb, 0);
    const u = store.users[username];
    return {
      username,
      email: u?.email || "admin@domainanda.com",
      package: u?.package || "default",
      diskUsedMb: diskUsed,
      diskQuotaMb: username === "admin" ? 0 : 2048,
      bandwidthUsedMb: bwUsed,
      bandwidthQuotaMb: username === "admin" ? 0 : 20480,
      webDomains: domains.length,
      webDomainsLimit: username === "admin" ? 0 : 10,
      databases: dbs.length,
      databasesLimit: username === "admin" ? 0 : 10,
      cronJobs: crons.length,
      cronJobsLimit: username === "admin" ? 0 : 10,
      backups: backups.length,
      backupsLimit: username === "admin" ? 0 : 3,
      suspended: u?.suspended || false,
      createdAt: u?.createdAt || "2026-12-22",
    };
  }

  return cached(`${username}:stats`, async () => {
    const res = await callHestia("v-list-user", [username, "json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    const u = map[username] || {};
    return {
      username,
      email: u.CONTACT || "",
      package: u.PACKAGE || "default",
      diskUsedMb: toMb(u.U_DISK),
      diskQuotaMb: toLimit(u.DISK_QUOTA),
      bandwidthUsedMb: toMb(u.U_BANDWIDTH),
      bandwidthQuotaMb: toLimit(u.BANDWIDTH),
      webDomains: toMb(u.U_WEB_DOMAINS),
      webDomainsLimit: toLimit(u.WEB_DOMAINS),
      databases: toMb(u.U_DATABASES),
      databasesLimit: toLimit(u.DATABASES),
      cronJobs: toMb(u.U_CRON_JOBS),
      cronJobsLimit: toLimit(u.CRON_JOBS),
      backups: toMb(u.U_BACKUPS),
      backupsLimit: toLimit(u.BACKUPS),
      suspended: u.SUSPENDED === "yes",
      createdAt: u.DATE || "",
    };
  });
}

export async function listWebDomains(username: string): Promise<WebDomain[]> {
  if (isDemoMode()) {
    return getDemoStore().domains[username] || [];
  }
  return cached(`${username}:domains`, async () => {
    const res = await callHestia("v-list-web-domains", [username, "json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    return Object.entries(map).map(([domain, info]) => {
      const tpl = info.BACKEND || "";
      const match = tpl.match(/PHP-(\d+_\d+)/);
      const phpVersion = match ? match[1].replace("_", ".") : "8.3";
      return {
        domain,
        ip: info.IP || "10.0.2.15",
        phpVersion,
        ssl: info.SSL === "yes",
        diskMb: toMb(info.U_DISK),
        bandwidthMb: toMb(info.U_BANDWIDTH),
        documentRoot: `/home/${username}/web/${domain}/public_html`,
        suspended: info.SUSPENDED === "yes",
        aliases: info.ALIAS ? info.ALIAS.split(",").filter(Boolean) : [],
      };
    });
  });
}

export async function addWebDomain(
  username: string,
  domain: string,
  phpVersion: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const list = store.domains[username] || [];
    if (list.some((d) => d.domain === domain)) {
      throw new Error("Domain sudah terdaftar.");
    }
    list.push({
      domain,
      ip: "10.0.2.15",
      phpVersion,
      ssl: true,
      diskMb: 0,
      bandwidthMb: 0,
      documentRoot: `/home/${username}/web/${domain}/public_html`,
      suspended: false,
    });
    store.domains[username] = list;
    return;
  }

  const res = await callHestia("v-add-web-domain", [username, domain], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menambahkan domain", res.body));
  }
  invalidateUserCache(username);
  const tpl = `PHP-${phpVersion.replace(".", "_")}`;
  await callHestia(
    "v-change-web-domain-backend-tpl",
    [username, domain, tpl, "yes"],
    true
  );
  invalidateUserCache(username);
}

export async function changeWebDomainPhp(
  username: string,
  domain: string,
  phpVersion: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const list = store.domains[username] || [];
    const target = list.find((d) => d.domain === domain);
    if (!target) throw new Error("Domain tidak ditemukan.");
    target.phpVersion = phpVersion;
    return;
  }
  const tpl = `PHP-${phpVersion.replace(".", "_")}`;
  const res = await callHestia(
    "v-change-web-domain-backend-tpl",
    [username, domain, tpl, "yes"],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mengubah versi PHP", res.body));
  }
  invalidateUserCache(username);
}

export async function changeWebDomainTemplate(
  username: string,
  domain: string,
  template: "default" | "laravel"
): Promise<void> {
  if (isDemoMode()) return;
  const res = await callHestia(
    "v-change-web-domain-tpl",
    [username, domain, template, "yes"],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mengubah template web", res.body));
  }
  invalidateUserCache(username);
}

export async function deleteWebDomain(
  username: string,
  domain: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    store.domains[username] = (store.domains[username] || []).filter(
      (d) => d.domain !== domain
    );
    return;
  }
  const res = await callHestia("v-delete-web-domain", [username, domain], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menghapus domain", res.body));
  }
  invalidateUserCache(username);
}

export async function listDatabases(username: string): Promise<DatabaseItem[]> {
  if (isDemoMode()) {
    return getDemoStore().databases[username] || [];
  }
  return cached(`${username}:databases`, async () => {
    const res = await callHestia("v-list-databases", [username, "json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    return Object.entries(map).map(([database, info]) => ({
      database,
      dbUser: info.DBUSER || "",
      host: info.HOST || "localhost",
      type: info.TYPE || "mysql",
      diskMb: toMb(info.U_DISK),
      charset: info.CHARSET || "utf8mb4",
    }));
  });
}

export async function addDatabase(
  username: string,
  dbName: string,
  dbUser: string,
  dbPassword: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const list = store.databases[username] || [];
    const fullDb = dbName.startsWith(`${username}_`) ? dbName : `${username}_${dbName}`;
    const fullUser = dbUser.startsWith(`${username}_`) ? dbUser : `${username}_${dbUser}`;
    if (list.some((d) => d.database === fullDb)) {
      throw new Error("Database sudah ada.");
    }
    list.push({
      database: fullDb,
      dbUser: fullUser,
      host: "localhost",
      type: "mysql",
      diskMb: 0,
      charset: "utf8mb4",
    });
    store.databases[username] = list;
    return;
  }

  const res = await callHestia(
    "v-add-database",
    [username, dbName, dbUser, dbPassword, "mysql", "localhost", "utf8mb4"],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal membuat database", res.body));
  }
  invalidateUserCache(username);
}

export async function deleteDatabase(
  username: string,
  database: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    store.databases[username] = (store.databases[username] || []).filter(
      (d) => d.database !== database
    );
    return;
  }
  const res = await callHestia("v-delete-database", [username, database], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menghapus database", res.body));
  }
  invalidateUserCache(username);
}

export async function listCronJobs(username: string): Promise<CronJobItem[]> {
  if (isDemoMode()) {
    return getDemoStore().cronJobs[username] || [];
  }
  return cached(`${username}:cron`, async () => {
    const res = await callHestia("v-list-cron-jobs", [username, "json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    return Object.entries(map).map(([id, info]) => ({
      id,
      minute: info.MIN || "*",
      hour: info.HOUR || "*",
      day: info.DAY || "*",
      month: info.MONTH || "*",
      wday: info.WDAY || "*",
      command: info.CMD || "",
      suspended: info.SUSPENDED === "yes",
    }));
  });
}

export async function addCronJob(
  username: string,
  job: { minute: string; hour: string; day: string; month: string; wday: string; command: string }
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const list = store.cronJobs[username] || [];
    const nextId = String(list.length ? Math.max(...list.map((c) => Number(c.id))) + 1 : 1);
    list.push({ id: nextId, ...job, suspended: false });
    store.cronJobs[username] = list;
    return;
  }
  const res = await callHestia(
    "v-add-cron-job",
    [username, job.minute, job.hour, job.day, job.month, job.wday, job.command],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menambah cron job", res.body));
  }
  invalidateUserCache(username);
}

export async function deleteCronJob(
  username: string,
  jobId: string
): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    store.cronJobs[username] = (store.cronJobs[username] || []).filter(
      (c) => c.id !== jobId
    );
    return;
  }
  const res = await callHestia("v-delete-cron-job", [username, jobId], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menghapus cron job", res.body));
  }
  invalidateUserCache(username);
}

export async function listBackups(username: string): Promise<BackupItem[]> {
  if (isDemoMode()) {
    return getDemoStore().backups[username] || [];
  }
  return cached(`${username}:backups`, async () => {
    const res = await callHestia("v-list-user-backups", [username, "json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    return Object.entries(map).map(([filename, info]) => ({
      filename,
      sizeMb: toMb(info.SIZE),
      createdAt: info.DATE ? `${info.DATE} ${info.TIME || ""}`.trim() : "",
      type: info.TYPE || "full",
    }));
  });
}

export async function createBackup(username: string): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const list = store.backups[username] || [];
    const now = new Date();
    const stamp = now.toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");
    list.unshift({
      filename: `${username}.${stamp}.tar`,
      sizeMb: 120 + list.length * 10,
      createdAt: now.toISOString().slice(0, 16).replace("T", " "),
      type: "full",
    });
    store.backups[username] = list;
    return;
  }
  const res = await callHestia("v-backup-user", [username, "no"], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal membuat backup", res.body));
  }
  invalidateUserCache(username);
}

export async function restoreBackup(username: string, filename: string): Promise<void> {
  if (isDemoMode()) return;
  const res = await callHestia("v-restore-user", [username, filename], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal me-restore backup", res.body));
  }
  invalidateUserCache(username);
}

export async function deleteBackup(username: string, filename: string): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    store.backups[username] = (store.backups[username] || []).filter(
      (b) => b.filename !== filename
    );
    return;
  }
  const res = await callHestia("v-delete-user-backup", [username, filename], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menghapus backup", res.body));
  }
  invalidateUserCache(username);
}

export async function listClientAccounts(): Promise<ClientAccount[]> {
  if (isDemoMode()) {
    const store = getDemoStore();
    return Object.values(store.users).map((u) => ({
      username: u.username,
      email: u.email,
      package: u.package,
      webDomains: (store.domains[u.username] || []).length,
      databases: (store.databases[u.username] || []).length,
      diskUsedMb: (store.domains[u.username] || []).reduce((s, d) => s + d.diskMb, 0),
      suspended: u.suspended,
      createdAt: u.createdAt,
    }));
  }
  return cached("admin:users", async () => {
    const res = await callHestia("v-list-users", ["json"]);
    const map = parseJsonObject<Record<string, string>>(res.body);
    const adminName = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
    return Object.entries(map)
      .filter(([username]) => username !== "admin" && username !== adminName)
      .map(([username, info]) => ({
        username,
        email: info.CONTACT || "",
        package: info.PACKAGE || "default",
        webDomains: toMb(info.U_WEB_DOMAINS),
        databases: toMb(info.U_DATABASES),
        diskUsedMb: toMb(info.U_DISK),
        diskQuotaMb: toLimit(info.DISK_QUOTA),
        suspended: info.SUSPENDED === "yes",
        createdAt: info.DATE || "",
      }));
  });
}

async function ensureDiskQuotaPackage(diskQuotaMb: number): Promise<string> {
  if (!diskQuotaMb || diskQuotaMb <= 0) return "default";
  const pkgName = `quota_${diskQuotaMb}mb`;

  const listRes = await callHestia("v-list-user-packages", ["json"]);
  const existing = parseJsonObject<Record<string, string>>(listRes.body);
  if (existing[pkgName]) {
    return pkgName;
  }

  const tmpDir = "/tmp";
  const pkgFile = `${tmpDir}/${pkgName}.pkg`;
  const content = [
    "WEB_TEMPLATE='default'",
    "PROXY_TEMPLATE='default'",
    "BACKEND_TEMPLATE='default'",
    "DNS_TEMPLATE='default'",
    "WEB_DOMAINS='unlimited'",
    "WEB_ALIASES='unlimited'",
    "DNS_DOMAINS='unlimited'",
    "DNS_RECORDS='unlimited'",
    "MAIL_DOMAINS='unlimited'",
    "MAIL_ACCOUNTS='unlimited'",
    "RATE_LIMIT='200'",
    "DATABASES='unlimited'",
    "CRON_JOBS='unlimited'",
    `DISK_QUOTA='${diskQuotaMb}'`,
    "CPU_QUOTA='unlimited'",
    "CPU_QUOTA_PERIOD='unlimited'",
    "MEMORY_LIMIT='unlimited'",
    "SWAP_LIMIT='unlimited'",
    "BANDWIDTH='unlimited'",
    "NS='ns1.my.id,ns2.my.id'",
    "SHELL='bash'",
    "BACKUPS='1'",
    "BACKUPS_INCREMENTAL='no'",
    "TIME='00:00:00'",
    `DATE='${new Date().toISOString().slice(0, 10)}'`,
    "",
  ].join("\n");

  fs.writeFileSync(pkgFile, content, { mode: 0o644 });
  try {
    const res = await callHestia("v-add-user-package", [pkgFile, pkgName, "yes"], true);
    if (res.body.trim() !== "0") {
      return "default";
    }
    return pkgName;
  } finally {
    try {
      fs.unlinkSync(pkgFile);
    } catch {
      // ignore cleanup error
    }
  }
}

export async function addClientAccount(
  username: string,
  password: string,
  email: string,
  pkg = "default",
  diskQuotaMb = 0
): Promise<string> {
  if (isDemoMode()) {
    const store = getDemoStore();
    if (store.users[username]) {
      throw new Error("Username sudah digunakan.");
    }
    const chosenPkg = diskQuotaMb > 0 ? `quota_${diskQuotaMb}mb` : pkg;
    store.users[username] = {
      username,
      password,
      email,
      package: chosenPkg,
      webDomains: 0,
      databases: 0,
      diskUsedMb: 0,
      diskQuotaMb,
      suspended: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    store.domains[username] = [];
    store.databases[username] = [];
    store.cronJobs[username] = [];
    store.backups[username] = [];
    return chosenPkg;
  }
  const finalPkg = diskQuotaMb > 0 ? await ensureDiskQuotaPackage(diskQuotaMb) : pkg;
  const res = await callHestia(
    "v-add-user",
    [username, password, email, finalPkg],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal membuat akun klien", res.body));
  }
  // Aktifkan shell bash agar klien bisa memakai fitur Terminal & Git di panel
  await callHestia("v-change-user-shell", [username, "bash"], true).catch(() => { });
  invalidateUserCache(username);
  return finalPkg;
}

export async function changeUserShell(
  username: string,
  shell: "bash" | "nologin"
): Promise<void> {
  if (isDemoMode()) return;
  const res = await callHestia("v-change-user-shell", [username, shell], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mengubah shell user", res.body));
  }
}

export async function changeClientPassword(
  username: string,
  newPassword: string
): Promise<void> {
  if (username === "admin") {
    throw new Error("Password admin tidak dapat diubah dari menu ini.");
  }
  if (isDemoMode()) {
    const store = getDemoStore();
    if (!store.users[username]) {
      throw new Error("Akun klien tidak ditemukan.");
    }
    store.users[username].password = newPassword;
    return;
  }
  const res = await callHestia(
    "v-change-user-password",
    [username, newPassword],
    true
  );
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mereset password klien", res.body));
  }
}

export async function suspendClientAccount(username: string): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    if (store.users[username]) store.users[username].suspended = true;
    return;
  }
  const res = await callHestia("v-suspend-user", [username], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menangguhkan akun klien", res.body));
  }
  invalidateUserCache(username);
}

export async function unsuspendClientAccount(username: string): Promise<void> {
  if (isDemoMode()) {
    const store = getDemoStore();
    if (store.users[username]) store.users[username].suspended = false;
    return;
  }
  const res = await callHestia("v-unsuspend-user", [username], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mengaktifkan kembali akun klien", res.body));
  }
  invalidateUserCache(username);
}

export async function changeClientPackage(
  username: string,
  diskQuotaMb: number
): Promise<string> {
  const pkgName = diskQuotaMb > 0 ? `quota_${diskQuotaMb}mb` : "default";
  if (isDemoMode()) {
    const store = getDemoStore();
    if (store.users[username]) {
      store.users[username].package = pkgName;
      store.users[username].diskQuotaMb = diskQuotaMb;
    }
    return pkgName;
  }
  const finalPkg = diskQuotaMb > 0 ? await ensureDiskQuotaPackage(diskQuotaMb) : "default";
  const res = await callHestia("v-change-user-package", [username, finalPkg, "yes"], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal mengubah paket hosting", res.body));
  }
  invalidateUserCache(username);
  return finalPkg;
}

export async function deleteClientAccount(username: string): Promise<void> {
  if (username === "admin") {
    throw new Error("Akun admin tidak boleh dihapus.");
  }
  if (isDemoMode()) {
    const store = getDemoStore();
    delete store.users[username];
    delete store.domains[username];
    delete store.databases[username];
    delete store.cronJobs[username];
    delete store.backups[username];
    return;
  }
  const res = await callHestia("v-delete-user", [username], true);
  if (res.body.trim() !== "0") {
    throw new Error(formatBackendError("Gagal menghapus akun klien", res.body));
  }
  invalidateUserCache(username);
}
