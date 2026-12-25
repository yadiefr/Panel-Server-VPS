export interface CloudflareProvisionResult {
  configured: boolean;
  ok: boolean;
  zoneId?: string;
  zoneStatus?: string;
  nameServers?: string[];
  tunnelUpdated?: boolean;
  dnsUpdated?: boolean;
  sslUpdated?: boolean;
  warning?: string;
}

interface CfEnvelope<T> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result: T;
}

interface CfZone {
  id: string;
  name: string;
  status: string;
  name_servers?: string[];
}

interface CfIngressRule {
  hostname?: string;
  path?: string;
  service: string;
  originRequest?: Record<string, unknown>;
}

interface CfTunnelConfig {
  config?: {
    ingress?: CfIngressRule[];
    "warp-routing"?: { enabled?: boolean };
  };
}

interface CfDnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied?: boolean;
}

function getConfig() {
  const token = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const tunnelId = (
    process.env.CLOUDFLARE_TUNNEL_ID || "f92df99b-1b0f-424b-8a45-d215d3ab1bbb"
  ).trim();
  const originUrl = (
    process.env.CLOUDFLARE_ORIGIN_URL || "http://192.168.10.87:80"
  ).trim();
  return { token, accountId, tunnelId, originUrl };
}

export function isCloudflareConfigured(): boolean {
  const { token, accountId, tunnelId } = getConfig();
  return Boolean(token && accountId && tunnelId);
}

