import { NextResponse } from "next/server";
import { getSession, isValidDomain } from "@/lib/auth";
import { getUserStats } from "@/lib/hestia";
import { createSnapTransaction, isMidtransConfigured } from "@/lib/midtrans";
import { calcSellPrice, createOrder, getLatestOrderByUsername } from "@/lib/orders";
import {
  checkDomainAvailability,
  isRegistrarConfigured,
} from "@/lib/registrar";
import { sendTelegramAlert } from "@/lib/telegram";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const prev = getLatestOrderByUsername(session.username);
  if (!prev || !prev.fullName || !prev.phone || !prev.address || !prev.city || !prev.postalCode) {
    return NextResponse.json({ hasSavedProfile: false, profile: null });
  }
  return NextResponse.json({
    hasSavedProfile: true,
    profile: {
      fullName: prev.fullName,
      phone: prev.phone,
      city: prev.city,
      state: prev.state || prev.city,
    },
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isRegistrarConfigured()) {
    return NextResponse.json(
      { error: "Pemesanan domain otomatis belum diaktifkan oleh admin." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      domain?: string;
      fullName?: string;
      phone?: string;
      address?: string;
      city?: string;
      state?: string;
      postalCode?: string;
    };

    const prev = getLatestOrderByUsername(session.username);
    const domain = (body.domain || "").trim().toLowerCase();
    const fullName = (body.fullName || prev?.fullName || "").trim();
    const phone = (body.phone || prev?.phone || "").trim();
    const address = (body.address || prev?.address || "").trim();
    const city = (body.city || prev?.city || "").trim();
    const state = (body.state || prev?.state || city).trim();
    const postalCode = (body.postalCode || prev?.postalCode || "").trim();

    if (!isValidDomain(domain)) {
      return NextResponse.json({ error: "Nama domain tidak valid." }, { status: 400 });
    }
    if (!fullName || !phone || !address || !city || !state || !postalCode) {
      return NextResponse.json(
        { error: "Lengkapi seluruh data pemilik domain (nama, HP, alamat, kota, provinsi, kode pos)." },
        { status: 400 }
      );
    }

    const [check] = await checkDomainAvailability([domain]);
    if (!check || !check.available || !check.pricing) {
      return NextResponse.json(
        { error: `Domain "${domain}" sudah tidak tersedia.` },
        { status: 409 }
      );
    }

    const stats = await getUserStats(session.username).catch(() => null);
    const email = (session.email || stats?.email || `${session.username}@cloudcomputingif23.my.id`).trim().toLowerCase();

    const domainCostIdr = check.pricing.grand_total;
    const domainSellIdr = calcSellPrice(domainCostIdr, domain, Boolean(check.is_premium));

    const order = createOrder({
      orderType: "addon_domain",
      domain,
      domainCostIdr,
      domainSellIdr,
      isPremium: Boolean(check.is_premium),
      packageName: "Addon Domain (Multi-Domain)",
      diskQuotaMb: 0,
      packagePriceIdr: 0,
      totalPriceIdr: domainSellIdr,
      username: session.username,
      password: "addon-no-password",
      email,
      fullName,
      phone,
      address,
      city,
      state,
      postalCode,
    });

    void sendTelegramAlert(
      `<b>Cloud IF23 — Order Addon Domain (Multi-Domain)!</b>\n` +
        `Order: <code>${order.id}</code>\n` +
        `Domain Baru: <b>${order.domain}</b>\n` +
        `Akun Existing: <code>${session.username}</code>\n` +
        `Pemilik: ${fullName} (${phone})\n` +
        `Tagihan Domain: <b>Rp ${domainSellIdr.toLocaleString("id-ID")}</b>\n\n` +
        `Buka menu <b>Reseller</b> di panel admin untuk Approve setelah pembayaran diterima.`
    );

    let paymentUrl: string | null = null;
    if (isMidtransConfigured()) {
      try {
        const snap = await createSnapTransaction({
          orderId: order.id,
          grossAmount: order.totalPriceIdr,
          itemName: `Addon Domain: ${order.domain}`,
          customer: { firstName: fullName, email, phone },
          finishUrl: "https://panel.cloudcomputingif23.my.id/domains",
        });
        paymentUrl = snap.redirectUrl;
      } catch (snapErr) {
        console.warn("Midtrans Snap unavailable (addon):", snapErr);
      }
    }

    return NextResponse.json({
      ok: true,
      order: {
        id: order.id,
        domain: order.domain,
        totalPriceIdr: order.totalPriceIdr,
        username: order.username,
        paymentUrl,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat pesanan addon domain.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
