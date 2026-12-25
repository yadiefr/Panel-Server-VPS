import { NextResponse } from "next/server";
import { getSession, isValidDomain } from "@/lib/auth";
import {
  provisionSubdomainOnCloudflare,
  removeSubdomainFromCloudflare,
} from "@/lib/cloudflare";
import {
  SUPPORTED_PHP_VERSIONS,
  addWebDomain,
  changeWebDomainPhp,
  deleteWebDomain,
  listWebDomains,
} from "@/lib/hestia";

function findParentDomain(target: string, existingDomains: string[]): string | null {
  const candidates = existingDomains
    .filter((d) => d !== target && target.endsWith(`.${d}`))
    .sort((a, b) => b.length - a.length);
  return candidates[0] || null;
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const domains = await listWebDomains(session.username);
    return NextResponse.json({ domains, supportedPhp: SUPPORTED_PHP_VERSIONS });
  } catch (err) {
    console.error("List domains error:", err);
    return NextResponse.json({ error: "Gagal memuat daftar domain." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { domain, phpVersion } = (await req.json()) as {
      domain?: string;
      phpVersion?: string;
    };
    const cleanDomain = (domain || "").trim().toLowerCase();
    const php = (phpVersion || "8.3").trim();
    if (!isValidDomain(cleanDomain)) {
      return NextResponse.json(
        { error: "Format domain tidak valid (contoh: tokoklien.com)." },
        { status: 400 }
      );
    }
    if (!SUPPORTED_PHP_VERSIONS.includes(php as (typeof SUPPORTED_PHP_VERSIONS)[number])) {
      return NextResponse.json({ error: "Versi PHP tidak didukung." }, { status: 400 });
    }
    const existing = await listWebDomains(session.username);
    const parentDomain = findParentDomain(
      cleanDomain,
      existing.map((d) => d.domain)
    );

    await addWebDomain(session.username, cleanDomain, php);

    let cloudflare = null;
    if (parentDomain) {
      cloudflare = await provisionSubdomainOnCloudflare(cleanDomain, parentDomain);
    }

    return NextResponse.json({
      ok: true,
      domain: cleanDomain,
      isSubdomain: Boolean(parentDomain),
      parentDomain,
      cloudflare,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menambahkan domain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { domain, phpVersion } = (await req.json()) as {
      domain?: string;
      phpVersion?: string;
    };
    const cleanDomain = (domain || "").trim().toLowerCase();
    const php = (phpVersion || "").trim();
    if (!isValidDomain(cleanDomain)) {
      return NextResponse.json({ error: "Domain tidak valid." }, { status: 400 });
    }
    if (!SUPPORTED_PHP_VERSIONS.includes(php as (typeof SUPPORTED_PHP_VERSIONS)[number])) {
      return NextResponse.json({ error: "Versi PHP tidak didukung." }, { status: 400 });
    }
    await changeWebDomainPhp(session.username, cleanDomain, php);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengubah versi PHP.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { domain } = (await req.json()) as { domain?: string };
    const cleanDomain = (domain || "").trim().toLowerCase();
    if (!isValidDomain(cleanDomain)) {
      return NextResponse.json({ error: "Domain tidak valid." }, { status: 400 });
    }
    const existing = await listWebDomains(session.username);
    const parentDomain = findParentDomain(
      cleanDomain,
      existing.map((d) => d.domain)
    );

    await deleteWebDomain(session.username, cleanDomain);

    let cloudflare = null;
    if (parentDomain) {
      cloudflare = await removeSubdomainFromCloudflare(cleanDomain, parentDomain);
    }

    return NextResponse.json({ ok: true, cloudflare });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus domain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
