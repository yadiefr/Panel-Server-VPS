import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isDemoMode } from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ user: null, demoMode: isDemoMode() }, { status: 401 });
  }
  return NextResponse.json({ user: session, demoMode: isDemoMode() });
}
