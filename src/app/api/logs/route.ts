import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie, isValidDomain } from "@/lib/auth";
import { runUserCommand, shQuote } from "@/lib/ssh";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json(
      {
        error: "Sesi belum aktif. Masukkan password akun hosting Anda untuk membaca log.",
        needPassword: true,
      },
      { status: 428 }
    );
  }

  try {
    const url = new URL(req.url);
    const domain = (url.searchParams.get("domain") || "").trim().toLowerCase();
    const type = url.searchParams.get("type") === "nginx" ? "nginx" : "laravel";
    const lines = Math.min(300, Math.max(20, Number(url.searchParams.get("lines") || 100)));

    if (!isValidDomain(domain)) {
      return NextResponse.json({ error: "Pilih domain yang valid." }, { status: 400 });
    }

    const logPath =
      type === "laravel"
        ? `/home/${session.username}/web/${domain}/public_html/storage/logs/laravel.log`
        : `/home/${session.username}/web/${domain}/logs/${domain}.error.log`;

    const res = await runUserCommand({
      username: session.username,
      password,
      command: `if [ -f ${shQuote(logPath)} ]; then tail -n ${lines} ${shQuote(logPath)}; else echo "__LOG_NOT_FOUND__"; fi`,
      timeoutMs: 15_000,
    });

    if (res.stdout.includes("__LOG_NOT_FOUND__")) {
      return NextResponse.json({
        logPath,
        exists: false,
        content: "",
      });
    }

    return NextResponse.json({
      logPath,
      exists: true,
      content: res.stdout || res.stderr || "",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membaca log.";
    const isAuth = msg.toLowerCase().includes("autentikasi");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 500 }
    );
  }
}
