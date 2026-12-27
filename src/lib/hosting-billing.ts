import fs from "fs";
import path from "path";

export interface HostingBillingRecord {
  username: string;
  expiresAt: string; // ISO string
  updatedAt: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const BILLING_FILE = path.join(DATA_DIR, "hosting-billing.json");

function readAll(): Record<string, HostingBillingRecord> {
  try {
    if (!fs.existsSync(BILLING_FILE)) return {};
    const raw = fs.readFileSync(BILLING_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, HostingBillingRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeAll(records: Record<string, HostingBillingRecord>): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(BILLING_FILE, JSON.stringify(records, null, 2), { mode: 0o600 });
}

export function computeDaysLeft(expiresAtIso: string | null): number | null {
  if (!expiresAtIso) return null;
  const ms = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.ceil((ms - Date.now()) / 86_400_000);
}

/**
 * Returns hosting expiry info for a user.
 * If no explicit record exists yet, defaults to fallbackStartIso + 30 days (or null if invalid).
 */
export function getHostingExpiry(
  username: string,
  fallbackStartIso?: string | null
): { expiresAt: string | null; daysLeft: number | null; isDefault: boolean } {
  const key = username.trim().toLowerCase();
  const records = readAll();
  const rec = records[key];
  if (rec?.expiresAt) {
    return {
      expiresAt: rec.expiresAt,
      daysLeft: computeDaysLeft(rec.expiresAt),
      isDefault: false,
    };
  }

  if (fallbackStartIso) {
    const startMs = new Date(fallbackStartIso).getTime();
    if (Number.isFinite(startMs)) {
      // Advance by 30-day cycle from start date
      const expiresAt = new Date(startMs + 30 * 86_400_000).toISOString();
      return {
        expiresAt,
        daysLeft: computeDaysLeft(expiresAt),
        isDefault: true,
      };
    }
  }

  return { expiresAt: null, daysLeft: null, isDefault: true };
}

export function setHostingExpiry(
  username: string,
  expiresAtIso: string
): HostingBillingRecord {
  const key = username.trim().toLowerCase();
  const records = readAll();
  const rec: HostingBillingRecord = {
    username: key,
    expiresAt: new Date(expiresAtIso).toISOString(),
    updatedAt: new Date().toISOString(),
  };
  records[key] = rec;
  writeAll(records);
  return rec;
}

export function extendHostingDays(
  username: string,
  days = 30,
  fallbackStartIso?: string | null
): HostingBillingRecord {
  const current = getHostingExpiry(username, fallbackStartIso);
  const nowMs = Date.now();
  const baseMs =
    current.expiresAt && new Date(current.expiresAt).getTime() > nowMs
      ? new Date(current.expiresAt).getTime()
      : nowMs;
  const nextIso = new Date(baseMs + days * 86_400_000).toISOString();
  return setHostingExpiry(username, nextIso);
}

export function deleteHostingExpiry(username: string): void {
  const key = username.trim().toLowerCase();
  const records = readAll();
  if (records[key]) {
    delete records[key];
    writeAll(records);
  }
}
