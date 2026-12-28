import path from "path";
import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie } from "@/lib/auth";
import { changeWebDomainTemplate } from "@/lib/hestia";
import {
  detectLaravelInDir,
  getUserWebRoot,
  normalizeUserPath,
  runUserCommand,
  sftpMkdir,
  sftpReaddir,
  sftpReadFile,
  sftpRename,
  sftpUnlink,
  sftpWriteFile,
  shQuote,
  withSftp,
} from "@/lib/ssh";

const PROTECTED_DOMAIN_FOLDERS = new Set([
  "cgi-bin",
  "document_errors",
  "logs",
  "private",
  "public_html",
  "stats",
]);

function isProtectedSystemFolder(username: string, targetPath: string): boolean {
  const home = `/home/${username}`;
  const webRoot = getUserWebRoot(username);
  if (targetPath === home || targetPath === webRoot) return true;
  if (!targetPath.startsWith(`${webRoot}/`)) return false;
  const rel = targetPath.slice(webRoot.length + 1).replace(/\/+$/, "");
  const parts = rel.split("/").filter(Boolean);
  // /home/<user>/web/<domain>
  if (parts.length === 1) return true;
  // /home/<user>/web/<domain>/<protected>
  if (parts.length === 2 && PROTECTED_DOMAIN_FOLDERS.has(parts[1])) return true;
  return false;
}

