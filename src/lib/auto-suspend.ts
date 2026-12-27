import { listClientAccounts, suspendClientAccount } from "./hestia";
import { getHostingExpiry } from "./hosting-billing";
import { sendTelegramAlert } from "./telegram";

export interface AutoSuspendSummary {
  checked: number;
  suspended: string[];
  alreadySuspended: number;
  errors: Array<{ username: string; error: string }>;
}

/**
 * Checks all client accounts and automatically suspends accounts whose
 * explicit hosting expiry date has passed (daysLeft <= 0).
 * Legacy accounts without an explicit expiry record (isDefault === true)
 * are skipped to avoid accidental suspension.
 */
export async function runAutoSuspendExpiredHosting(): Promise<AutoSuspendSummary> {
  const accounts = await listClientAccounts();
  const summary: AutoSuspendSummary = {
    checked: accounts.length,
    suspended: [],
    alreadySuspended: 0,
    errors: [],
  };

  for (const acc of accounts) {
    if (acc.suspended) {
      summary.alreadySuspended += 1;
      continue;
    }

    const exp = getHostingExpiry(acc.username, acc.createdAt);
    // Safety guard: never auto-suspend accounts that only have a fallback calculated date
    if (exp.isDefault || exp.daysLeft === null || exp.daysLeft > 0) {
      continue;
    }

    try {
      await suspendClientAccount(acc.username);
      summary.suspended.push(acc.username);
      void sendTelegramAlert(
        `<b>Cloud IF23 — Auto-Suspend Hosting</b>\n` +
          `Akun: <code>${acc.username}</code>\n` +
          `Alasan: Masa aktif hosting telah habis (${exp.expiresAt ? new Date(exp.expiresAt).toLocaleDateString("id-ID") : "expired"}).\n` +
          `Website klien dinonaktifkan sementara (data aman). Klik <b>+30 Hr</b> di menu <b>Clients</b> untuk mengaktifkan kembali.`
      );
    } catch (err) {
      summary.errors.push({
        username: acc.username,
        error: err instanceof Error ? err.message : "Gagal suspend.",
      });
    }
  }

  return summary;
}
