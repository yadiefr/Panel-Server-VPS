import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const execFileAsync = promisify(execFile);

const MONITORED_SERVICES = [
  "nginx",
  "mariadb",
  "php8.2-fpm",
  "php8.3-fpm",
  "php8.4-fpm",
  "cloudflared",
  "hostpanel",
  "fail2ban",
];

async function getServiceStatuses(): Promise<Array<{ name: string; active: boolean; status: string }>> {
  try {
    const { stdout } = await execFileAsync("systemctl", [
      "is-active",
      ...MONITORED_SERVICES,
    ]).catch((err: { stdout?: string }) => ({ stdout: err.stdout || "" }));
    const lines = stdout.trim().split(/\r?\n/);
    return MONITORED_SERVICES.map((name, i) => {
      const status = (lines[i] || "unknown").trim();
      return { name, active: status === "active", status };
    });
  } catch {
    return MONITORED_SERVICES.map((name) => ({ name, active: false, status: "unknown" }));
  }
}

async function getDiskInfo(): Promise<{ totalGb: number; usedGb: number; freeGb: number; percent: number }> {
  try {
    const { stdout } = await execFileAsync("df", ["-k", "/"]);
    const lines = stdout.trim().split(/\r?\n/);
    const parts = (lines[1] || "").trim().split(/\s+/);
    const totalKb = Number(parts[1] || 0);
    const usedKb = Number(parts[2] || 0);
    const freeKb = Number(parts[3] || 0);
    const pctStr = (parts[4] || "0%").replace("%", "");
    return {
      totalGb: Number((totalKb / 1024 / 1024).toFixed(1)),
      usedGb: Number((usedKb / 1024 / 1024).toFixed(1)),
      freeGb: Number((freeKb / 1024 / 1024).toFixed(1)),
      percent: Number(pctStr) || 0,
    };
  } catch {
    return { totalGb: 0, usedGb: 0, freeGb: 0, percent: 0 };
  }
}

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const load = os.loadavg();

  const [services, disk] = await Promise.all([getServiceStatuses(), getDiskInfo()]);

  return NextResponse.json({
    uptimeSeconds: Math.floor(os.uptime()),
    cpus: os.cpus().length,
    loadAvg: load.map((v) => Number(v.toFixed(2))),
    memory: {
      totalGb: Number((totalMem / 1024 / 1024 / 1024).toFixed(1)),
      usedGb: Number((usedMem / 1024 / 1024 / 1024).toFixed(1)),
      freeGb: Number((freeMem / 1024 / 1024 / 1024).toFixed(1)),
      percent: Math.round((usedMem / totalMem) * 100),
    },
    disk,
    services,
  });
}
