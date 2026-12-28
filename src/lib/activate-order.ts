import { provisionDomainOnCloudflare } from "./cloudflare";
import { upsertDomainOnlyUser } from "./domain-users";
import { addClientAccount, addWebDomain } from "./hestia";
import { setHostingExpiry } from "./hosting-billing";
import {
  getOrderWithPassword,
  updateOrderStatus,
  type PublicOrderView,
} from "./orders";
import {
  createResellerContact,
  registerResellerDomain,
  renewResellerDomain,
} from "./registrar";
import { sendTelegramAlert } from "./telegram";

export interface ActivateOrderResult {
  ok: boolean;
  error?: string;
  statusCode?: number;
  order?: PublicOrderView | null;
  logs: string[];
}

export async function activateOrderById(
  orderId: string,
  source: "admin" | "midtrans" = "admin"
): Promise<ActivateOrderResult> {
  const order = getOrderWithPassword(orderId);
  if (!order) {
    return { ok: false, error: "Order tidak ditemukan.", statusCode: 404, logs: [] };
  }
  if (order.status === "completed") {
    return {
      ok: true,
      order: {
        id: order.id,
        orderType: order.orderType,
        status: order.status,
        domain: order.domain,
        domainCostIdr: order.domainCostIdr,
        domainSellIdr: order.domainSellIdr,
        isPremium: order.isPremium,
        packageName: order.packageName,
        diskQuotaMb: order.diskQuotaMb,
        packagePriceIdr: order.packagePriceIdr,
        totalPriceIdr: order.totalPriceIdr,
        username: order.username,
        email: order.email,
        fullName: order.fullName,
        phone: order.phone,
        address: order.address,
        city: order.city,
        state: order.state,
        postalCode: order.postalCode,
        createdAt: order.createdAt,
        completedAt: order.completedAt,
        note: order.note,
        registrarOrderId: order.registrarOrderId,
      },
      logs: ["Order sudah berstatus completed."],
    };
  }

  const isAddon = order.orderType === "addon_domain";
  const isRenew = order.orderType === "renew_domain";
  const isDomainOnly = order.orderType === "domain_only";
  if (!isAddon && !isRenew && !isDomainOnly && !order.password) {
    return {
      ok: false,
      error: "Password order tidak dapat didekripsi. Buat akun secara manual.",
      statusCode: 500,
      logs: [],
    };
  }

  const logs: string[] = [];

  // Special flow for Domain Renewal (no Cloudflare zone recreation, no new contact, no new account)
  if (isRenew) {
    const years = order.periodYears && order.periodYears > 0 ? order.periodYears : 1;
    try {
      const ren = await renewResellerDomain(
        order.domain,
        years,
        order.isPremium ? order.domainCostIdr : 0
      );
      logs.push(
        `Domain "${order.domain}" berhasil diperpanjang ${years} tahun (Order ${ren.order_id}${
          ren.new_expires_at
            ? `, expired baru: ${new Date(ren.new_expires_at).toLocaleDateString("id-ID")}`
            : ""
        }).`
      );
      const updated = updateOrderStatus(orderId, {
        status: "completed",
        completedAt: new Date().toISOString(),
        registrarOrderId: ren.order_id,
        note:
          source === "midtrans"
            ? `Diperpanjang ${years} thn otomatis via Midtrans.`
            : `Diperpanjang ${years} thn.`,
      });
      void sendTelegramAlert(
        `<b>Cloud IF23 — Domain Diperpanjang${source === "midtrans" ? " (Auto Midtrans)" : ""}!</b>\n` +
          `Order: <code>${order.id}</code>\n` +
          `Domain: <b>${order.domain}</b> (+${years} thn)\n` +
          `User Panel: <code>${order.username}</code>\n` +
          `Registrar Order: <code>${ren.order_id}</code>`
      );
      return { ok: true, order: updated, logs };
    } catch (renErr) {
      const msg = renErr instanceof Error ? renErr.message : "Gagal memperpanjang domain.";
      updateOrderStatus(orderId, { status: "failed", note: msg });
      return { ok: false, error: msg, statusCode: 400, logs };
    }
  }

  // 1. Provision Cloudflare Zone first so we get 2 Cloudflare Nameservers
  const cf = await provisionDomainOnCloudflare(order.domain);
  const ns =
    cf.ok && cf.nameServers && cf.nameServers.length >= 2
      ? cf.nameServers
      : ["decker.ns.cloudflare.com", "khloe.ns.cloudflare.com"];
  logs.push(
    cf.ok
      ? `Cloudflare Zone, Tunnel, DNS, & SSL aktif (NS: ${ns.join(", ")})`
      : `Cloudflare warning: ${cf.warning || "gunakan NS default"}`
  );

  // 2. Create WHOIS Contact Handle at IDCloudHost Reseller API
  const retrySuffix =
    order.status === "failed" ? `-${Date.now().toString(36).slice(-3)}` : "";
  const handleId = `${order.username}-${order.id.slice(-4).toLowerCase()}${retrySuffix}`;
  try {
    await createResellerContact({
      handle_id: handleId,
      type: "individual",
      name: order.fullName,
      email: order.email,
      phone: order.phone,
      address: {
        street: order.address,
        city: order.city,
        state: (order.state || order.city || "Jawa Barat").trim(),
        postal_code: order.postalCode,
        country_code: "ID",
      },
    });
    logs.push(`Contact WHOIS "${handleId}" berhasil dibuat di IDCloudHost.`);
  } catch (contactErr) {
    const msg = contactErr instanceof Error ? contactErr.message : "Gagal membuat contact.";
    updateOrderStatus(orderId, { status: "failed", note: msg });
    return { ok: false, error: msg, statusCode: 400, logs };
  }

  // 3. Register domain directly with Cloudflare Nameservers
  let registrarOrderId: string | undefined;
  try {
    const reg = await registerResellerDomain({
      name: order.domain,
      period_years: 1,
      nameservers: ns,
      registrant_handle_id: handleId,
      auto_renew: false,
      ...(order.isPremium ? { premium_price_idr_ack: order.domainCostIdr } : {}),
    });
    registrarOrderId = reg.order_id;
    logs.push(
      `Domain "${order.domain}" berhasil didaftarkan (Order ${reg.order_id}, status: ${reg.status}).`
    );
  } catch (regErr) {
    const msg = regErr instanceof Error ? regErr.message : "Gagal mendaftarkan domain.";
    updateOrderStatus(orderId, { status: "failed", note: msg });
    return { ok: false, error: msg, statusCode: 400, logs };
  }

  // 4. Create client hosting account (new_account), attach addon domain, or create domain-only login
  try {
    if (isDomainOnly) {
      upsertDomainOnlyUser({
        username: order.username,
        email: order.email,
        password: order.password || "",
        domain: order.domain,
      });
      logs.push(
        `Akun domain-only "${order.username}" aktif untuk mengelola DNS & Nameserver "${order.domain}" (tanpa akun hosting).`
      );
    } else if (isAddon) {
      await addWebDomain(order.username, order.domain, "8.3");
      logs.push(
        `Addon domain "${order.domain}" berhasil ditambahkan ke akun existing "${order.username}".`
      );
    } else {
      await addClientAccount(
        order.username,
        order.password || "",
        order.email,
        "default",
        order.diskQuotaMb
      );
      await addWebDomain(order.username, order.domain, "8.3");
      // Default 30-day hosting validity starting from activation
      setHostingExpiry(
        order.username,
        new Date(Date.now() + 30 * 86_400_000).toISOString()
      );
      logs.push(
        `Akun panel "${order.username}" + domain "${order.domain}" berhasil dibuat (hosting aktif 30 hari).`
      );
    }
  } catch (hostErr) {
    const msg =
      hostErr instanceof Error
        ? hostErr.message
        : "Domain terdaftar, tetapi gagal membuat akun hosting.";
    updateOrderStatus(orderId, {
      status: "failed",
      registrarOrderId,
      note: msg,
    });
    return { ok: false, error: msg, statusCode: 400, logs };
  }

  const updated = updateOrderStatus(orderId, {
    status: "completed",
    completedAt: new Date().toISOString(),
    registrarOrderId,
    note:
      source === "midtrans"
        ? "Dibayar otomatis via Midtrans & aktif di Cloudflare."
        : "Aktif & terhubung ke Cloudflare.",
  });

  void sendTelegramAlert(
    `<b>Cloud IF23 — Order Aktif${source === "midtrans" ? " (Auto Midtrans)" : ""}!</b>\n` +
      `Order: <code>${order.id}</code>\n` +
      `Domain: <b>https://${order.domain}</b>\n` +
      `Panel User: <code>${order.username}</code>\n` +
      `Registrar Order: <code>${registrarOrderId}</code>`
  );

  return { ok: true, order: updated, logs };
}
