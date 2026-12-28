import crypto from "crypto";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getUserWebRoot, normalizeUserPath } from "@/lib/ssh";
import { listWebDomains } from "@/lib/hestia";
import {
  provisionNodeProxyOnCloudflare,
  removeNodeProxyFromCloudflare,
} from "@/lib/cloudflare";

export interface NodeProject {
  id: string;
  owner: string;
  name: string;
  domain: string;
  cwd: string;
  startCmd: string;
  port: number;
  envText: string;
  pid: number | null;
  createdAt: string;
  startedAt: string | null;
}

const DATA_DIR = path.join(process.cwd(), "data");
const REGISTRY_FILE = path.join(DATA_DIR, "node-projects.json");
const LOGS_DIR = path.join(DATA_DIR, "node-logs");

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
}

function readProjects(): NodeProject[] {
  ensureDirs();
  if (!fs.existsSync(REGISTRY_FILE)) return [];
  try {
    const raw = fs.readFileSync(REGISTRY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeProjects(list: NodeProject[]) {
  ensureDirs();
  fs.writeFileSync(REGISTRY_FILE, JSON.stringify(list, null, 2), "utf8");
}

function isPidRunning(pid: number | null): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function getLogPath(id: string): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(LOGS_DIR, `${safeId}.log`);
}

function parseEnvText(envText: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of envText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      env[key] = val;
    }
  }
  return env;
}

function startProjectProcess(project: NodeProject): number {
  ensureDirs();
  const logFile = getLogPath(project.id);
  const outFd = fs.openSync(logFile, "a");

  fs.writeSync(
    outFd,
    `\n=== [${new Date().toISOString()}] Starting "${project.name}" on port ${project.port}: ${project.startCmd} ===\n`
  );

  const customEnv = parseEnvText(project.envText || "");
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...customEnv,
    PORT: String(project.port),
    NODE_ENV:
      customEnv.NODE_ENV === "development" ||
      customEnv.NODE_ENV === "test" ||
      customEnv.NODE_ENV === "production"
        ? customEnv.NODE_ENV
        : "production",
  };
  const child = spawn("/bin/bash", ["-lc", project.startCmd], {
    cwd: project.cwd,
    detached: true,
    stdio: ["ignore", outFd, outFd],
    env: childEnv,
  });

  child.unref();
  fs.closeSync(outFd);

  if (!child.pid) {
    throw new Error("Gagal memulai proses Node.js.");
  }
  return child.pid;
}

function stopProjectProcess(pid: number | null) {
  if (!pid || !isPidRunning(pid)) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // already dead
    }
  }
}

