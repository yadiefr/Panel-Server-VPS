import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  addDatabase,
  deleteDatabase,
  listClientAccounts,
  listDatabases,
} from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  try {
    if (session.role === "admin") {
      const clients = await listClientAccounts();
      const nested = await Promise.all(
        clients.map(async (c) => {
          const dbs = await listDatabases(c.username).catch(() => []);
          return dbs.map((db) => ({ owner: c.username, ...db }));
        })
      );
      const clientDatabases = nested.flat();
      return NextResponse.json({
        isAdmin: true,
        totalClients: clients.length,
        totalDatabases: clientDatabases.length,
        clientDatabases,
        databases: [],
        prefix: "",
        phpMyAdminUrl:
          process.env.NEXT_PUBLIC_PHPMYADMIN_URL ||
          "https://db.cloudcomputingif23.my.id/phpmyadmin/",
      });
    }

    const databases = await listDatabases(session.username);
    return NextResponse.json({
      isAdmin: false,
      databases,
      prefix: `${session.username}_`,
      phpMyAdminUrl:
        process.env.NEXT_PUBLIC_PHPMYADMIN_URL ||
        "https://db.cloudcomputingif23.my.id/phpmyadmin/",
    });
  } catch (err) {
    console.error("List databases error:", err);
    return NextResponse.json({ error: "Gagal memuat daftar database." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }
  if (session.role === "admin") {
    return NextResponse.json(
      { error: "Akun admin hanya melihat ringkasan database klien." },
      { status: 403 }
    );
  }
  try {
    const { dbName, dbUser, dbPassword } = (await req.json()) as {
      dbName?: string;
      dbUser?: string;
      dbPassword?: string;
    };
    const name = (dbName || "").trim().toLowerCase();
    const user = (dbUser || "").trim().toLowerCase();
    const pass = dbPassword || "";

    if (!/^[a-z0-9_]{2,24}$/.test(name) || !/^[a-z0-9_]{2,24}$/.test(user)) {
      return NextResponse.json(
        { error: "Nama database dan user hanya boleh huruf kecil, angka, dan underscore (2-24 karakter)." },
        { status: 400 }
      );
    }
    if (pass.length < 8) {
      return NextResponse.json(
        { error: "Password database minimal 8 karakter." },
        { status: 400 }
      );
    }

    await addDatabase(session.username, name, user, pass);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat database.";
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
    const { database } = (await req.json()) as { database?: string };
    const clean = (database || "").trim();
    if (!clean) {
      return NextResponse.json({ error: "Nama database wajib diisi." }, { status: 400 });
    }
    await deleteDatabase(session.username, clean);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus database.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
