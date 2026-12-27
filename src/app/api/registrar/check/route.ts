import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  checkDomainAvailability,
  isRegistrarConfigured,
} from "@/lib/registrar";

const DEFAULT_TLDS = [".my.id", ".id", ".web.id", ".biz.id", ".com"];

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isRegistrarConfigured()) {
    return NextResponse.json(
      {
        error:
          "API Key reseller belum diisi di .env.local (REGISTRAR_API_KEY).",
        configured: false,
      },
      { status: 503 }
    );
  }

  try {
    const { query } = (await req.json()) as { query?: string };
    const raw = (query || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!raw || raw.length < 2) {
      return NextResponse.json(
        { error: "Masukkan nama domain (contoh: tokokamu atau tokokamu.my.id)." },
        { status: 400 }
      );
    }

    const names = raw.includes(".")
      ? [raw]
      : DEFAULT_TLDS.map((tld) => `${raw.replace(/[^a-z0-9-]/g, "")}${tld}`);

    const results = await checkDomainAvailability(names);
    return NextResponse.json({ configured: true, results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengecek ketersediaan domain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
