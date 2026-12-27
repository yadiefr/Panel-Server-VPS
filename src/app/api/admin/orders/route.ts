import { NextResponse } from "next/server";
import { activateOrderById } from "@/lib/activate-order";
import { getSession } from "@/lib/auth";
import { deleteOrder, listOrdersPublic, updateOrderStatus } from "@/lib/orders";

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ orders: listOrdersPublic() });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { orderId, action } = (await req.json()) as {
      orderId?: string;
      action?: "approve" | "reject";
    };

    if (!orderId || !action) {
      return NextResponse.json({ error: "orderId dan action wajib diisi." }, { status: 400 });
    }

    if (action === "reject") {
      const updated = updateOrderStatus(orderId, {
        status: "rejected",
        note: "Ditolak oleh admin.",
      });
      if (!updated) {
        return NextResponse.json({ error: "Order tidak ditemukan." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, order: updated });
    }

    const result = await activateOrderById(orderId, "admin");
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Gagal memproses order.", logs: result.logs },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      order: result.order,
      logs: result.logs,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memproses order.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const orderId = (searchParams.get("orderId") || "").trim();
    if (!orderId) {
      return NextResponse.json({ error: "orderId wajib diisi." }, { status: 400 });
    }
    const target = listOrdersPublic().find((o) => o.id === orderId);
    if (!target) {
      return NextResponse.json({ error: "Order tidak ditemukan." }, { status: 404 });
    }
    if (target.status !== "rejected") {
      return NextResponse.json(
        { error: "Hanya order berstatus rejected yang dapat dihapus." },
        { status: 400 }
      );
    }
    deleteOrder(orderId);
    return NextResponse.json({ ok: true, deleted: orderId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus order.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
