import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie } from "@/lib/auth";
import { runUserCommand } from "@/lib/ssh";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Terminal tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json(
      {
        error: "Sesi SSH belum aktif. Masukkan password akun hosting Anda untuk menghubungkan Terminal.",
        needPassword: true,
      },
      { status: 428 }
    );
  }

  try {
    const { command, cwd } = (await req.json()) as {
      command?: string;
      cwd?: string;
    };
    const cmd = (command || "").trim();
    if (!cmd) {
      return NextResponse.json({ error: "Perintah tidak boleh kosong." }, { status: 400 });
    }
    if (cmd.length > 2000) {
      return NextResponse.json({ error: "Perintah terlalu panjang." }, { status: 400 });
    }

    const result = await runUserCommand({
      username: session.username,
      password,
      command: cmd,
      cwd,
      timeoutMs: 60_000,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menjalankan perintah.";
    const isAuth = msg.toLowerCase().includes("autentikasi ssh gagal");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 500 }
    );
  }
}
