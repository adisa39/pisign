import { randomBytes } from 'node:crypto';

/**
 * Short-lived, in-memory holding area for finished PDFs.
 *
 * The Pi Browser can't save or open a `blob:` URL, so after a completion
 * the client needs a real https link it can hand to the phone's system
 * browser (Pi.openUrlInSystemBrowser). The PDF is kept here, in process
 * memory only — never the database or disk — behind an unguessable token,
 * and dropped after DOWNLOAD_TTL_MS or when memory runs short.
 *
 * Single-instance only (Render free/starter run one instance). With more
 * than one instance, a link could land on an instance without the file.
 */
export const DOWNLOAD_TTL_MS = 10 * 60 * 1000;
const MAX_TOTAL_BYTES = 150 * 1024 * 1024;

interface Entry {
  bytes: Uint8Array;
  expiresAt: number;
}

const globalStore = globalThis as unknown as { __inkwellDownloads?: Map<string, Entry> };
const store: Map<string, Entry> = (globalStore.__inkwellDownloads ??= new Map());

function sweep(now = Date.now()): void {
  for (const [token, entry] of store) if (entry.expiresAt <= now) store.delete(token);
}

function totalBytes(): number {
  let total = 0;
  for (const entry of store.values()) total += entry.bytes.byteLength;
  return total;
}

/** Holds the PDF and returns its token and expiry (ms since epoch). */
export function putDownload(bytes: Uint8Array, now = Date.now()): { token: string; expiresAt: number } {
  sweep(now);
  // Make room: Map iterates in insertion order, so the oldest go first.
  for (const token of store.keys()) {
    if (totalBytes() + bytes.byteLength <= MAX_TOTAL_BYTES) break;
    store.delete(token);
  }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + DOWNLOAD_TTL_MS;
  store.set(token, { bytes, expiresAt });
  return { token, expiresAt };
}

export function getDownload(token: string, now = Date.now()): Uint8Array | null {
  sweep(now);
  return store.get(token)?.bytes ?? null;
}

/** For tests. */
export function clearDownloads(): void {
  store.clear();
}
