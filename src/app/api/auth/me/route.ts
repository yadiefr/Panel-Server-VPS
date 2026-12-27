import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/hestia";
import { getLatestOrderByUsername } from "@/lib/orders";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ user: null, demoMode: isDemoMode() }, { status: 401 });
  }
  if (session.pendingOrder) {
    const latest = getLatestOrderByUsername(session.username);
    if (latest) {
      return NextResponse.json({
        user: {
          ...session,
          pendingOrder: {
            id: latest.id,
            domain: latest.domain,
            status: latest.status,
            packageName: latest.packageName,
            diskQuotaMb: latest.diskQuotaMb,
            note: latest.note,
          },
        },
        demoMode: isDemoMode(),
      });
    }
  }
  return NextResponse.json({ user: session, demoMode: isDemoMode() });
}
