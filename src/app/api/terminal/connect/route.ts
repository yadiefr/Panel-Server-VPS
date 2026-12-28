import { NextResponse } from "next/server";
import { getSession, setSshPasswordCookie } from "@/lib/auth";
import { runUserCommand } from "@/lib/ssh";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Terminal tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  try {
    const { password } = (await req.json()) as { password?: string };
    if (!password) {
      return NextResponse.json(
        { error: "Password akun hosting wajib diisi." },
        { status: 400 }
      );
    }

    const res = await runUserCommand({
      username: session.username,
      password,
      command: "pwd",
      timeoutMs: 10_000,
    });

    await setSshPasswordCookie(password);
    return NextResponse.json({
      ok: true,
      username: session.username,
      cwd: res.cwd,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal terhubung ke SSH.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }
}
