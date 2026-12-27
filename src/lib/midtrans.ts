import crypto from "crypto";

function getMidtransConfig() {
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
  const isProd = (process.env.MIDTRANS_IS_PRODUCTION || "false").trim().toLowerCase() === "true";
  const snapBase = isProd
    ? "https://app.midtrans.com"
    : "https://app.sandbox.midtrans.com";
  return { serverKey, isProd, snapBase };
}

export function isMidtransConfigured(): boolean {
  return Boolean((process.env.MIDTRANS_SERVER_KEY || "").trim());
}

export async function createSnapTransaction(input: {
  orderId: string;
  grossAmount: number;
  itemName: string;
  customer: {
    firstName: string;
    email: string;
    phone: string;
  };
  finishUrl?: string;
}): Promise<{ token: string; redirectUrl: string }> {
  const { serverKey, snapBase } = getMidtransConfig();
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi.");
  }

  const amount = Math.round(input.grossAmount);
  const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;

  const payload = {
    transaction_details: {
      order_id: input.orderId,
      gross_amount: amount,
    },
    item_details: [
      {
        id: input.orderId.slice(0, 50),
        price: amount,
        quantity: 1,
        name: input.itemName.slice(0, 50),
      },
    ],
    customer_details: {
      first_name: input.customer.firstName.slice(0, 60),
      email: input.customer.email,
      phone: input.customer.phone,
    },
    ...(input.finishUrl ? { callbacks: { finish: input.finishUrl } } : {}),
  };

  const res = await fetch(`${snapBase}/snap/v1/transactions`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  };

  if (!res.ok || !data.token || !data.redirect_url) {
    const msg =
      data.error_messages?.join("; ") ||
      `Midtrans Snap HTTP ${res.status}`;
    throw new Error(msg);
  }

  return { token: data.token, redirectUrl: data.redirect_url };
}

export function verifyMidtransSignature(input: {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
}): boolean {
  const { serverKey } = getMidtransConfig();
  if (!serverKey || !input.signature_key) return false;

  const expected = crypto
    .createHash("sha512")
    .update(`${input.order_id}${input.status_code}${input.gross_amount}${serverKey}`)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(input.signature_key, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
