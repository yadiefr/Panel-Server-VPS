import { NextResponse } from "next/server";
import { isValidDomain, isValidUsername } from "@/lib/auth";
import { createSnapTransaction, isMidtransConfigured } from "@/lib/midtrans";
import {
  HOSTING_PACKAGES,
  calcSellPrice,
  createOrder,
} from "@/lib/orders";
import {
  checkDomainAvailability,
  isRegistrarConfigured,
} from "@/lib/registrar";
import { sendTelegramAlert } from "@/lib/telegram";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const rl = checkRateLimit(req, "public_order", 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak pesanan dalam waktu singkat. Coba lagi dalam ${rl.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (!isRegistrarConfigured()) {
    return NextResponse.json(
      { error: "Pemesanan domain otomatis belum diaktifkan." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      mode?: "bundle" | "domain_only";
      domain?: string;
      packageId?: string;
      username?: string;
      password?: string;
      email?: string;
      fullName?: string;
      phone?: string;
      address?: string;
      city?: string;
      state?: string;
      postalCode?: string;
    };

    const isDomainOnly = body.mode === "domain_only";
    const domain = (body.domain || "").trim().toLowerCase();
    const rawUsername = (body.username || "").trim().toLowerCase();
    const username = isDomainOnly
      ? rawUsername || `dom${domain.replace(/[^a-z0-9]/g, "").slice(0, 10) || "user"}`
      : rawUsername;
    const password = body.password || "";
    const email = (body.email || "").trim().toLowerCase();
    const fullName = (body.fullName || "").trim();
    const phone = (body.phone || "").trim();
    const address = (body.address || "").trim();
    const city = (body.city || "").trim();
    const state = (body.state || city).trim();
    const postalCode = (body.postalCode || "").trim();

    if (!isValidDomain(domain)) {
      return NextResponse.json({ error: "Nama domain tidak valid." }, { status: 400 });
    }
    if (!isValidUsername(username)) {
      return NextResponse.json(
        { error: "Username harus diawali huruf kecil, 3-16 karakter (huruf kecil, angka, underscore)." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password minimal 8 karakter." }, { status: 400 });
    }
    if (!email.includes("@")) {
      return NextResponse.json({ error: "Email tidak valid." }, { status: 400 });
    }
    if (!fullName || !phone || !address || !city || !postalCode) {
      return NextResponse.json(
        { error: "Lengkapi seluruh data pemilik domain (nama, HP, alamat, kota, kode pos)." },
        { status: 400 }
      );
    }

    const pkg = isDomainOnly
      ? null
      : HOSTING_PACKAGES.find((p) => p.id === body.packageId);
    if (!isDomainOnly && !pkg) {
      return NextResponse.json({ error: "Paket hosting tidak valid." }, { status: 400 });
    }

    // Re-check domain availability & real price on the server (never trust client price!)
    const [check] = await checkDomainAvailability([domain]);
    if (!check || !check.available || !check.pricing) {
      return NextResponse.json(
        { error: `Domain "${domain}" sudah tidak tersedia.` },
        { status: 409 }
      );
    }

    const domainCostIdr = check.pricing.grand_total;
    const domainSellIdr = calcSellPrice(
      domainCostIdr,
      domain,
      Boolean(check.is_premium)
    );
    const packageName = isDomainOnly ? "Domain Saja (Tanpa Hosting)" : pkg!.name;
    const packagePriceIdr = isDomainOnly ? 0 : pkg!.priceIdr;
    const diskQuotaMb = isDomainOnly ? 0 : pkg!.diskQuotaMb;
    const totalPriceIdr = domainSellIdr + packagePriceIdr;

    const order = createOrder({
      orderType: isDomainOnly ? "domain_only" : "new_account",
      domain,
      domainCostIdr,
      domainSellIdr,
      isPremium: Boolean(check.is_premium),
      packageName,
      diskQuotaMb,
      packagePriceIdr,
      totalPriceIdr,
      username,
      password,
      email,
      fullName,
      phone,
      address,
      city,
      state,
      postalCode,
    });

    void sendTelegramAlert(
      `<b>Cloud IF23 — Order ${isDomainOnly ? "Domain Saja" : "Domain + Hosting"} Baru!</b>\n` +
        `Order: <code>${order.id}</code>\n` +
        `Domain: <b>${order.domain}</b>\n` +
        `Paket: ${isDomainOnly ? "Domain Saja (Tanpa Hosting)" : pkg!.label}\n` +
        `${isDomainOnly ? "" : `User Panel: <code>${username}</code>\n`}` +
        `Nama: ${fullName} (${phone})\n` +
        `Total Tagihan: <b>Rp ${totalPriceIdr.toLocaleString("id-ID")}</b>\n\n` +
        `Buka menu <b>Order</b> di panel admin untuk Approve setelah pembayaran diterima.`
    );

    let paymentUrl: string | null = null;
    if (isMidtransConfigured()) {
      try {
        const snap = await createSnapTransaction({
          orderId: order.id,
          grossAmount: totalPriceIdr,
          itemName: isDomainOnly ? `${domain} (Domain Saja)` : `${domain} + ${pkg!.label}`,
          customer: { firstName: fullName, email, phone },
          finishUrl: "https://panel.cloudcomputingif23.my.id/login",
        });
        paymentUrl = snap.redirectUrl;
      } catch (snapErr) {
        console.warn("Midtrans Snap unavailable (account review / error):", snapErr);
      }
    }

    return NextResponse.json({
      ok: true,
      order: {
        id: order.id,
        domain: order.domain,
        packageName: order.packageName,
        domainSellIdr: order.domainSellIdr,
        packagePriceIdr: order.packagePriceIdr,
        totalPriceIdr: order.totalPriceIdr,
        username: order.username,
        paymentUrl,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat pesanan.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
