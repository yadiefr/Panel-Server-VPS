import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { listDatabases } from "@/lib/hestia";

function getCombinedIp(req: Request): string {
  // Match HestiaCP hestia-sso.php combined_ip() behind Cloudflare Tunnel
  // where REMOTE_ADDR == SERVER_ADDR (192.168.10.87).
  const parts: string[] = [];
  const xff = req.headers.get("x-forwarded-for")?.trim();
  if (xff) parts.push(xff);
  const fwdFor = req.headers.get("forwarded-for")?.trim();
  if (fwdFor) parts.push(fwdFor);
  const xFwd = req.headers.get("x-forwarded")?.trim();
  if (xFwd) parts.push(xFwd);
  const fwd = req.headers.get("forwarded")?.trim();
  if (fwd) parts.push(`|${fwd}`);
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) parts.push(cfIp);
  return parts.length > 0 ? parts.join("|") : "127.0.0.1";
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Database tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const pmaBase = (
    process.env.NEXT_PUBLIC_PHPMYADMIN_URL ||
    "https://db.cloudcomputingif23.my.id/phpmyadmin/"
  ).replace(/\/+$/, "/");

  const pmaKey = (process.env.PHPMYADMIN_KEY || "").trim();
  if (!pmaKey) {
    return NextResponse.json(
      {
        error:
          "PHPMYADMIN_KEY belum diatur di .env.local. Jalankan v-add-sys-pma-sso & v-add-sys-pma-restrict di server terlebih dahulu.",
        ssoConfigured: false,
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { database?: string };
    const databases = await listDatabases(session.username);

    if (databases.length === 0) {
      return NextResponse.json(
        { error: "Belum ada database di akun ini. Buat database terlebih dahulu." },
        { status: 400 }
      );
    }

    const target =
      (body.database
        ? databases.find((d) => d.database === body.database)
        : databases[0]) || null;

    if (!target) {
      return NextResponse.json(
        { error: "Database tidak ditemukan di akun Anda." },
        { status: 404 }
      );
    }

    const exp = Math.floor(Date.now() / 1000);
    const clientIp = getCombinedIp(req);
    const host = target.host || "localhost";

    const payload = [target.database, session.username, clientIp, String(exp), host].join("\0");
    const token = crypto.createHmac("sha256", pmaKey).update(payload).digest("hex");

    const params = new URLSearchParams({
      host,
      database: target.database,
      user: session.username,
      exp: String(exp),
      hestia_token: token,
    });

    return NextResponse.json({
      ok: true,
      url: `${pmaBase}hestia-sso.php?${params.toString()}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat token SSO phpMyAdmin.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
