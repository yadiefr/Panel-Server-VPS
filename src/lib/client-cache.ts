// Lightweight in-memory SPA cache so switching pages feels instant
// (zero blank screen / zero "Memuat..." flash when revisiting pages).

const store = new Map<string, unknown>();

export function getCached<T>(key: string): T | null {
  return store.has(key) ? (store.get(key) as T) : null;
}

export function setCached<T>(key: string, value: T): void {
  store.set(key, value);
}

export function clearClientCache(): void {
  store.clear();
}
