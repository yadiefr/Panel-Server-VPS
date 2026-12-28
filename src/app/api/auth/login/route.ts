import { NextResponse } from "next/server";
import { safeStringEqual, setSessionCookie, setSshPasswordCookie } from "@/lib/auth";
import { isDemoMode, verifyClientCredentials } from "@/lib/hestia";
import { verifyDomainOnlyCredentials } from "@/lib/domain-users";
import { verifyPendingOrderCredentials } from "@/lib/orders";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const rl = checkRateLimit(req, "login", 10, 5 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan login. Coba lagi dalam ${rl.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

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

    if (user === adminUser && adminPass && safeStringEqual(pass, adminPass)) {
      await setSessionCookie({ username: adminUser, role: "admin" });
      return NextResponse.json({
        user: { username: adminUser, role: "admin" },
        demoMode: isDemoMode(),
      });
    }

    const validClient = await verifyClientCredentials(user, pass);
    if (!validClient) {
      // Check domain-only user accounts (can only manage Domains, DNS Zone, Nameserver)
      const domainUser = verifyDomainOnlyCredentials(user, pass);
      if (domainUser) {
        const sessionUser = {
          username: domainUser.username,
          role: "domain_only" as const,
          email: domainUser.email,
        };
        await setSessionCookie(sessionUser);
        return NextResponse.json({
          user: sessionUser,
          demoMode: isDemoMode(),
        });
      }

      // Check if user has a registered order awaiting approval (or failed/rejected)
      const order = verifyPendingOrderCredentials(user, pass);
      if (!order) {
        return NextResponse.json(
          { error: "Username atau password salah." },
          { status: 401 }
        );
      }
      const pendingSession = {
        username: order.username,
        role: "client" as const,
        email: order.email,
        pendingOrder: {
          id: order.id,
          domain: order.domain,
          status: order.status,
          packageName: order.packageName,
          diskQuotaMb: order.diskQuotaMb,
          note: order.note,
        },
      };
      await setSessionCookie(pendingSession);
      return NextResponse.json({
        user: pendingSession,
        demoMode: isDemoMode(),
      });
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
