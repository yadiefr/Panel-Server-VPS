import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runAutoSuspendExpiredHosting } from "@/lib/auto-suspend";

function isLocalCronAuthorized(req: Request): boolean {
  const secret = (process.env.SESSION_SECRET || "").trim();
  const provided = (req.headers.get("x-cron-key") || "").trim();
  return Boolean(secret && provided && secret === provided);
}

export async function POST(req: Request) {
  const session = await getSession();
  const isAdmin = session?.role === "admin";
  if (!isAdmin && !isLocalCronAuthorized(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const summary = await runAutoSuspendExpiredHosting();
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menjalankan auto-suspend.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
