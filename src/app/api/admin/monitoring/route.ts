import os from "os";
import fs from "fs";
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

interface NetInterfaceStats {
  name: string;
  rxBytes: number;
  txBytes: number;
}

function getNetworkStats(): { totalRxBytes: number; totalTxBytes: number; interfaces: NetInterfaceStats[] } {
  try {
    const raw = fs.readFileSync("/proc/net/dev", "utf8");
    const lines = raw.trim().split(/\r?\n/).slice(2);
    const interfaces: NetInterfaceStats[] = [];
    let totalRxBytes = 0;
    let totalTxBytes = 0;

    for (const line of lines) {
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;
      const name = line.slice(0, colonIdx).trim();
      if (!name || name === "lo") continue;
      const cols = line.slice(colonIdx + 1).trim().split(/\s+/);
      const rxBytes = Number(cols[0] || 0);
      const txBytes = Number(cols[8] || 0);
      if (Number.isFinite(rxBytes) && Number.isFinite(txBytes)) {
        interfaces.push({ name, rxBytes, txBytes });
        totalRxBytes += rxBytes;
        totalTxBytes += txBytes;
      }
    }
    return { totalRxBytes, totalTxBytes, interfaces };
  } catch {
    return { totalRxBytes: 0, totalTxBytes: 0, interfaces: [] };
  }
}

function getDiskIoStats(): { readBytes: number; writeBytes: number } {
  try {
    const raw = fs.readFileSync("/proc/diskstats", "utf8");
    const lines = raw.trim().split(/\r?\n/);
    let readSectors = 0;
    let writeSectors = 0;
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      const dev = cols[2] || "";
      // Only sum whole disks (exclude loop/ram/partitions like sda1)
      if (/^(sd[a-z]+|vd[a-z]+|nvme\d+n\d+)$/.test(dev)) {
        readSectors += Number(cols[5] || 0);
        writeSectors += Number(cols[9] || 0);
      }
    }
    return {
      readBytes: readSectors * 512,
      writeBytes: writeSectors * 512,
    };
  } catch {
    return { readBytes: 0, writeBytes: 0 };
  }
}

function getMemoryInfo(): { totalGb: number; usedGb: number; freeGb: number; percent: number } {
  try {
    const raw = fs.readFileSync("/proc/meminfo", "utf8");
    const parseKb = (key: string) => {
      const m = raw.match(new RegExp(`^${key}:\\s+(\\d+)\\s+kB`, "m"));
      return m ? Number(m[1]) : 0;
    };
    const totalKb = parseKb("MemTotal");
    const availKb = parseKb("MemAvailable");
    if (totalKb > 0 && availKb >= 0) {
      const usedKb = Math.max(0, totalKb - availKb);
      return {
        totalGb: Number((totalKb / 1024 / 1024).toFixed(1)),
        usedGb: Number((usedKb / 1024 / 1024).toFixed(1)),
        freeGb: Number((availKb / 1024 / 1024).toFixed(1)),
        percent: Math.round((usedKb / totalKb) * 100),
      };
    }
  } catch {
    // fallback to os module below
  }
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  return {
    totalGb: Number((totalMem / 1024 / 1024 / 1024).toFixed(1)),
    usedGb: Number((usedMem / 1024 / 1024 / 1024).toFixed(1)),
    freeGb: Number((freeMem / 1024 / 1024 / 1024).toFixed(1)),
    percent: Math.round((usedMem / totalMem) * 100),
  };
}

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const load = os.loadavg();
  const [services, disk] = await Promise.all([getServiceStatuses(), getDiskInfo()]);
  const memory = getMemoryInfo();
  const network = getNetworkStats();
  const diskIo = getDiskIoStats();

  return NextResponse.json({
    timestamp: Date.now(),
    uptimeSeconds: Math.floor(os.uptime()),
    cpus: os.cpus().length,
    loadAvg: load.map((v) => Number(v.toFixed(2))),
    memory,
    disk,
    services,
    network,
    diskIo,
  });
}
