import { NextResponse } from "next/server";
import { getSession, isValidDomain } from "@/lib/auth";
import { getUserStats, listWebDomains } from "@/lib/hestia";
import { createSnapTransaction, isMidtransConfigured } from "@/lib/midtrans";
import { calcSellPrice, createOrder, getLatestOrderByUsername } from "@/lib/orders";
import {
  isRegistrarConfigured,
  listResellerDomains,
  quoteDomainPrice,
} from "@/lib/registrar";
import { sendTelegramAlert } from "@/lib/telegram";

export interface DomainBillingInfo {
  domain: string;
  managedByReseller: boolean;
  registeredAt: string | null;
  expiresAt: string | null;
  daysLeft: number | null;
  statusCodes: string[];
  renewSellPriceIdr: number | null;
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userDomains = await listWebDomains(session.username);
    if (userDomains.length === 0 || !isRegistrarConfigured()) {
      return NextResponse.json({
        configured: isRegistrarConfigured(),
        items: userDomains.map((d) => ({
          domain: d.domain,
          managedByReseller: false,
          registeredAt: null,
          expiresAt: null,
          daysLeft: null,
          statusCodes: [],
          renewSellPriceIdr: null,
        })),
      });
    }

    const resellerList = await listResellerDomains(1, 200).catch(() => []);
    const resellerMap = new Map(
      resellerList.map((d) => [d.name.toLowerCase(), d])
    );

    const items: DomainBillingInfo[] = await Promise.all(
      userDomains.map(async (wd) => {
        const reg = resellerMap.get(wd.domain.toLowerCase());
        if (!reg) {
          return {
            domain: wd.domain,
            managedByReseller: false,
            registeredAt: null,
            expiresAt: null,
            daysLeft: null,
            statusCodes: [],
            renewSellPriceIdr: null,
          };
        }

        const expiresAt = reg.expires_at || null;
        const daysLeft = expiresAt
          ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000)
          : null;

        let renewSellPriceIdr: number | null = null;
        try {
          const quote = await quoteDomainPrice(reg.name, "renew", 1);
          renewSellPriceIdr = calcSellPrice(
            quote.grand_total_idr,
            reg.name,
            Boolean(quote.is_premium)
          );
        } catch {
          renewSellPriceIdr = null;
        }

        return {
          domain: wd.domain,
          managedByReseller: true,
          registeredAt: reg.registered_at || null,
          expiresAt,
          daysLeft,
          statusCodes: reg.status_codes || ["ok"],
          renewSellPriceIdr,
        };
      })
    );

    return NextResponse.json({ configured: true, items });
  } catch (err) {
    console.error("Billing GET error:", err);
    return NextResponse.json(
      { error: "Gagal mengambil data masa aktif domain." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isRegistrarConfigured()) {
    return NextResponse.json(
      { error: "Fitur perpanjangan domain belum diaktifkan." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as { domain?: string; years?: number };
    const domain = (body.domain || "").trim().toLowerCase();
    const years = Math.min(5, Math.max(1, Number(body.years) || 1));

    if (!isValidDomain(domain)) {
      return NextResponse.json({ error: "Nama domain tidak valid." }, { status: 400 });
    }

    // Verify domain belongs to this user (unless admin)
    if (session.role !== "admin") {
      const userDomains = await listWebDomains(session.username);
      if (!userDomains.some((d) => d.domain.toLowerCase() === domain)) {
        return NextResponse.json(
          { error: "Domain ini bukan milik akun Anda." },
          { status: 403 }
        );
      }
    }

    const quote = await quoteDomainPrice(domain, "renew", years);
    const domainCostIdr = quote.grand_total_idr;
    const domainSellIdr = calcSellPrice(
      domainCostIdr,
      domain,
      Boolean(quote.is_premium)
    );

    const prev = getLatestOrderByUsername(session.username);
    const stats = await getUserStats(session.username).catch(() => null);
    const email = (
      session.email ||
      stats?.email ||
      prev?.email ||
      `${session.username}@cloudcomputingif23.my.id`
    )
      .trim()
      .toLowerCase();

    const order = createOrder({
      orderType: "renew_domain",
      periodYears: years,
      domain,
      domainCostIdr,
      domainSellIdr,
      isPremium: Boolean(quote.is_premium),
      packageName: `Perpanjang Domain (${years} Tahun)`,
      diskQuotaMb: 0,
      packagePriceIdr: 0,
      totalPriceIdr: domainSellIdr,
      username: session.username,
      password: "renew-no-password",
      email,
      fullName: prev?.fullName || session.username,
      phone: prev?.phone || "-",
      address: prev?.address || "-",
      city: prev?.city || "-",
      state: prev?.state || prev?.city || "-",
      postalCode: prev?.postalCode || "-",
    });

    void sendTelegramAlert(
      `<b>Cloud IF23 — Order Perpanjang Domain!</b>\n` +
        `Order: <code>${order.id}</code>\n` +
        `Domain: <b>${order.domain}</b> (+${years} thn)\n` +
        `User Panel: <code>${session.username}</code>\n` +
        `Tagihan: <b>Rp ${domainSellIdr.toLocaleString("id-ID")}</b>\n\n` +
        `Buka menu <b>Reseller</b> di panel admin untuk Approve setelah pembayaran diterima.`
    );

    let paymentUrl: string | null = null;
    if (isMidtransConfigured()) {
      try {
        const snap = await createSnapTransaction({
          orderId: order.id,
          grossAmount: order.totalPriceIdr,
          itemName: `Renew ${order.domain} (${years} thn)`,
          customer: {
            firstName: order.fullName,
            email: order.email,
            phone: order.phone,
          },
          finishUrl: "https://panel.cloudcomputingif23.my.id/domains",
        });
        paymentUrl = snap.redirectUrl;
      } catch (snapErr) {
        console.warn("Midtrans Snap unavailable (renew):", snapErr);
      }
    }

    return NextResponse.json({
      ok: true,
      order: {
        id: order.id,
        domain: order.domain,
        years,
        totalPriceIdr: order.totalPriceIdr,
        username: order.username,
        paymentUrl,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat order perpanjangan.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
