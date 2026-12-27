import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const filename = (searchParams.get("file") || "").trim();

  if (
    !filename ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("..") ||
    !filename.startsWith(`${session.username}.`) ||
    !filename.endsWith(".tar")
  ) {
    return NextResponse.json({ error: "Nama file backup tidak valid." }, { status: 400 });
  }

  const fullPath = path.join("/backup", filename);
  try {
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "File backup tidak ditemukan." }, { status: 404 });
    }
    fs.accessSync(fullPath, fs.constants.R_OK);
  } catch {
    return NextResponse.json(
      {
        error:
          "File backup tidak dapat dibaca langsung oleh panel (izin folder /backup). Gunakan tombol Restore atau unduh via SFTP/admin.",
      },
      { status: 403 }
    );
  }

  const stat = fs.statSync(fullPath);
  const nodeStream = fs.createReadStream(fullPath);
  const webStream = new ReadableStream({
    start(controller) {
      nodeStream.on("data", (chunk) => controller.enqueue(chunk));
      nodeStream.on("end", () => controller.close());
      nodeStream.on("error", (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });

  return new Response(webStream, {
    headers: {
      "Content-Type": "application/x-tar",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(stat.size),
    },
  });
}
