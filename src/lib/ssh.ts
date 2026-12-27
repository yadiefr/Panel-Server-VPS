import { Client, type SFTPWrapper } from "ssh2";
import path from "path";

export interface SshExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd: string;
}

export interface FileEntry {
  name: string;
  type: "dir" | "file" | "link";
  size: number;
  mtime: number;
  permissions: string;
}

const MAX_OUTPUT_BYTES = 64 * 1024;
const CWD_MARKER = "__HP_CWD_MARKER_9f3a__";

export function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function isSafeGitUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return (
    /^https:\/\/[^\s]+$/.test(trimmed) ||
    /^http:\/\/[^\s]+$/.test(trimmed) ||
    /^git@[a-zA-Z0-9._-]+:[a-zA-Z0-9._/-]+(\.git)?$/.test(trimmed)
  );
}

export function isSafeRelativePath(p: string): boolean {
  const trimmed = p.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/") || trimmed.includes("..")) return false;
  return /^[a-zA-Z0-9._/\-]+$/.test(trimmed);
}

export async function runUserCommand(opts: {
  username: string;
  password: string;
  command: string;
  cwd?: string;
  timeoutMs?: number;
}): Promise<SshExecResult> {
  const host = process.env.SSH_HOST || "127.0.0.1";
  const port = Number(process.env.SSH_PORT || 22);
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const startCwd = opts.cwd?.trim() || "";

  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;
    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        conn.end();
        reject(new Error(`Perintah melewati batas waktu (${Math.round(timeoutMs / 1000)} detik).`));
      }
    }, timeoutMs);

    function finish(err?: Error, result?: SshExecResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      conn.end();
      if (err) reject(err);
      else if (result) resolve(result);
    }

    conn
      .on("ready", () => {
        const cdPrefix = startCwd ? `cd ${shQuote(startCwd)} 2>/dev/null || cd ~; ` : `cd ~; `;
        const wrapped = `${cdPrefix}${opts.command}\n__hp_ec=$?\necho ""\necho "${CWD_MARKER}$(pwd)"\nexit $__hp_ec`;

        conn.exec(wrapped, (err, stream) => {
          if (err) {
            finish(err);
            return;
          }
          stream
            .on("close", (code: number | null) => {
              let finalCwd = startCwd || `~`;
              const markerIdx = stdout.lastIndexOf(CWD_MARKER);
              if (markerIdx !== -1) {
                const after = stdout.slice(markerIdx + CWD_MARKER.length).trim();
                const firstLine = after.split(/\r?\n/)[0]?.trim();
                if (firstLine) finalCwd = firstLine;
                stdout = stdout.slice(0, markerIdx).replace(/\r?\n$/, "");
              }
              finish(undefined, {
                stdout,
                stderr,
                exitCode: typeof code === "number" ? code : 0,
                cwd: finalCwd,
              });
            })
            .on("data", (data: Buffer) => {
              if (stdout.length < MAX_OUTPUT_BYTES) {
                stdout += data.toString("utf8");
              }
            })
            .stderr.on("data", (data: Buffer) => {
              if (stderr.length < MAX_OUTPUT_BYTES) {
                stderr += data.toString("utf8");
              }
            });
        });
      })
      .on("error", (err) => {
        const msg = err.message || "Gagal terhubung ke SSH.";
        if (msg.toLowerCase().includes("authentication")) {
          finish(
            new Error(
              "Autentikasi SSH gagal. Pastikan username/password benar dan akses Shell (bash) sudah aktif di akun hosting."
            )
          );
        } else {
          finish(new Error(`SSH error: ${msg}`));
        }
      })
      .connect({
        host,
        port,
        username: opts.username,
        password: opts.password,
        readyTimeout: 10_000,
      });
  });
}

/* ===========================
   ISOLATED PER-USER SFTP HELPERS
   =========================== */

export function getUserWebRoot(username: string): string {
  return `/home/${username}/web`;
}

export function normalizeUserPath(username: string, requested?: string): string {
  const webRoot = getUserWebRoot(username);
  if (!requested || !requested.trim() || requested.trim() === "~") {
    return webRoot;
  }
  const clean = requested.trim().replace(/^~(?=\/|$)/, webRoot);
  const resolved = path.posix.normalize(clean.startsWith("/") ? clean : `${webRoot}/${clean}`);
  if (resolved === webRoot || resolved.startsWith(`${webRoot}/`)) {
    return resolved;
  }
  return webRoot;
}

function formatMode(mode: number | undefined): string {
  if (!mode) return "0644";
  return (mode & 0o777).toString(8).padStart(4, "0");
}

