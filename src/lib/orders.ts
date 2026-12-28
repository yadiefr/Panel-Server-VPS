import fs from "fs";
import path from "path";
import crypto from "crypto";
import { decryptValue, encryptValue } from "./auth";

export type OrderStatus = "pending" | "completed" | "rejected" | "failed";
export type OrderType = "new_account" | "addon_domain" | "renew_domain" | "domain_only";

export interface HostingOrder {
  id: string;
  orderType?: OrderType;
  periodYears?: number;
  status: OrderStatus;
  domain: string;
  domainCostIdr: number;
  domainSellIdr: number;
  isPremium?: boolean;
  packageName: string;
  diskQuotaMb: number;
  packagePriceIdr: number;
  totalPriceIdr: number;
  username: string;
  passwordEnc: string;
  email: string;
  fullName: string;
  phone: string;
  address: string;
  city: string;
  state?: string;
  postalCode: string;
  createdAt: string;
  completedAt?: string;
  note?: string;
  registrarOrderId?: string;
}

export type PublicOrderView = Omit<HostingOrder, "passwordEnc">;

export const HOSTING_PACKAGES = [
  { id: "lite", name: "Litespeed Hosting - Lite", diskQuotaMb: 3072, priceIdr: 10000, label: "Lite (3 GB)" },
  { id: "starter", name: "Litespeed Hosting - Starter", diskQuotaMb: 5120, priceIdr: 20000, label: "Starter (5 GB)" },
  { id: "developer", name: "Litespeed Hosting - Developer", diskQuotaMb: 15360, priceIdr: 40000, label: "Developer (15 GB)" },
  { id: "professional", name: "Litespeed Hosting - Professional", diskQuotaMb: 25600, priceIdr: 80000, label: "Professional (25 GB)" },
  { id: "expert", name: "Litespeed Hosting - Expert", diskQuotaMb: 51200, priceIdr: 150000, label: "Expert (50 GB)" },
] as const;

const DATA_DIR = path.join(process.cwd(), "data");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");

function readAll(): HostingOrder[] {
  try {
    if (!fs.existsSync(ORDERS_FILE)) return [];
    const raw = fs.readFileSync(ORDERS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HostingOrder[]) : [];
  } catch {
    return [];
  }
}

function writeAll(orders: HostingOrder[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), { mode: 0o600 });
}

// Markup flat Rp 15.000 dari harga modal API (dibulatkan ke Rp 1.000 terdekat)
export function calcSellPrice(
  costGrandTotalIdr: number,
  _domain?: string,
  _isPremium = false
): number {
  void _domain;
  void _isPremium;
  const flatEnv = process.env.REGISTRAR_MARKUP_IDR;
  const flat = flatEnv !== undefined && flatEnv !== "" ? Number(flatEnv) : 15000;
  const margin = Number.isFinite(flat) ? flat : 15000;
  return Math.ceil((costGrandTotalIdr + margin) / 1000) * 1000;
}

export function createOrder(
  input: Omit<HostingOrder, "id" | "status" | "createdAt" | "passwordEnc"> & {
    password: string;
  }
): PublicOrderView {
  const orders = readAll();
  const id = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;

  const order: HostingOrder = {
    id,
    orderType: input.orderType ?? "new_account",
    periodYears: input.periodYears,
    status: "pending",
    domain: input.domain,
    domainCostIdr: input.domainCostIdr,
    domainSellIdr: input.domainSellIdr,
    isPremium: input.isPremium,
    packageName: input.packageName,
    diskQuotaMb: input.diskQuotaMb,
    packagePriceIdr: input.packagePriceIdr,
    totalPriceIdr: input.totalPriceIdr,
    username: input.username,
    passwordEnc: encryptValue(input.password),
    email: input.email,
    fullName: input.fullName,
    phone: input.phone,
    address: input.address,
    city: input.city,
    state: input.state || input.city,
    postalCode: input.postalCode,
    createdAt: new Date().toISOString(),
  };

  orders.unshift(order);
  writeAll(orders);
  const { passwordEnc: _omit, ...view } = order;
  void _omit;
  return view;
}

export function listOrdersPublic(): PublicOrderView[] {
  return readAll().map(({ passwordEnc: _omit, ...rest }) => {
    void _omit;
    return rest;
  });
}

export function getOrderWithPassword(
  id: string
): (HostingOrder & { password: string | null }) | null {
  const order = readAll().find((o) => o.id === id);
  if (!order) return null;
  return {
    ...order,
    password: decryptValue(order.passwordEnc),
  };
}

export function getLatestOrderByUsername(username: string): PublicOrderView | null {
  const lower = username.trim().toLowerCase();
  const order = readAll().find((o) => o.username.toLowerCase() === lower);
  if (!order) return null;
  const { passwordEnc: _omit, ...view } = order;
  void _omit;
  return view;
}

export function verifyPendingOrderCredentials(
  username: string,
  password: string
): PublicOrderView | null {
  const lower = username.trim().toLowerCase();
  if (!lower || !password) return null;
  const order = readAll().find((o) => o.username.toLowerCase() === lower);
  if (!order) return null;
  const decrypted = decryptValue(order.passwordEnc);
  if (!decrypted) return null;

  const a = Buffer.from(decrypted, "utf8");
  const b = Buffer.from(password, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const { passwordEnc: _omit, ...view } = order;
  void _omit;
  return view;
}

export function updateOrderStatus(
  id: string,
  patch: Partial<Pick<HostingOrder, "status" | "completedAt" | "note" | "registrarOrderId">>
): PublicOrderView | null {
  const orders = readAll();
  const idx = orders.findIndex((o) => o.id === id);
  if (idx === -1) return null;
  orders[idx] = { ...orders[idx], ...patch };
  writeAll(orders);
  const { passwordEnc: _omit, ...view } = orders[idx];
  void _omit;
  return view;
}

export function deleteOrder(id: string): boolean {
  const orders = readAll();
  const filtered = orders.filter((o) => o.id !== id);
  if (filtered.length === orders.length) return false;
  writeAll(filtered);
  return true;
}
