import { NextResponse } from "next/server";
import { getSession, setSshPasswordCookie } from "@/lib/auth";
import { changeClientPassword, verifyClientCredentials } from "@/lib/hestia";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "admin") {
    return NextResponse.json(
      { error: "Password admin dikelola melalui konfigurasi server (.env.local)." },
      { status: 400 }
    );
  }

  try {
    const { currentPassword, newPassword } = (await req.json()) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const curr = currentPassword || "";
    const next = newPassword || "";

    if (!curr || next.length < 8) {
      return NextResponse.json(
        { error: "Password lama wajib diisi dan password baru minimal 8 karakter." },
        { status: 400 }
      );
    }

    const valid = await verifyClientCredentials(session.username, curr);
    if (!valid) {
      return NextResponse.json(
        { error: "Password lama salah." },
        { status: 401 }
      );
    }

    await changeClientPassword(session.username, next);
    await setSshPasswordCookie(next);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengganti password.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
