import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getUserStats, isDemoMode, listWebDomains } from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [stats, domains] = await Promise.all([
      getUserStats(session.username),
      listWebDomains(session.username),
    ]);
    return NextResponse.json({
      user: session,
      stats,
      primaryDomain: domains[0]?.domain || "-",
      demoMode: isDemoMode(),
      phpMyAdminUrl: process.env.NEXT_PUBLIC_PHPMYADMIN_URL || "https://db.cloudcomputingif23.my.id/phpmyadmin/",
    });
  } catch (err) {
    console.error("Dashboard API error:", err);
    return NextResponse.json(
      { error: "Gagal mengambil data dashboard dari server." },
      { status: 500 }
    );
  }
}
