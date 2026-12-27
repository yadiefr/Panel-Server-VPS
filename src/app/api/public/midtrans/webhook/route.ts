import { NextResponse } from "next/server";
import { activateOrderById } from "@/lib/activate-order";
import { verifyMidtransSignature } from "@/lib/midtrans";
import { updateOrderStatus } from "@/lib/orders";
import { sendTelegramAlert } from "@/lib/telegram";

interface MidtransNotification {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "midtrans-webhook" });
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    let body: MidtransNotification = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw) as MidtransNotification;
      } catch {
        return NextResponse.json({ ok: true, ignored: "invalid_json" });
      }
    }

    const orderId = body.order_id || "";
    const statusCode = body.status_code || "";
    const grossAmount = body.gross_amount || "";
    const signatureKey = body.signature_key || "";
    const txStatus = body.transaction_status || "";
    const fraudStatus = body.fraud_status || "";

    // Accept Midtrans Dashboard "Test Notification URL" pings cleanly without activating anything
    if (!orderId || orderId.startsWith("payment_notif_test_")) {
      return NextResponse.json({ ok: true, test: true });
    }

    if (!statusCode || !grossAmount || !signatureKey) {
      return NextResponse.json({ error: "Payload tidak lengkap." }, { status: 400 });
    }

    if (
      !verifyMidtransSignature({
        order_id: orderId,
        status_code: statusCode,
        gross_amount: grossAmount,
        signature_key: signatureKey,
      })
    ) {
      return NextResponse.json({ error: "Signature tidak valid." }, { status: 403 });
    }

    const isPaid =
      txStatus === "settlement" ||
      (txStatus === "capture" && (!fraudStatus || fraudStatus === "accept"));

    if (isPaid) {
      const result = await activateOrderById(orderId, "midtrans");
      if (!result.ok) {
        void sendTelegramAlert(
          `<b>Cloud IF23 — Midtrans PAID tapi Aktivasi Gagal!</b>\n` +
            `Order: <code>${orderId}</code>\n` +
            `Error: ${result.error}\n` +
            `Silakan cek menu <b>Reseller</b> di panel admin.`
        );
      }
      return NextResponse.json({ ok: true, activated: result.ok });
    }

    if (txStatus === "expire" || txStatus === "cancel" || txStatus === "deny") {
      updateOrderStatus(orderId, {
        status: "rejected",
        note: `Pembayaran Midtrans ${txStatus}.`,
      });
    }

    return NextResponse.json({ ok: true, status: txStatus });
  } catch (err) {
    console.error("Midtrans webhook error:", err);
    return NextResponse.json({ error: "Webhook error." }, { status: 500 });
  }
}
