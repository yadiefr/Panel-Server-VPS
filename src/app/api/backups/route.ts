import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createBackup,
  deleteBackup,
  getUserStats,
  listBackups,
  restoreBackup,
} from "@/lib/hestia";

function isSafeBackupName(filename: string, username: string): boolean {
  if (!filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) {
    return false;
  }
  return filename.startsWith(`${username}.`) && filename.endsWith(".tar");
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const [backups, stats] = await Promise.all([
      listBackups(session.username),
      getUserStats(session.username).catch(() => null),
    ]);
    const limit = stats && stats.backupsLimit > 0 ? stats.backupsLimit : 1;
    return NextResponse.json({ backups, limit });
  } catch (err) {
    console.error("List backups error:", err);
    return NextResponse.json({ error: "Gagal memuat daftar backup." }, { status: 500 });
  }
}

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const [backups, stats] = await Promise.all([
      listBackups(session.username),
      getUserStats(session.username).catch(() => null),
    ]);
    const limit = stats && stats.backupsLimit > 0 ? stats.backupsLimit : 1;
    if (backups.length >= limit) {
      return NextResponse.json(
        {
          error: `Batas backup tercapai (${backups.length}/${limit}). Hapus backup lama terlebih dahulu untuk membuat backup baru.`,
        },
        { status: 400 }
      );
    }
    await createBackup(session.username);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat backup.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const { filename } = (await req.json()) as { filename?: string };
    const clean = (filename || "").trim();
    if (!isSafeBackupName(clean, session.username)) {
      return NextResponse.json({ error: "Nama file backup tidak valid." }, { status: 400 });
    }
    await restoreBackup(session.username, clean);
    return NextResponse.json({ ok: true, restored: clean });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal me-restore backup.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const clean = (searchParams.get("file") || "").trim();
    if (!isSafeBackupName(clean, session.username)) {
      return NextResponse.json({ error: "Nama file backup tidak valid." }, { status: 400 });
    }
    await deleteBackup(session.username, clean);
    return NextResponse.json({ ok: true, deleted: clean });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus backup.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
