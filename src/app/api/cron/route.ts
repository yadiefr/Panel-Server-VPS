import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { addCronJob, deleteCronJob, listCronJobs } from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const jobs = await listCronJobs(session.username);
    return NextResponse.json({ jobs });
  } catch (err) {
    console.error("List cron error:", err);
    return NextResponse.json({ error: "Gagal memuat cron jobs." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      minute?: string;
      hour?: string;
      day?: string;
      month?: string;
      wday?: string;
      command?: string;
    };
    const command = (body.command || "").trim();
    if (!command || command.length > 500) {
      return NextResponse.json(
        { error: "Command cron wajib diisi (maks 500 karakter)." },
        { status: 400 }
      );
    }
    await addCronJob(session.username, {
      minute: (body.minute || "*").trim(),
      hour: (body.hour || "*").trim(),
      day: (body.day || "*").trim(),
      month: (body.month || "*").trim(),
      wday: (body.wday || "*").trim(),
      command,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menambah cron job.";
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
    const { id } = (await req.json()) as { id?: string };
    if (!id) {
      return NextResponse.json({ error: "ID cron job tidak valid." }, { status: 400 });
    }
    await deleteCronJob(session.username, String(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus cron job.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