function isValidEntryName(name: string): boolean {
  const n = name.trim();
  return Boolean(n && n !== "." && n !== ".." && !n.includes("/") && !n.includes("\\"));
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json(
      {
        error: "Sesi File Manager belum aktif. Masukkan password akun hosting Anda.",
        needPassword: true,
      },
      { status: 428 }
    );
  }

  try {
    const url = new URL(req.url);
    const requestedPath = url.searchParams.get("path") || undefined;
    const currentPath = normalizeUserPath(session.username, requestedPath);

    const entries = await withSftp({ username: session.username, password }, (sftp) =>
      sftpReaddir(sftp, currentPath)
    );

    return NextResponse.json({
      path: currentPath,
      home: getUserWebRoot(session.username),
      entries,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memuat folder.";
    const isAuth = msg.toLowerCase().includes("autentikasi");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 400 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur hosting tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json(
      {
        error: "Sesi File Manager belum aktif. Masukkan password akun hosting Anda.",
        needPassword: true,
      },
      { status: 428 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "mkdir" | "createFile" | "rename" | "delete" | "readFile" | "writeFile" | "extract";
      path?: string;
      name?: string;
      oldName?: string;
      newName?: string;
      isDir?: boolean;
      content?: string;
    };

    const dirPath = normalizeUserPath(session.username, body.path);

    switch (body.action) {
      case "mkdir": {
        const name = (body.name || "").trim();
        if (!isValidEntryName(name)) {
          return NextResponse.json({ error: "Nama folder tidak valid." }, { status: 400 });
        }
        const target = normalizeUserPath(session.username, path.posix.join(dirPath, name));
        await withSftp({ username: session.username, password }, (sftp) =>
          sftpMkdir(sftp, target)
        );
        return NextResponse.json({ ok: true });
      }

      case "createFile": {
        const name = (body.name || "").trim();
        if (!isValidEntryName(name)) {
          return NextResponse.json({ error: "Nama file tidak valid." }, { status: 400 });
        }
        const target = normalizeUserPath(session.username, path.posix.join(dirPath, name));
        await withSftp({ username: session.username, password }, (sftp) =>
          sftpWriteFile(sftp, target, Buffer.from("", "utf8"))
        );
        return NextResponse.json({ ok: true });
      }

      case "rename": {
        const oldName = (body.oldName || "").trim();
        const newName = (body.newName || "").trim();
        if (!isValidEntryName(oldName) || !isValidEntryName(newName)) {
          return NextResponse.json({ error: "Nama file/folder tidak valid." }, { status: 400 });
        }
        const oldTarget = normalizeUserPath(session.username, path.posix.join(dirPath, oldName));
        if (isProtectedSystemFolder(session.username, oldTarget)) {
          return NextResponse.json(
            { error: `Folder sistem "${oldName}" dilindungi dan tidak dapat diubah namanya.` },
            { status: 403 }
          );
        }
        const newTarget = normalizeUserPath(session.username, path.posix.join(dirPath, newName));
        await withSftp({ username: session.username, password }, (sftp) =>
          sftpRename(sftp, oldTarget, newTarget)
        );
        return NextResponse.json({ ok: true });
      }

      case "delete": {
        const name = (body.name || "").trim();
        if (!isValidEntryName(name)) {
          return NextResponse.json({ error: "Nama file/folder tidak valid." }, { status: 400 });
        }
        const target = normalizeUserPath(session.username, path.posix.join(dirPath, name));
        if (isProtectedSystemFolder(session.username, target)) {
          return NextResponse.json(
            { error: `Folder sistem "${name}" dilindungi dan tidak dapat dihapus.` },
            { status: 403 }
          );
        }
        if (body.isDir) {
          const res = await runUserCommand({
            username: session.username,
            password,
            command: `rm -rf -- ${shQuote(target)}`,
            timeoutMs: 30_000,
          });
          if (res.exitCode !== 0) {
            return NextResponse.json(
              { error: res.stderr || "Gagal menghapus folder." },
              { status: 400 }
            );
          }
        } else {
          await withSftp({ username: session.username, password }, (sftp) =>
            sftpUnlink(sftp, target)
          );
        }
        return NextResponse.json({ ok: true });
      }

      case "readFile": {
        const target = normalizeUserPath(session.username, body.path);
        const buf = await withSftp({ username: session.username, password }, (sftp) =>
          sftpReadFile(sftp, target, 1024 * 1024)
        );
        return NextResponse.json({ path: target, content: buf.toString("utf8") });
      }

      case "writeFile": {
        const target = normalizeUserPath(session.username, body.path);
        const content = typeof body.content === "string" ? body.content : "";
        await withSftp({ username: session.username, password }, (sftp) =>
          sftpWriteFile(sftp, target, Buffer.from(content, "utf8"))
        );
        return NextResponse.json({ ok: true });
      }

      case "extract": {
        const name = (body.name || "").trim();
        if (!isValidEntryName(name)) {
          return NextResponse.json({ error: "Nama arsip tidak valid." }, { status: 400 });
        }
        const archivePath = normalizeUserPath(session.username, path.posix.join(dirPath, name));
        const lower = name.toLowerCase();
        let cmd = "";
        if (lower.endsWith(".zip")) {
          cmd = `unzip -o ${shQuote(archivePath)} -d ${shQuote(dirPath)}`;
        } else if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
          cmd = `tar -xzf ${shQuote(archivePath)} -C ${shQuote(dirPath)}`;
        } else if (lower.endsWith(".tar")) {
          cmd = `tar -xf ${shQuote(archivePath)} -C ${shQuote(dirPath)}`;
        } else {
          return NextResponse.json(
            { error: "Format arsip didukung: .zip, .tar.gz, .tgz, .tar" },
            { status: 400 }
          );
        }
        const res = await runUserCommand({
          username: session.username,
          password,
          command: cmd,
          cwd: dirPath,
          timeoutMs: 60_000,
        });
        if (res.exitCode !== 0) {
          return NextResponse.json(
            { error: res.stderr || res.stdout || "Gagal mengekstrak arsip." },
            { status: 400 }
          );
        }
        let detectedFramework: "laravel" | null = null;
        const match = dirPath.match(/^\/home\/[^/]+\/web\/([^/]+)\/public_html$/);
        if (match) {
          const isLaravel = await detectLaravelInDir({
            username: session.username,
            password,
            docRoot: dirPath,
          });
          if (isLaravel) {
            await changeWebDomainTemplate(session.username, match[1], "laravel").catch(() => {});
            detectedFramework = "laravel";
          }
        }
        return NextResponse.json({ ok: true, output: res.stdout, detectedFramework });
      }

      default:
        return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memproses operasi file.";
    const isAuth = msg.toLowerCase().includes("autentikasi");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 400 }
    );
  }
}
