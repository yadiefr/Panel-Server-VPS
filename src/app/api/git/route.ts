import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie, isValidDomain } from "@/lib/auth";
import { changeWebDomainTemplate } from "@/lib/hestia";
import {
  detectLaravelInDir,
  isSafeGitUrl,
  isSafeRelativePath,
  runUserCommand,
  shQuote,
} from "@/lib/ssh";

type GitAction = "clone" | "pull" | "status" | "log" | "fetch" | "checkout" | "branches";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur Git tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json(
      {
        error: "Sesi SSH belum aktif. Masukkan password akun hosting Anda terlebih dahulu.",
        needPassword: true,
      },
      { status: 428 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: GitAction;
      domain?: string;
      subPath?: string;
      repoUrl?: string;
      branch?: string;
    };

    const action = body.action;
    const domain = (body.domain || "").trim().toLowerCase();
    const subPath = (body.subPath || "").trim();

    if (!action) {
      return NextResponse.json({ error: "Aksi Git wajib dipilih." }, { status: 400 });
    }
    if (!isValidDomain(domain)) {
      return NextResponse.json({ error: "Pilih domain tujuan yang valid." }, { status: 400 });
    }
    if (!isSafeRelativePath(subPath)) {
      return NextResponse.json(
        { error: "Subfolder tidak valid (jangan awali dengan / atau pakai ..)." },
        { status: 400 }
      );
    }

    const baseDir = `/home/${session.username}/web/${domain}/public_html`;
    const targetDir = subPath ? `${baseDir}/${subPath}` : baseDir;

    let cmd = "";
    switch (action) {
      case "clone": {
        const repoUrl = (body.repoUrl || "").trim();
        const branch = (body.branch || "").trim();
        if (!isSafeGitUrl(repoUrl)) {
          return NextResponse.json(
            { error: "URL repository tidak valid. Gunakan https://... atau git@..." },
            { status: 400 }
          );
        }
        const branchFlag = branch ? ` -b ${shQuote(branch)}` : "";
        cmd = `mkdir -p ${shQuote(targetDir)} && git clone${branchFlag} ${shQuote(repoUrl)} ${shQuote(targetDir)}`;
        break;
      }
      case "pull":
        cmd = `git -C ${shQuote(targetDir)} pull`;
        break;
      case "status":
        cmd = `git -C ${shQuote(targetDir)} status`;
        break;
      case "log":
        cmd = `git -C ${shQuote(targetDir)} log -n 10 --oneline --decorate`;
        break;
      case "fetch":
        cmd = `git -C ${shQuote(targetDir)} fetch --all --prune`;
        break;
      case "branches":
        cmd = `git -C ${shQuote(targetDir)} branch -a`;
        break;
      case "checkout": {
        const branch = (body.branch || "").trim();
        if (!branch || !/^[a-zA-Z0-9._/\-]+$/.test(branch)) {
          return NextResponse.json({ error: "Nama branch tidak valid." }, { status: 400 });
        }
        cmd = `git -C ${shQuote(targetDir)} checkout ${shQuote(branch)}`;
        break;
      }
      default:
        return NextResponse.json({ error: "Aksi Git tidak dikenali." }, { status: 400 });
    }

    const result = await runUserCommand({
      username: session.username,
      password,
      command: cmd,
      cwd: baseDir,
      timeoutMs: 90_000,
    });

    let detectedFramework: "laravel" | null = null;
    if (
      result.exitCode === 0 &&
      !subPath &&
      (action === "clone" || action === "pull" || action === "checkout")
    ) {
      const isLaravel = await detectLaravelInDir({
        username: session.username,
        password,
        docRoot: baseDir,
      });
      if (isLaravel) {
        await changeWebDomainTemplate(session.username, domain, "laravel").catch(() => {});
        detectedFramework = "laravel";
      }
    }

    return NextResponse.json({ ...result, targetDir, command: cmd, detectedFramework });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menjalankan perintah Git.";
    const isAuth = msg.toLowerCase().includes("autentikasi ssh gagal");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 500 }
    );
  }
}
