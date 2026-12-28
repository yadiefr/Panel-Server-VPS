import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface DomainOnlyUser {
  username: string;
  email: string;
  passwordHash: string;
  salt: string;
  domains: string[];
  createdAt: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "domain-users.json");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readUsers(): DomainOnlyUser[] {
  ensureDir();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsers(users: DomainOnlyUser[]) {
  ensureDir();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), "utf8");
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function upsertDomainOnlyUser(input: {
  username: string;
  email: string;
  password: string;
  domain: string;
}): DomainOnlyUser {
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();
  const domain = input.domain.trim().toLowerCase();
  const users = readUsers();
  const existing = users.find((u) => u.username === username);

  if (existing) {
    if (!existing.domains.includes(domain)) {
      existing.domains.push(domain);
    }
    if (email) existing.email = email;
    writeUsers(users);
    return existing;
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const created: DomainOnlyUser = {
    username,
    email,
    salt,
    passwordHash: hashPassword(input.password, salt),
    domains: [domain],
    createdAt: new Date().toISOString(),
  };
  users.push(created);
  writeUsers(users);
  return created;
}

export function verifyDomainOnlyCredentials(
  username: string,
  password: string
): DomainOnlyUser | null {
  const cleanUser = username.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.username === cleanUser);
  if (!found || !password) return null;

  const computed = Buffer.from(hashPassword(password, found.salt), "hex");
  const stored = Buffer.from(found.passwordHash, "hex");
  if (computed.length !== stored.length) return null;
  if (!crypto.timingSafeEqual(computed, stored)) return null;
  return found;
}

export function getDomainOnlyUserDomains(username: string): string[] {
  const cleanUser = username.trim().toLowerCase();
  const users = readUsers();
  const found = users.find((u) => u.username === cleanUser);
  return found?.domains ?? [];
}
