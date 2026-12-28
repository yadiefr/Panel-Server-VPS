import path from "path";
import { NextResponse } from "next/server";
import { getSession, getSshPasswordFromCookie } from "@/lib/auth";
import { normalizeUserPath, sftpReadFile, withSftp } from "@/lib/ssh";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "File Manager tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const password = await getSshPasswordFromCookie();
  if (!password) {
    return NextResponse.json({ error: "Sesi SSH belum aktif." }, { status: 428 });
  }

  try {
    const url = new URL(req.url);
    const filePath = normalizeUserPath(
      session.username,
      url.searchParams.get("path") || ""
    );
    const fileName = path.posix.basename(filePath);

    const buf = await withSftp({ username: session.username, password }, (sftp) =>
      sftpReadFile(sftp, filePath, 25 * 1024 * 1024)
    );

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName.replace(/"/g, "")}"`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal mengunduh file.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
