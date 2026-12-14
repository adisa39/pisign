import { headers } from 'next/headers';
import { TooManyRequestsError } from '@/lib/errors/AppError';

/**
 * A small fixed-window limiter kept in memory. Inkwell runs as a single
 * instance (like lib/downloadStore.ts), so this is enough to stop a
 * client from hammering Pi's API through us or flooding the audit log;
 * it resets on restart, which is fine for that purpose.
 */
interface Window {
  count: number;
  resetAt: number;
}
const globalForLimits = globalThis as unknown as { __inkwellRateLimits?: Map<string, Window> };
const windows = (globalForLimits.__inkwellRateLimits ??= new Map<string, Window>());
const MAX_KEYS = 50_000;

function sweep(now: number): void {
  windows.forEach((w, key) => {
    if (w.resetAt <= now) windows.delete(key);
  });
}

/** Throws TooManyRequestsError once `key` has been used `limit` times within `windowMs`. */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): void {
  if (windows.size > MAX_KEYS) sweep(now);
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  current.count += 1;
  if (current.count > limit) throw new TooManyRequestsError();
}

export function resetRateLimits(): void {
  windows.clear();
}

/** The caller's IP as Render's proxy reports it (first X-Forwarded-For hop). */
export function clientIp(): string {
  const h = headers();
  const forwarded = h.get('x-forwarded-for');
  return (forwarded?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown').slice(0, 64);
}
