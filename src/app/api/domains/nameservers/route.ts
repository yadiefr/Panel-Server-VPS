import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getDomainOnlyUserDomains } from "@/lib/domain-users";
import { listWebDomains } from "@/lib/hestia";
import { getCloudflareZoneStatus, isCloudflareConfigured } from "@/lib/cloudflare";
import {
  getResellerDomainDetail,
  isRegistrarConfigured,
  updateResellerDomainNameservers,
} from "@/lib/registrar";

function normalizeNs(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((v) => String(v || "").trim().toLowerCase().replace(/\.+$/, ""))
    .filter(Boolean);
}

function sameNsSet(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const setA = new Set(a.map((v) => v.toLowerCase()));
  const setB = new Set(b.map((v) => v.toLowerCase()));
  if (setA.size !== setB.size) return false;
  for (const item of setA) {
    if (!setB.has(item)) return false;
  }
  return true;
}

async function canManageDomain(
  username: string,
  role: string,
  domain: string
): Promise<boolean> {
  if (role === "admin") return true;
  if (role === "domain_only") {
    return getDomainOnlyUserDomains(username).some(
      (d) => d.toLowerCase() === domain
    );
  }
  const owned = await listWebDomains(username);
  return owned.some((d) => d.domain.toLowerCase() === domain);
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const domain = (url.searchParams.get("domain") || "").trim().toLowerCase();
  if (!domain) {
    return NextResponse.json({ error: "Parameter domain wajib diisi." }, { status: 400 });
  }

  const allowed = await canManageDomain(session.username, session.role, domain);
  if (!allowed) {
    return NextResponse.json(
      { error: `Domain "${domain}" tidak terdaftar di akun Anda.` },
      { status: 403 }
    );
  }

  let cloudflareNameservers: string[] = [];
  if (isCloudflareConfigured()) {
    const cf = await getCloudflareZoneStatus(domain).catch(() => null);
    if (cf?.nameServers?.length) {
      cloudflareNameservers = normalizeNs(cf.nameServers);
    }
  }

  let currentNameservers: string[] = [];
  let registrarManaged = false;
  let registrarError: string | null = null;

  if (isRegistrarConfigured()) {
    try {
      const detail = await getResellerDomainDetail(domain);
      currentNameservers = normalizeNs(detail.nameservers || []);
      registrarManaged = true;
    } catch (err) {
      registrarError =
        err instanceof Error
          ? err.message
          : "Domain ini tidak dikelola oleh reseller registrar.";
    }
  }

  const usingCloudflare =
    currentNameservers.length === 0 ||
    sameNsSet(currentNameservers, cloudflareNameservers);

  return NextResponse.json({
    domain,
    currentNameservers,
    cloudflareNameservers,
    registrarManaged,
    registrarConfigured: isRegistrarConfigured(),
    registrarError,
    usingCloudflare,
  });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      domain?: string;
      mode?: "cloudflare" | "custom";
      nameservers?: string[];
    };

    const domain = (body.domain || "").trim().toLowerCase();
    const mode = body.mode === "custom" ? "custom" : "cloudflare";

    if (!domain) {
      return NextResponse.json({ error: "Domain wajib diisi." }, { status: 400 });
    }

    const allowed = await canManageDomain(session.username, session.role, domain);
    if (!allowed) {
      return NextResponse.json(
        { error: `Domain "${domain}" tidak terdaftar di akun Anda.` },
        { status: 403 }
      );
    }

    if (!isRegistrarConfigured()) {
      return NextResponse.json(
        {
          error:
            "API Registrar belum dikonfigurasi di server. Hubungi administrator untuk mengganti nameserver.",
        },
        { status: 400 }
      );
    }

    let targetNs: string[] = [];
    if (mode === "cloudflare") {
      if (!isCloudflareConfigured()) {
        return NextResponse.json(
          { error: "Cloudflare belum dikonfigurasi di server." },
          { status: 400 }
        );
      }
      const cf = await getCloudflareZoneStatus(domain);
      targetNs = normalizeNs(cf.nameServers || []);
      if (targetNs.length < 2) {
        return NextResponse.json(
          {
            error: `Nameserver Cloudflare untuk "${domain}" belum tersedia. Pastikan zone domain sudah ada di Cloudflare.`,
          },
          { status: 400 }
        );
      }
    } else {
      targetNs = normalizeNs(body.nameservers || []);
      if (targetNs.length < 2) {
        return NextResponse.json(
          { error: "Masukkan minimal 2 nameserver custom (NS1 & NS2)." },
          { status: 400 }
        );
      }
    }

    const updated = await updateResellerDomainNameservers(domain, targetNs);
    return NextResponse.json({
      ok: true,
      domain: updated.domain,
      nameservers: updated.nameservers,
      usingCloudflare: mode === "cloudflare",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui nameserver.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
