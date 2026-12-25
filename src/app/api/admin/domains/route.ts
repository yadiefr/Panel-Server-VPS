import { NextResponse } from "next/server";
import { getSession, isValidDomain, isValidUsername } from "@/lib/auth";
import { provisionDomainOnCloudflare } from "@/lib/cloudflare";
import { SUPPORTED_PHP_VERSIONS, addWebDomain } from "@/lib/hestia";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { username, domain, phpVersion } = (await req.json()) as {
      username?: string;
      domain?: string;
      phpVersion?: string;
    };

    const user = (username || "").trim().toLowerCase();
    const cleanDomain = (domain || "").trim().toLowerCase();
    const php = (phpVersion || "8.3").trim();

    if (!isValidUsername(user)) {
      return NextResponse.json({ error: "Pilih akun klien yang valid." }, { status: 400 });
    }
    if (!isValidDomain(cleanDomain)) {
      return NextResponse.json(
        { error: "Format domain tidak valid (contoh: tokoklien.com)." },
        { status: 400 }
      );
    }
    if (
      !SUPPORTED_PHP_VERSIONS.includes(php as (typeof SUPPORTED_PHP_VERSIONS)[number])
    ) {
      return NextResponse.json({ error: "Versi PHP tidak didukung." }, { status: 400 });
    }

    await addWebDomain(user, cleanDomain, php);
    const cloudflare = await provisionDomainOnCloudflare(cleanDomain);
    return NextResponse.json({
      ok: true,
      username: user,
      domain: cleanDomain,
      phpVersion: php,
      cloudflare,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menambahkan domain ke klien.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
