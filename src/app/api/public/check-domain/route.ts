import { NextResponse } from "next/server";
import { calcSellPrice } from "@/lib/orders";
import {
  checkDomainAvailability,
  isRegistrarConfigured,
} from "@/lib/registrar";
import { checkRateLimit } from "@/lib/rate-limit";

const PUBLIC_TLDS = [".my.id", ".id", ".web.id", ".biz.id", ".com"];

export async function POST(req: Request) {
  const rl = checkRateLimit(req, "public_check", 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak pengecekan domain. Coba lagi dalam ${rl.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (!isRegistrarConfigured()) {
    return NextResponse.json(
      { error: "Layanan cek domain belum diaktifkan oleh admin." },
      { status: 503 }
    );
  }

  try {
    const { query } = (await req.json()) as { query?: string };
    const raw = (query || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0];

    if (!raw || raw.length < 2) {
      return NextResponse.json(
        { error: "Masukkan nama domain (contoh: tokokamu atau tokokamu.my.id)." },
        { status: 400 }
      );
    }

    const names = raw.includes(".")
      ? [raw]
      : PUBLIC_TLDS.map((tld) => `${raw.replace(/[^a-z0-9-]/g, "")}${tld}`);

    const rawResults = await checkDomainAvailability(names);

    // Expose ONLY retail/sell price to public visitors (never reveal reseller cost!)
    const results = rawResults.map((r) => ({
      name: r.name,
      available: r.available,
      isPremium: Boolean(r.is_premium),
      sellPriceIdr: r.available && r.pricing
        ? calcSellPrice(r.pricing.grand_total, r.name, Boolean(r.is_premium))
        : null,
    }));

    return NextResponse.json({ results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengecek domain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
