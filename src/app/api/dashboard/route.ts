import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getCloudflareZoneStatus } from "@/lib/cloudflare";
import {
  getUserStats,
  isDemoMode,
  listClientAccounts,
  listWebDomains,
} from "@/lib/hestia";
import { getHostingExpiry } from "@/lib/hosting-billing";
import { getLatestOrderByUsername } from "@/lib/orders";

const reachCache = new Map<string, { reachable: boolean; expiresAt: number }>();

async function checkDomainReachable(domain: string): Promise<boolean> {
  if (!domain || domain === "-") return false;
  const cached = reachCache.get(domain);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.reachable;
  }

  let reachable = false;
  // 1. Direct HTTPS check (fast, catches live origin/SSL errors when VM DNS is fresh)
  try {
    const res = await fetch(`https://${domain}`, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(3000),
    });
    if (res.status < 500) {
      reachable = true;
    }
  } catch {
    // 2. Fallback to Cloudflare DoH (1.1.1.1) so stale local/ISP DNS cache inside the VM doesn't give a false negative
    try {
      const doh = await fetch(
        `https://1.1.1.1/dns-query?name=${encodeURIComponent(domain)}&type=A`,
        {
          headers: { accept: "application/dns-json" },
          signal: AbortSignal.timeout(3000),
        }
      );
      if (doh.ok) {
        const json = (await doh.json()) as {
          Status?: number;
          Answer?: Array<{ data?: string }>;
        };
        if (json.Status === 0 && Array.isArray(json.Answer) && json.Answer.length > 0) {
          reachable = true;
        }
      }
    } catch {
      reachable = false;
    }
  }

  reachCache.set(domain, { reachable, expiresAt: Date.now() + 20_000 });
  return reachable;
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // User logged in via a pending/failed/rejected order (before admin approves)
  if (session.pendingOrder) {
    const latest = getLatestOrderByUsername(session.username);
    const po = latest
      ? {
          id: latest.id,
          domain: latest.domain,
          status: latest.status,
          packageName: latest.packageName,
          diskQuotaMb: latest.diskQuotaMb,
          note: latest.note,
        }
      : session.pendingOrder;

    // If admin has since approved & activated the order, read live server stats!
    if (po.status !== "completed") {
      return NextResponse.json({
        user: { ...session, pendingOrder: po },
        stats: {
          username: session.username,
          email: session.email || "-",
          package: po.packageName.replace("Litespeed Hosting - ", ""),
          diskUsedMb: 0,
          diskQuotaMb: po.diskQuotaMb,
          bandwidthUsedMb: 0,
          bandwidthQuotaMb: 0,
          webDomains: 0,
          webDomainsLimit: 0,
          databases: 0,
          databasesLimit: 0,
          cronJobs: 0,
          cronJobsLimit: 0,
          backups: 0,
          backupsLimit: 1,
          suspended: false,
        },
        primaryDomain: po.domain,
        domainStatus: po.status,
        pendingOrder: po,
        demoMode: isDemoMode(),
        phpMyAdminUrl:
          process.env.NEXT_PUBLIC_PHPMYADMIN_URL ||
          "https://db.cloudcomputingif23.my.id/phpmyadmin/",
      });
    }
  }

  try {
    const [stats, domains] = await Promise.all([
      getUserStats(session.username),
      listWebDomains(session.username),
    ]);

    let finalStats = stats;
    if (session.role === "admin") {
      const clients = await listClientAccounts().catch(() => []);
      finalStats = {
        ...stats,
        databases: clients.reduce((sum, c) => sum + c.databases, 0),
        webDomains:
          domains.length + clients.reduce((sum, c) => sum + c.webDomains, 0),
      };
    }

    const primaryDomain = domains[0]?.domain || "-";
    const [cfInfo, domainReachable] =
      session.role === "client" && primaryDomain !== "-"
        ? await Promise.all([
            getCloudflareZoneStatus(primaryDomain),
            checkDomainReachable(primaryDomain),
          ])
        : [null, false];

    const hostingExpiry =
      session.role === "client"
        ? getHostingExpiry(session.username, finalStats.createdAt)
        : null;

    return NextResponse.json({
      user: session,
      stats: finalStats,
      primaryDomain,
      domainStatus: domains.length > 0 ? "active" : "none",
      cfStatus: cfInfo?.status ?? "unknown",
      cfNameServers: cfInfo?.nameServers ?? [],
      domainReachable,
      hostingExpiresAt: hostingExpiry?.expiresAt ?? null,
      hostingDaysLeft: hostingExpiry?.daysLeft ?? null,
      pendingOrder: null,
      demoMode: isDemoMode(),
      phpMyAdminUrl:
        process.env.NEXT_PUBLIC_PHPMYADMIN_URL ||
        "https://db.cloudcomputingif23.my.id/phpmyadmin/",
    });
  } catch (err) {
    console.error("Dashboard API error:", err);
    return NextResponse.json(
      { error: "Gagal mengambil data dashboard dari server." },
      { status: 500 }
    );
  }
}
