import { NextResponse } from "next/server";
import { getSession, isValidDomain, isValidUsername } from "@/lib/auth";
import {
  deprovisionDomainFromCloudflare,
  provisionDomainOnCloudflare,
} from "@/lib/cloudflare";
import {
  deleteHostingExpiry,
  extendHostingDays,
  getHostingExpiry,
} from "@/lib/hosting-billing";
import { isRegistrarConfigured, listResellerDomains } from "@/lib/registrar";
import { sendTelegramAlert } from "@/lib/telegram";
import {
  SUPPORTED_PHP_VERSIONS,
  addClientAccount,
  addWebDomain,
  changeClientPackage,
  changeClientPassword,
  changeUserShell,
  deleteClientAccount,
  listClientAccounts,
  listWebDomains,
  suspendClientAccount,
  unsuspendClientAccount,
} from "@/lib/hestia";

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const accounts = await listClientAccounts();
    const resellerDomains = isRegistrarConfigured()
      ? await listResellerDomains(1, 200).catch(() => [])
      : [];
    const resellerMap = new Map(
      resellerDomains.map((d) => [d.name.toLowerCase(), d])
    );

    const enriched = await Promise.all(
      accounts.map(async (acc) => {
        const hostingExp = getHostingExpiry(acc.username, acc.createdAt);
        const doms = await listWebDomains(acc.username).catch(() => []);
        const primaryDomain = doms[0]?.domain || null;
        const regMatch = primaryDomain
          ? resellerMap.get(primaryDomain.toLowerCase())
          : undefined;
        const domainExpiresAt = regMatch?.expires_at || null;
        const domainDaysLeft = domainExpiresAt
          ? Math.ceil((new Date(domainExpiresAt).getTime() - Date.now()) / 86_400_000)
          : null;

        return {
          ...acc,
          primaryDomain,
          hostingExpiresAt: hostingExp.expiresAt,
          hostingDaysLeft: hostingExp.daysLeft,
          domainExpiresAt,
          domainDaysLeft,
        };
      })
    );

    return NextResponse.json({ accounts: enriched });
  } catch (err) {
    console.error("List accounts error:", err);
    return NextResponse.json({ error: "Gagal memuat daftar akun klien." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { username, password, email, pkg, domain, phpVersion, diskQuotaMb } = (await req.json()) as {
      username?: string;
      password?: string;
      email?: string;
      pkg?: string;
      domain?: string;
      phpVersion?: string;
      diskQuotaMb?: number;
    };
    const user = (username || "").trim().toLowerCase();
    const pass = password || "";
    const mail = (email || "").trim().toLowerCase();
    const cleanDomain = (domain || "").trim().toLowerCase();
    const php = (phpVersion || "8.3").trim();
    const quotaMb = Number.isFinite(Number(diskQuotaMb))
      ? Math.max(0, Math.min(102400, Math.round(Number(diskQuotaMb))))
      : 0;

    if (!isValidUsername(user)) {
      return NextResponse.json(
        { error: "Username harus diawali huruf kecil, 3-16 karakter (huruf kecil, angka, underscore)." },
        { status: 400 }
      );
    }
    if (pass.length < 8) {
      return NextResponse.json(
        { error: "Password minimal 8 karakter." },
        { status: 400 }
      );
    }
    if (!mail.includes("@")) {
      return NextResponse.json({ error: "Email tidak valid." }, { status: 400 });
    }
    if (cleanDomain && !isValidDomain(cleanDomain)) {
      return NextResponse.json(
        { error: "Format domain tidak valid (contoh: tokoklien.com)." },
        { status: 400 }
      );
    }
    if (
      cleanDomain &&
      !SUPPORTED_PHP_VERSIONS.includes(php as (typeof SUPPORTED_PHP_VERSIONS)[number])
    ) {
      return NextResponse.json({ error: "Versi PHP tidak didukung." }, { status: 400 });
    }

    const appliedPackage = await addClientAccount(user, pass, mail, pkg || "default", quotaMb);
    void sendTelegramAlert(
      `<b>Cloud IF23 — Klien Baru</b>\nUser: <code>${user}</code>\nEmail: ${mail}\nPaket: <code>${appliedPackage}</code>`
    );

    let domainWarning: string | null = null;
    let cloudflare = null;
    if (cleanDomain) {
      try {
        await addWebDomain(user, cleanDomain, php);
        cloudflare = await provisionDomainOnCloudflare(cleanDomain);
      } catch (domErr) {
        domainWarning =
          domErr instanceof Error
            ? domErr.message
            : "Domain gagal ditambahkan.";
      }
    }

    return NextResponse.json({
      ok: true,
      username: user,
      package: appliedPackage,
      diskQuotaMb: quotaMb,
      domain: cleanDomain || null,
      domainWarning,
      cloudflare,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal membuat akun klien.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { username, shell, password, action, diskQuotaMb, extendDays } = (await req.json()) as {
      username?: string;
      shell?: "bash" | "nologin";
      password?: string;
      action?: "suspend" | "unsuspend";
      diskQuotaMb?: number;
      extendDays?: number;
    };
    const user = (username || "").trim().toLowerCase();
    if (!user || !isValidUsername(user)) {
      return NextResponse.json({ error: "Username tidak valid." }, { status: 400 });
    }
    const adminName = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
    if (user === "admin" || user === adminName) {
      return NextResponse.json(
        { error: "Akun admin tidak dapat diubah dari menu ini." },
        { status: 400 }
      );
    }

    if (action === "suspend") {
      await suspendClientAccount(user);
      void sendTelegramAlert(`<b>Cloud IF23</b> — Akun <code>${user}</code> disuspend.`);
      return NextResponse.json({ ok: true, username: user, suspended: true });
    }
    if (action === "unsuspend") {
      await unsuspendClientAccount(user);
      void sendTelegramAlert(`<b>Cloud IF23</b> — Akun <code>${user}</code> diaktifkan kembali.`);
      return NextResponse.json({ ok: true, username: user, suspended: false });
    }
    if (typeof extendDays === "number" && Number.isFinite(extendDays) && extendDays > 0) {
      const days = Math.min(365, Math.round(extendDays));
      const all = await listClientAccounts().catch(() => []);
      const found = all.find((a) => a.username === user);
      const updated = extendHostingDays(user, days, found?.createdAt);

      let unsuspended = false;
      if (found?.suspended) {
        await unsuspendClientAccount(user).catch(() => {});
        unsuspended = true;
        void sendTelegramAlert(
          `<b>Cloud IF23</b> — Hosting <code>${user}</code> diperpanjang +${days} hari & otomatis diaktifkan kembali.`
        );
      }

      const daysLeft = Math.ceil(
        (new Date(updated.expiresAt).getTime() - Date.now()) / 86_400_000
      );
      return NextResponse.json({
        ok: true,
        username: user,
        hostingExpiresAt: updated.expiresAt,
        hostingDaysLeft: daysLeft,
        unsuspended,
      });
    }

    if (typeof diskQuotaMb === "number" && Number.isFinite(diskQuotaMb)) {
      const clamped = Math.max(0, Math.min(102400, Math.round(diskQuotaMb)));
      const applied = await changeClientPackage(user, clamped);
      return NextResponse.json({
        ok: true,
        username: user,
        package: applied,
        diskQuotaMb: clamped,
      });
    }

    if (typeof password === "string") {
      if (password.length < 8) {
        return NextResponse.json(
          { error: "Password baru minimal 8 karakter." },
          { status: 400 }
        );
      }
      await changeClientPassword(user, password);
      return NextResponse.json({ ok: true, username: user, passwordReset: true });
    }

    const targetShell = shell === "nologin" ? "nologin" : "bash";
    await changeUserShell(user, targetShell);
    return NextResponse.json({ ok: true, username: user, shell: targetShell });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui akun klien.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { username } = (await req.json()) as { username?: string };
    const user = (username || "").trim().toLowerCase();
    if (!user || user === "admin") {
      return NextResponse.json({ error: "Username tidak valid." }, { status: 400 });
    }

    // Grab client's domains before deleting the account so we can clean them from Cloudflare too
    let userDomains: string[] = [];
    try {
      const domList = await listWebDomains(user);
      userDomains = domList.map((d) => d.domain);
    } catch {
      userDomains = [];
    }

    await deleteClientAccount(user);
    deleteHostingExpiry(user);
    void sendTelegramAlert(
      `<b>Cloud IF23 — Klien Dihapus</b>\nUser: <code>${user}</code>\nDomain: ${userDomains.length ? userDomains.join(", ") : "-"}`
    );

    const cloudflareResults = [];
    for (const dom of userDomains) {
      const cfRes = await deprovisionDomainFromCloudflare(dom);
      cloudflareResults.push(cfRes);
    }

    return NextResponse.json({
      ok: true,
      deletedDomains: userDomains,
      cloudflareResults,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus akun klien.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
