import path from "path";
import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie } from "@/lib/auth";
import { normalizeUserPath, sftpWriteFile, withSftp } from "@/lib/ssh";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "File Manager tidak tersedia untuk akun Domain Saja." }, { status: 403 });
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
    const form = await req.formData();
    const targetDir = normalizeUserPath(
      session.username,
      String(form.get("path") || "")
    );
    const files = form.getAll("files").filter((f): f is File => f instanceof File);

    if (files.length === 0) {
      return NextResponse.json({ error: "Pilih minimal 1 file untuk diupload." }, { status: 400 });
    }

    const uploaded: string[] = [];
    await withSftp({ username: session.username, password, timeoutMs: 60_000 }, async (sftp) => {
      for (const file of files) {
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error(`File "${file.name}" melebihi batas 25 MB.`);
        }
        const safeName = path.posix.basename(file.name).replace(/[/\\]/g, "");
        if (!safeName || safeName === "." || safeName === "..") continue;
        const targetFile = normalizeUserPath(
          session.username,
          path.posix.join(targetDir, safeName)
        );
        const buf = Buffer.from(await file.arrayBuffer());
        await sftpWriteFile(sftp, targetFile, buf);
        uploaded.push(safeName);
      }
    });

    return NextResponse.json({ ok: true, uploaded });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengupload file.";
    const isAuth = msg.toLowerCase().includes("autentikasi");
    return NextResponse.json(
      { error: msg, needPassword: isAuth },
      { status: isAuth ? 428 : 400 }
    );
  }
}