function toPublicProject(p: NodeProject) {
  const running = isPidRunning(p.pid);
  return {
    id: p.id,
    owner: p.owner,
    name: p.name,
    domain: p.domain,
    cwd: p.cwd,
    startCmd: p.startCmd,
    port: p.port,
    envText: p.envText,
    pid: running ? p.pid : null,
    status: running ? "running" : "stopped",
    createdAt: p.createdAt,
    startedAt: running ? p.startedAt : null,
  };
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur Node.js tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  const all = readProjects();
  const visible =
    session.role === "admin"
      ? all
      : all.filter((p) => p.owner === session.username);

  return NextResponse.json({
    nodeVersion: process.version,
    defaultWebRoot: getUserWebRoot(session.username),
    projects: visible.map(toPublicProject),
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role === "domain_only") {
    return NextResponse.json({ error: "Fitur Node.js tidak tersedia untuk akun Domain Saja." }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action?: "create" | "start" | "stop" | "restart" | "logs" | "delete";
      id?: string;
      name?: string;
      domain?: string;
      cwd?: string;
      startCmd?: string;
      port?: number | string;
      envText?: string;
    };

    const projects = readProjects();
    const findAuthorized = (id?: string) => {
      if (!id) return null;
      const found = projects.find((p) => p.id === id);
      if (!found) return null;
      if (session.role !== "admin" && found.owner !== session.username) return null;
      return found;
    };

    switch (body.action) {
      case "create": {
        const name = (body.name || "").trim();
        const domain = (body.domain || "").trim().toLowerCase();
        const startCmd = (body.startCmd || "npm start").trim();
        const port = Number(body.port);
        const envText = typeof body.envText === "string" ? body.envText : "";

        if (!name || name.length > 60) {
          return NextResponse.json(
            { error: "Nama proyek wajib diisi (maks 60 karakter)." },
            { status: 400 }
          );
        }
        if (!Number.isInteger(port) || port < 3001 || port > 65535) {
          return NextResponse.json(
            { error: "Port harus berupa angka antara 3001 sampai 65535." },
            { status: 400 }
          );
        }
        if (projects.some((p) => p.port === port)) {
          return NextResponse.json(
            { error: `Port ${port} sudah digunakan proyek Node.js lain.` },
            { status: 400 }
          );
        }
        if (!startCmd) {
          return NextResponse.json(
            { error: "Start command wajib diisi (contoh: npm start atau node app.js)." },
            { status: 400 }
          );
        }

        if (domain && session.role !== "admin") {
          const ownedDomains = await listWebDomains(session.username);
          const isOwned = ownedDomains.some(
            (d) => d.domain.toLowerCase() === domain
          );
          if (!isOwned) {
            return NextResponse.json(
              {
                error: `Domain "${domain}" tidak terdaftar di akun Anda. Pilih domain dari daftar domain Anda.`,
              },
              { status: 403 }
            );
          }
        }

        let safeCwd = (body.cwd || "").trim();
        if (session.role !== "admin") {
          safeCwd = normalizeUserPath(session.username, safeCwd || undefined);
        } else if (!safeCwd) {
          safeCwd = getUserWebRoot(session.username);
        }

        if (!fs.existsSync(safeCwd) || !fs.statSync(safeCwd).isDirectory()) {
          return NextResponse.json(
            { error: `Folder tidak ditemukan: ${safeCwd}` },
            { status: 400 }
          );
        }

        const newProject: NodeProject = {
          id: `node_${crypto.randomBytes(6).toString("hex")}`,
          owner: session.username,
          name,
          domain,
          cwd: safeCwd,
          startCmd,
          port,
          envText,
          pid: null,
          createdAt: new Date().toISOString(),
          startedAt: null,
        };

        projects.push(newProject);
        writeProjects(projects);

        let cloudflare: Awaited<ReturnType<typeof provisionNodeProxyOnCloudflare>> | null = null;
        if (domain) {
          cloudflare = await provisionNodeProxyOnCloudflare(domain, port);
        }

        return NextResponse.json({
          ok: true,
          project: toPublicProject(newProject),
          cloudflare,
        });
      }

      case "start": {
        const proj = findAuthorized(body.id);
        if (!proj) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
        if (isPidRunning(proj.pid)) {
          return NextResponse.json({ ok: true, project: toPublicProject(proj) });
        }
        const pid = startProjectProcess(proj);
        proj.pid = pid;
        proj.startedAt = new Date().toISOString();
        writeProjects(projects);
        return NextResponse.json({ ok: true, project: toPublicProject(proj) });
      }

      case "stop": {
        const proj = findAuthorized(body.id);
        if (!proj) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
        stopProjectProcess(proj.pid);
        proj.pid = null;
        proj.startedAt = null;
        writeProjects(projects);
        return NextResponse.json({ ok: true, project: toPublicProject(proj) });
      }

      case "restart": {
        const proj = findAuthorized(body.id);
        if (!proj) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
        stopProjectProcess(proj.pid);
        await new Promise((r) => setTimeout(r, 400));
        const pid = startProjectProcess(proj);
        proj.pid = pid;
        proj.startedAt = new Date().toISOString();
        writeProjects(projects);
        return NextResponse.json({ ok: true, project: toPublicProject(proj) });
      }

      case "logs": {
        const proj = findAuthorized(body.id);
        if (!proj) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
        const logFile = getLogPath(proj.id);
        if (!fs.existsSync(logFile)) {
          return NextResponse.json({ logs: "Belum ada log untuk proyek ini." });
        }
        const content = fs.readFileSync(logFile, "utf8");
        const tail = content.split(/\r?\n/).slice(-120).join("\n");
        return NextResponse.json({ logs: tail || "Log kosong." });
      }

      case "delete": {
        const proj = findAuthorized(body.id);
        if (!proj) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
        stopProjectProcess(proj.pid);
        const logFile = getLogPath(proj.id);
        if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
        const next = projects.filter((p) => p.id !== proj.id);
        writeProjects(next);
        if (proj.domain) {
          await removeNodeProxyFromCloudflare(proj.domain);
        }
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Terjadi kesalahan.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
