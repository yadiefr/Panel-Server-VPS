import crypto from "crypto";

export interface DomainCheckResult {
  name: string;
  available: boolean;
  registry?: string;
  description?: string;
  reason?: string;
  is_premium?: boolean;
  is_length_based?: boolean;
  pricing?: {
    retail: number;
    effective: number;
    tax: number;
    grand_total: number;
    tax_pct: number;
    tax_label: string;
    source: "premium" | "length" | "default";
    currency: string;
  };
}

export interface ResellerBalance {
  balance: number;
  available: number;
  held: number;
}

export interface RegisteredDomain {
  name: string;
  registry?: string;
  status_codes?: string[];
  nameservers?: string[];
  auto_renew?: boolean;
  registered_at?: string;
  expires_at?: string;
}

function getConfig() {
  const baseUrl = (
    process.env.REGISTRAR_API_BASE || "https://api.srs.idch.co.id/v1"
  ).replace(/\/+$/, "");
  const apiKey = (process.env.REGISTRAR_API_KEY || "").trim();
  return { baseUrl, apiKey };
}

export function isRegistrarConfigured(): boolean {
  return Boolean(getConfig().apiKey);
}

async function registrarFetch<T>(
  endpoint: string,
  init: RequestInit = {},
  useIdempotency = false
): Promise<T> {
  const { baseUrl, apiKey } = getConfig();
  if (!apiKey) {
    throw new Error(
      "REGISTRAR_API_KEY belum diisi di .env.local. Generate API key di portal reseller IDCloudHost lalu restart hostpanel."
    );
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (useIdempotency && !headers["Idempotency-Key"]) {
    headers["Idempotency-Key"] = crypto.randomUUID();
  }

  const res = await fetch(`${baseUrl}${endpoint}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(20_000),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      json?.error?.message ||
      json?.message ||
      `Registrar API HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return json as T;
}

export async function checkDomainAvailability(
  names: string[]
): Promise<DomainCheckResult[]> {
  const cleaned = names
    .map((n) => n.trim().toLowerCase())
    .filter((n) => Boolean(n) && n.includes("."))
    .slice(0, 50);

  if (cleaned.length === 0) {
    throw new Error("Masukkan minimal 1 nama domain yang valid.");
  }

  const json = await registrarFetch<{ data: { results: DomainCheckResult[] } }>(
    "/domains/check",
    {
      method: "POST",
      body: JSON.stringify({ names: cleaned }),
    }
  );
  return json.data?.results || [];
}

export async function getResellerBalance(): Promise<ResellerBalance> {
  const json = await registrarFetch<{ data: ResellerBalance }>("/account/balance");
  return json.data;
}

export async function listResellerDomains(
  page = 1,
  perPage = 50
): Promise<RegisteredDomain[]> {
  const json = await registrarFetch<{ data: RegisteredDomain[] }>(
    `/domains?page=${page}&per_page=${perPage}`
  );
  return json.data || [];
}

export async function createResellerContact(input: {
  handle_id: string;
  type: "individual" | "organization";
  name: string;
  organization?: string;
  email: string;
  phone: string;
  address: {
    street: string;
    city: string;
    state?: string;
    postal_code: string;
    country_code: string;
  };
}): Promise<{ handle_id: string; registry_status?: string }> {
  const json = await registrarFetch<{
    data: { handle_id: string; registry_status?: string };
  }>("/contacts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return json.data;
}

export async function registerResellerDomain(input: {
  name: string;
  period_years: number;
  nameservers: string[];
  registrant_handle_id: string;
  auto_renew?: boolean;
  premium_price_idr_ack?: number;
}): Promise<{
  order_id: string;
  domain: string;
  status: string;
  expires_at?: string;
  charged?: number;
  balance_after?: number;
}> {
  const json = await registrarFetch<{
    data: {
      order_id: string;
      domain: string;
      status: string;
      expires_at?: string;
      charged?: number;
      balance_after?: number;
    };
  }>(
    "/domains",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    true
  );
  return json.data;
}

export interface PricingQuote {
  domain: string;
  action: "register" | "renew" | "restore";
  years: number;
  is_premium?: boolean;
  total_price_idr: number;
  tax_idr: number;
  grand_total_idr: number;
  currency: string;
}

export async function quoteDomainPrice(
  domain: string,
  action: "register" | "renew" | "restore" = "renew",
  years = 1
): Promise<PricingQuote> {
  const q = new URLSearchParams({
    domain: domain.trim().toLowerCase(),
    action,
    years: String(years),
  });
  const json = await registrarFetch<{ data: PricingQuote }>(`/pricing/quote?${q.toString()}`);
  return json.data;
}

export async function getResellerDomainDetail(name: string): Promise<RegisteredDomain> {
  const json = await registrarFetch<{ data: RegisteredDomain }>(
    `/domains/${encodeURIComponent(name.trim().toLowerCase())}`
  );
  return json.data;
}

export async function renewResellerDomain(
  name: string,
  periodYears = 1,
  premiumPriceIdrAck = 0
): Promise<{
  order_id: string;
  domain: string;
  new_expires_at?: string;
  charged?: number;
  balance_after?: number;
}> {
  const json = await registrarFetch<{
    data: {
      order_id: string;
      domain: string;
      new_expires_at?: string;
      charged?: number;
      balance_after?: number;
    };
  }>(
    `/domains/${encodeURIComponent(name.trim().toLowerCase())}/renew`,
    {
      method: "POST",
      body: JSON.stringify({
        period_years: periodYears,
        ...(premiumPriceIdrAck > 0 ? { premium_price_idr_ack: premiumPriceIdrAck } : {}),
      }),
    },
    true
  );
  return json.data;
}

export async function updateResellerDomainNameservers(
  name: string,
  nameservers: string[]
): Promise<{ domain: string; nameservers: string[] }> {
  const cleanDomain = name.trim().toLowerCase();
  const cleanNs = nameservers
    .map((ns) => ns.trim().toLowerCase().replace(/\.+$/, ""))
    .filter(Boolean);

  if (cleanNs.length < 2 || cleanNs.length > 4) {
    throw new Error("Nameserver harus berjumlah 2 sampai 4 alamat.");
  }

  const nsRegex = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  for (const ns of cleanNs) {
    if (!nsRegex.test(ns)) {
      throw new Error(`Format nameserver tidak valid: "${ns}"`);
    }
  }

  const json = await registrarFetch<{ data?: { nameservers?: string[] } }>(
    `/domains/${encodeURIComponent(cleanDomain)}/nameservers`,
    {
      method: "PUT",
      body: JSON.stringify({ nameservers: cleanNs }),
    }
  );

  return {
    domain: cleanDomain,
    nameservers: json.data?.nameservers || cleanNs,
  };
}
