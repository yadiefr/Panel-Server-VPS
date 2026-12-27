import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getResellerBalance,
  isRegistrarConfigured,
  listResellerDomains,
} from "@/lib/registrar";

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isRegistrarConfigured()) {
    return NextResponse.json({
      configured: false,
      balance: null,
      domains: [],
    });
  }

  try {
    const [balance, domains] = await Promise.all([
      getResellerBalance().catch(() => null),
      listResellerDomains(1, 50).catch(() => []),
    ]);
    return NextResponse.json({
      configured: true,
      balance,
      domains,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memuat data reseller.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
