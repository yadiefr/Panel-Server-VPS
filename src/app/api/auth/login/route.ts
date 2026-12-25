import { NextResponse } from "next/server";
import { setSessionCookie, setSshPasswordCookie } from "@/lib/auth";
import { isDemoMode, verifyClientCredentials } from "@/lib/hestia";

export async function POST(req: Request) {
  try {
    const { username, password } = (await req.json()) as {
      username?: string;
      password?: string;
    };
    const user = (username || "").trim().toLowerCase();
    const pass = password || "";

    if (!user || !pass) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const adminUser = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
    const adminPass = process.env.ADMIN_PASSWORD || "";

    if (user === adminUser && adminPass && pass === adminPass) {
      await setSessionCookie({ username: adminUser, role: "admin" });
      return NextResponse.json({
        user: { username: adminUser, role: "admin" },
        demoMode: isDemoMode(),
      });
    }

    const validClient = await verifyClientCredentials(user, pass);
    if (!validClient) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    await setSessionCookie({ username: user, role: "client" });
    await setSshPasswordCookie(pass);
    return NextResponse.json({
      user: { username: user, role: "client" },
      demoMode: isDemoMode(),
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat login." },
      { status: 500 }
    );
  }
}