export async function withSftp<T>(
  opts: { username: string; password: string; timeoutMs?: number },
  fn: (sftp: SFTPWrapper, home: string) => Promise<T>
): Promise<T> {
  const host = process.env.SSH_HOST || "127.0.0.1";
  const port = Number(process.env.SSH_PORT || 22);
  const home = `/home/${opts.username}`;
  const timeoutMs = opts.timeoutMs ?? 25_000;

  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        conn.end();
        reject(new Error("Koneksi SFTP melewati batas waktu."));
      }
    }, timeoutMs);

    const finish = (err?: unknown, value?: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      conn.end();
      if (err) reject(err);
      else resolve(value as T);
    };

    conn
      .on("ready", () => {
        conn.sftp((err, sftp) => {
          if (err) {
            finish(new Error(`SFTP gagal dimulai: ${err.message}`));
            return;
          }
          fn(sftp, home)
            .then((res) => finish(undefined, res))
            .catch((e) => finish(e));
        });
      })
      .on("error", (err) => {
        const msg = err.message || "Gagal terhubung ke SFTP.";
        if (msg.toLowerCase().includes("authentication")) {
          finish(
            new Error(
              "Autentikasi SSH/SFTP gagal. Pastikan password benar dan akses SSH sudah aktif."
            )
          );
        } else {
          finish(new Error(`SFTP error: ${msg}`));
        }
      })
      .connect({
        host,
        port,
        username: opts.username,
        password: opts.password,
        readyTimeout: 10_000,
      });
  });
}

export function sftpReaddir(sftp: SFTPWrapper, dirPath: string): Promise<FileEntry[]> {
  return new Promise((resolve, reject) => {
    sftp.readdir(dirPath, (err, list) => {
      if (err) return reject(new Error(`Gagal membuka folder: ${err.message}`));
      const entries: FileEntry[] = list
        .filter((item) => item.filename !== "." && item.filename !== "..")
        .map((item) => {
          const isDir = item.attrs.isDirectory();
          const isLink = item.attrs.isSymbolicLink();
          return {
            name: item.filename,
            type: (isDir ? "dir" : isLink ? "link" : "file") as FileEntry["type"],
            size: item.attrs.size ?? 0,
            mtime: (item.attrs.mtime ?? 0) * 1000,
            permissions: formatMode(item.attrs.mode),
          };
        })
        .sort((a, b) => {
          if (a.type === "dir" && b.type !== "dir") return -1;
          if (a.type !== "dir" && b.type === "dir") return 1;
          return a.name.localeCompare(b.name);
        });
      resolve(entries);
    });
  });
}

export function sftpReadFile(
  sftp: SFTPWrapper,
  filePath: string,
  maxBytes = 1024 * 1024
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    sftp.stat(filePath, (statErr, stats) => {
      if (statErr) return reject(new Error(`File tidak ditemukan: ${statErr.message}`));
      if (stats.size > maxBytes) {
        return reject(new Error("Ukuran file terlalu besar untuk editor web (maks 1 MB). Gunakan Download."));
      }
      sftp.readFile(filePath, (err, buf) => {
        if (err) return reject(new Error(`Gagal membaca file: ${err.message}`));
        resolve(buf);
      });
    });
  });
}

export function sftpWriteFile(
  sftp: SFTPWrapper,
  filePath: string,
  content: Buffer
): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.writeFile(filePath, content, (err) => {
      if (err) return reject(new Error(`Gagal menyimpan file: ${err.message}`));
      resolve();
    });
  });
}

export function sftpMkdir(sftp: SFTPWrapper, dirPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.mkdir(dirPath, (err) => {
      if (err) return reject(new Error(`Gagal membuat folder: ${err.message}`));
      resolve();
    });
  });
}

export function sftpRename(
  sftp: SFTPWrapper,
  oldPath: string,
  newPath: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.rename(oldPath, newPath, (err) => {
      if (err) return reject(new Error(`Gagal mengubah nama: ${err.message}`));
      resolve();
    });
  });
}

export function sftpUnlink(sftp: SFTPWrapper, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.unlink(filePath, (err) => {
      if (err) return reject(new Error(`Gagal menghapus file: ${err.message}`));
      resolve();
    });
  });
}

export async function detectLaravelInDir(opts: {
  username: string;
  password: string;
  docRoot: string;
}): Promise<boolean> {
  try {
    const res = await runUserCommand({
      username: opts.username,
      password: opts.password,
      command: `test -f ${shQuote(`${opts.docRoot}/artisan`)} && test -f ${shQuote(`${opts.docRoot}/public/index.php`)} && echo "IS_LARAVEL"`,
      cwd: opts.docRoot,
      timeoutMs: 10_000,
    });
    return res.stdout.includes("IS_LARAVEL");
  } catch {
    return false;
  }
}