async function cfFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<CfEnvelope<T>> {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as CfEnvelope<T>;
  if (!res.ok || !json.success) {
    const errMsg =
      json.errors?.map((e) => e.message).filter(Boolean).join("; ") ||
      `Cloudflare API HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return json;
}

async function ensureZone(
  domain: string,
  accountId: string,
  token: string
): Promise<CfZone> {
  const existing = await cfFetch<CfZone[]>(
    `/zones?name=${encodeURIComponent(domain)}`,
    token
  );
  if (existing.result?.length) {
    return existing.result[0];
  }

  const created = await cfFetch<CfZone>("/zones", token, {
    method: "POST",
    body: JSON.stringify({
      name: domain,
      account: { id: accountId },
      type: "full",
    }),
  });
  return created.result;
}

async function ensureTunnelIngress(
  domain: string,
  accountId: string,
  tunnelId: string,
  originUrl: string,
  token: string
): Promise<boolean> {
  const current = await cfFetch<CfTunnelConfig>(
    `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
    token
  );
  const existingIngress = current.result?.config?.ingress || [];
  const nonCatchAll = existingIngress.filter((r) => Boolean(r.hostname));
  const catchAll = existingIngress.find((r) => !r.hostname) || {
    service: "http_status:404",
  };

  const hostnames = [domain, `www.${domain}`];
  let changed = false;

  for (const host of hostnames) {
    const exists = nonCatchAll.some(
      (r) => r.hostname?.toLowerCase() === host.toLowerCase() && !r.path
    );
    if (!exists) {
      nonCatchAll.push({
        hostname: host,
        service: originUrl,
      });
      changed = true;
    }
  }

  if (!changed) return true;

  await cfFetch(
    `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
    token,
    {
      method: "PUT",
      body: JSON.stringify({
        config: {
          ...(current.result?.config || {}),
          ingress: [...nonCatchAll, catchAll],
        },
      }),
    }
  );
  return true;
}

async function ensureDnsCname(
  zoneId: string,
  recordName: string,
  target: string,
  token: string
): Promise<void> {
  const existing = await cfFetch<CfDnsRecord[]>(
    `/zones/${zoneId}/dns_records?type=CNAME&name=${encodeURIComponent(recordName)}`,
    token
  );
  if (existing.result?.length) {
    const rec = existing.result[0];
    if (rec.content === target && rec.proxied) return;
    await cfFetch(`/zones/${zoneId}/dns_records/${rec.id}`, token, {
      method: "PUT",
      body: JSON.stringify({
        type: "CNAME",
        name: recordName,
        content: target,
        proxied: true,
        ttl: 1,
      }),
    });
    return;
  }

  await cfFetch(`/zones/${zoneId}/dns_records`, token, {
    method: "POST",
    body: JSON.stringify({
      type: "CNAME",
      name: recordName,
      content: target,
      proxied: true,
      ttl: 1,
    }),
  });
}

export async function provisionDomainOnCloudflare(
  rawDomain: string
): Promise<CloudflareProvisionResult> {
  const domain = rawDomain.trim().toLowerCase();
  const { token, accountId, tunnelId, originUrl } = getConfig();

  if (!token || !accountId || !tunnelId) {
    return { configured: false, ok: false };
  }

  try {
    // 1. Ensure Cloudflare Zone exists
    const zone = await ensureZone(domain, accountId, token);

    // 2. Add Public Hostname (domain & www.domain) to Tunnel
    const tunnelUpdated = await ensureTunnelIngress(
      domain,
      accountId,
      tunnelId,
      originUrl,
      token
    );

    // 3. Upsert proxied CNAME records pointing to the Tunnel
    const cnameTarget = `${tunnelId}.cfargotunnel.com`;
    await ensureDnsCname(zone.id, domain, cnameTarget, token);
    await ensureDnsCname(zone.id, `www.${domain}`, cnameTarget, token);

    // 4. Configure SSL/TLS to Flexible & Always Use HTTPS
    let sslUpdated = false;
    try {
      await cfFetch(`/zones/${zone.id}/settings/ssl`, token, {
        method: "PATCH",
        body: JSON.stringify({ value: "flexible" }),
      });
      await cfFetch(`/zones/${zone.id}/settings/always_use_https`, token, {
        method: "PATCH",
        body: JSON.stringify({ value: "on" }),
      });
      sslUpdated = true;
    } catch {
      // Non-fatal: some scoped tokens omit Zone Settings
    }

    return {
      configured: true,
      ok: true,
      zoneId: zone.id,
      zoneStatus: zone.status,
      nameServers: zone.name_servers || [],
      tunnelUpdated,
      dnsUpdated: true,
      sslUpdated,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      warning:
        err instanceof Error
          ? err.message
          : "Gagal mengonfigurasi domain di Cloudflare.",
    };
  }
}

export interface CloudflareDeprovisionResult {
  domain: string;
  configured: boolean;
  ok: boolean;
  tunnelRemoved?: boolean;
  zoneDeleted?: boolean;
  warning?: string;
}

const PROTECTED_DOMAINS = new Set([
  "cloudcomputingif23.my.id",
  "panel.cloudcomputingif23.my.id",
  "db.cloudcomputingif23.my.id",
  "ssh.cloudcomputingif23.my.id",
]);

export async function provisionSubdomainOnCloudflare(
  rawSubdomain: string,
  rawParentDomain: string
): Promise<CloudflareProvisionResult> {
  const subdomain = rawSubdomain.trim().toLowerCase();
  const parentDomain = rawParentDomain.trim().toLowerCase();
  const { token, accountId, tunnelId, originUrl } = getConfig();

  if (!token || !accountId || !tunnelId) {
    return { configured: false, ok: false };
  }

  try {
    // 1. Find existing parent zone in Cloudflare
    const existing = await cfFetch<CfZone[]>(
      `/zones?name=${encodeURIComponent(parentDomain)}`,
      token
    );
    if (!existing.result?.length) {
      return {
        configured: true,
        ok: false,
        warning: `Zone induk "${parentDomain}" belum ditemukan di Cloudflare.`,
      };
    }
    const zone = existing.result[0];

    // 2. Add single subdomain hostname to Tunnel ingress
    const current = await cfFetch<CfTunnelConfig>(
      `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
      token
    );
    const existingIngress = current.result?.config?.ingress || [];
    const nonCatchAll = existingIngress.filter((r) => Boolean(r.hostname));
    const catchAll = existingIngress.find((r) => !r.hostname) || {
      service: "http_status:404",
    };
    const alreadyExists = nonCatchAll.some(
      (r) => r.hostname?.toLowerCase() === subdomain && !r.path
    );
    if (!alreadyExists) {
      nonCatchAll.push({ hostname: subdomain, service: originUrl });
      await cfFetch(
        `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            config: {
              ...(current.result?.config || {}),
              ingress: [...nonCatchAll, catchAll],
            },
          }),
        }
      );
    }

    // 3. Upsert proxied CNAME record in the parent zone
    const cnameTarget = `${tunnelId}.cfargotunnel.com`;
    await ensureDnsCname(zone.id, subdomain, cnameTarget, token);

    return {
      configured: true,
      ok: true,
      zoneId: zone.id,
      zoneStatus: zone.status,
      tunnelUpdated: true,
      dnsUpdated: true,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      warning:
        err instanceof Error
          ? err.message
          : "Gagal menambahkan subdomain di Cloudflare.",
    };
  }
}

export async function removeSubdomainFromCloudflare(
  rawSubdomain: string,
  rawParentDomain: string
): Promise<CloudflareDeprovisionResult> {
  const subdomain = rawSubdomain.trim().toLowerCase();
  const parentDomain = rawParentDomain.trim().toLowerCase();
  const { token, accountId, tunnelId } = getConfig();

  if (!token || !accountId || !tunnelId) {
    return { domain: subdomain, configured: false, ok: false };
  }

  let tunnelRemoved = false;
  try {
    // 1. Remove from Tunnel ingress
    const current = await cfFetch<CfTunnelConfig>(
      `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
      token
    );
    const existingIngress = current.result?.config?.ingress || [];
    const filtered = existingIngress.filter(
      (r) => !r.hostname || r.hostname.toLowerCase() !== subdomain
    );
    if (filtered.length !== existingIngress.length) {
      await cfFetch(
        `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            config: {
              ...(current.result?.config || {}),
              ingress: filtered,
            },
          }),
        }
      );
      tunnelRemoved = true;
    }

    // 2. Delete CNAME record inside parent zone
    const zones = await cfFetch<CfZone[]>(
      `/zones?name=${encodeURIComponent(parentDomain)}`,
      token
    );
    if (zones.result?.length) {
      const zoneId = zones.result[0].id;
      const recs = await cfFetch<CfDnsRecord[]>(
        `/zones/${zoneId}/dns_records?type=CNAME&name=${encodeURIComponent(subdomain)}`,
        token
      );
      for (const rec of recs.result || []) {
        await cfFetch(`/zones/${zoneId}/dns_records/${rec.id}`, token, {
          method: "DELETE",
        });
      }
    }

    return { domain: subdomain, configured: true, ok: true, tunnelRemoved };
  } catch (err) {
    return {
      domain: subdomain,
      configured: true,
      ok: false,
      tunnelRemoved,
      warning:
        err instanceof Error
          ? err.message
          : "Gagal menghapus subdomain dari Cloudflare.",
    };
  }
}

export async function deprovisionDomainFromCloudflare(
  rawDomain: string
): Promise<CloudflareDeprovisionResult> {
  const domain = rawDomain.trim().toLowerCase();
  const { token, accountId, tunnelId } = getConfig();

  if (!token || !accountId || !tunnelId) {
    return { domain, configured: false, ok: false };
  }

  const panelDomain = (process.env.NEXT_PUBLIC_PANEL_DOMAIN || "").trim().toLowerCase();
  if (PROTECTED_DOMAINS.has(domain) || (panelDomain && domain === panelDomain)) {
    return {
      domain,
      configured: true,
      ok: false,
      warning: "Domain utama sistem dilindungi dan tidak dihapus.",
    };
  }

  let tunnelRemoved = false;
  let zoneDeleted = false;

  try {
    // 1. Remove domain & www.domain from Tunnel ingress rules
    const current = await cfFetch<CfTunnelConfig>(
      `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
      token
    );
    const existingIngress = current.result?.config?.ingress || [];
    const targetHosts = new Set([domain, `www.${domain}`]);
    const filtered = existingIngress.filter(
      (r) => !r.hostname || !targetHosts.has(r.hostname.toLowerCase())
    );

    if (filtered.length !== existingIngress.length) {
      await cfFetch(
        `/accounts/${accountId}/cfd_tunnel/${tunnelId}/configurations`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            config: {
              ...(current.result?.config || {}),
              ingress: filtered,
            },
          }),
        }
      );
      tunnelRemoved = true;
    }

    // 2. Delete the Cloudflare Zone if this is a standalone client domain
    const isSubdomainOfMain = domain.endsWith(".cloudcomputingif23.my.id");
    if (!isSubdomainOfMain) {
      const existing = await cfFetch<CfZone[]>(
        `/zones?name=${encodeURIComponent(domain)}`,
        token
      );
      if (existing.result?.length) {
        const zone = existing.result[0];
        await cfFetch(`/zones/${zone.id}`, token, { method: "DELETE" });
        zoneDeleted = true;
      }
    }

    return { domain, configured: true, ok: true, tunnelRemoved, zoneDeleted };
  } catch (err) {
    return {
      domain,
      configured: true,
      ok: false,
      tunnelRemoved,
      zoneDeleted,
      warning:
        err instanceof Error
          ? err.message
          : "Gagal menghapus domain dari Cloudflare.",
    };
  }
}
