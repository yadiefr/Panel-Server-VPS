import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createBackup, listBackups } from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const backups = await listBackups(session.username);
    return NextResponse.json({ backups });
  } catch (err) {
    console.error("List backups error:", err);
    return NextResponse.json({ error: "Gagal memuat daftar backup." }, { status: 500 });
  }
}

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await createBackup(session.username);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat backup.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
