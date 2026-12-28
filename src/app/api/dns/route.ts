import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getDomainOnlyUserDomains } from "@/lib/domain-users";
import {
  createZoneDnsRecord,
  deleteZoneDnsRecord,
  listZoneDnsRecords,
} from "@/lib/cloudflare";
import { listWebDomains } from "@/lib/hestia";

const ALLOWED_TYPES = new Set(["A", "AAAA", "CNAME", "TXT", "MX"]);

async function verifyDomainOwnership(
  username: string,
  role: string,
  domain: string
): Promise<boolean> {
  if (role === "admin") return true;
  if (role === "domain_only") {
    return getDomainOnlyUserDomains(username).some(
      (d) => d.toLowerCase() === domain.toLowerCase()
    );
  }
  const userDomains = await listWebDomains(username);
  return userDomains.some((d) => d.domain.toLowerCase() === domain.toLowerCase());
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const userDomains =
      session.role === "domain_only"
        ? getDomainOnlyUserDomains(session.username).map((domain) => ({ domain }))
        : await listWebDomains(session.username);
    const { searchParams } = new URL(req.url);
    const requested = (searchParams.get("domain") || "").trim().toLowerCase();
    const targetDomain = requested || userDomains[0]?.domain || "";

    if (!targetDomain) {
      return NextResponse.json({
        domains: [],
        activeDomain: "",
        configured: true,
        found: false,
        nameServers: [],
        records: [],
      });
    }

    const owns = await verifyDomainOwnership(
      session.username,
      session.role,
      targetDomain
    );
    if (!owns) {
      return NextResponse.json(
        { error: "Domain ini bukan milik akun Anda." },
        { status: 403 }
      );
    }

    const dns = await listZoneDnsRecords(targetDomain);
    return NextResponse.json({
      domains: userDomains.map((d) => d.domain),
      activeDomain: targetDomain,
      ...dns,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memuat DNS Zone.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await req.json()) as {
      domain?: string;
      type?: string;
      name?: string;
      content?: string;
      proxied?: boolean;
      priority?: number;
    };

    const domain = (body.domain || "").trim().toLowerCase();
    const type = (body.type || "").trim().toUpperCase();
    const name = (body.name || "").trim();
    const content = (body.content || "").trim();

    if (!domain || !type || !name || !content) {
      return NextResponse.json(
        { error: "Domain, tipe record, nama/host, dan nilai wajib diisi." },
        { status: 400 }
      );
    }
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json(
        { error: "Tipe record yang didukung: A, AAAA, CNAME, TXT, MX." },
        { status: 400 }
      );
    }

    const owns = await verifyDomainOwnership(session.username, session.role, domain);
    if (!owns) {
      return NextResponse.json(
        { error: "Domain ini bukan milik akun Anda." },
        { status: 403 }
      );
    }

    const created = await createZoneDnsRecord(domain, {
      type: type as "A" | "AAAA" | "CNAME" | "TXT" | "MX",
      name,
      content,
      proxied: Boolean(body.proxied),
      priority: body.priority,
    });

    return NextResponse.json({ ok: true, record: created });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menambah record DNS.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const domain = (searchParams.get("domain") || "").trim().toLowerCase();
    const recordId = (searchParams.get("id") || "").trim();

    if (!domain || !recordId) {
      return NextResponse.json(
        { error: "Parameter domain dan id wajib diisi." },
        { status: 400 }
      );
    }

    const owns = await verifyDomainOwnership(session.username, session.role, domain);
    if (!owns) {
      return NextResponse.json(
        { error: "Domain ini bukan milik akun Anda." },
        { status: 403 }
      );
    }

    await deleteZoneDnsRecord(domain, recordId, session.role === "admin");
    return NextResponse.json({ ok: true, deleted: recordId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus record DNS.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
