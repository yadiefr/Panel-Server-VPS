export type UserRole = "admin" | "client" | "domain_only";

export interface PendingOrderInfo {
  id: string;
  domain: string;
  status: "pending" | "completed" | "rejected" | "failed";
  packageName: string;
  diskQuotaMb: number;
  note?: string;
}

export interface SessionUser {
  username: string;
  role: UserRole;
  email?: string;
  pendingOrder?: PendingOrderInfo;
}

export interface UserStats {
  username: string;
  email: string;
  package: string;
  diskUsedMb: number;
  diskQuotaMb: number; // 0 = unlimited
  bandwidthUsedMb: number;
  bandwidthQuotaMb: number; // 0 = unlimited
  webDomains: number;
  webDomainsLimit: number;
  databases: number;
  databasesLimit: number;
  cronJobs: number;
  cronJobsLimit: number;
  backups: number;
  backupsLimit: number;
  suspended: boolean;
  createdAt?: string;
}

export interface WebDomain {
  domain: string;
  ip: string;
  phpVersion: string;
  ssl: boolean;
  diskMb: number;
  bandwidthMb: number;
  documentRoot: string;
  suspended: boolean;
  aliases?: string[];
}

export interface DatabaseItem {
  database: string;
  dbUser: string;
  host: string;
  type: string;
  diskMb: number;
  charset: string;
}

export interface CronJobItem {
  id: string;
  minute: string;
  hour: string;
  day: string;
  month: string;
  wday: string;
  command: string;
  suspended: boolean;
}

export interface BackupItem {
  filename: string;
  sizeMb: number;
  createdAt: string;
  type: string;
}

export interface ClientAccount {
  username: string;
  email: string;
  package: string;
  webDomains: number;
  databases: number;
  diskUsedMb: number;
  diskQuotaMb?: number;
  suspended: boolean;
  createdAt: string;
  primaryDomain?: string | null;
  hostingExpiresAt?: string | null;
  hostingDaysLeft?: number | null;
  domainExpiresAt?: string | null;
  domainDaysLeft?: number | null;
}
