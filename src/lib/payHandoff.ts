import { SignJWT, jwtVerify } from 'jose';
import { env } from '@/lib/env';

/**
 * Paying from a regular browser. Pi payments only run inside the Pi
 * Browser, so a Pioneer who prepared a document in Chrome/Safari is sent
 * to the Pi Browser with a link carrying this token. It says which Inkwell
 * account asked for the payment, so the Pi Browser can warn when a
 * different Pi account is signed in there. It grants nothing by itself:
 * the payment page still needs that Pioneer's own Pi sign-in, and the
 * paid payment simply becomes their "unused payment", which the browser
 * tab picks up (see UsageService.getEntitlement).
 *
 * Signed with the session secret but under its own audience, so it can
 * never be accepted as a session token or vice versa.
 */
export const HANDOFF_TTL_SECONDS = 30 * 60;
const AUDIENCE = 'inkwell:pay-handoff';

export interface PayHandoff {
  userId: string;
  username: string;
  expiresAt: number; // unix seconds
}

function getSecret(): Uint8Array {
  return new TextEncoder().encode(env.SESSION_JWT_SECRET);
}

export async function issueHandoffToken(
  userId: string,
  username: string,
  now = Date.now(),
): Promise<{ token: string; expiresAt: number }> {
  const iat = Math.floor(now / 1000);
  const expiresAt = iat + HANDOFF_TTL_SECONDS;
  const token = await new SignJWT({ sub: userId, usr: username })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(expiresAt)
    .sign(getSecret());
  return { token, expiresAt };
}

/** Null when the token is invalid, expired or not a hand-off token. */
export async function verifyHandoffToken(token: string, now = Date.now()): Promise<PayHandoff | null> {
  const secret = getSecret();
  try {
    const { payload } = await jwtVerify(token, secret, {
      audience: AUDIENCE,
      currentDate: new Date(now),
    });
    if (typeof payload.sub !== 'string' || typeof payload.usr !== 'string' || typeof payload.exp !== 'number') {
      return null;
    }
    return { userId: payload.sub, username: payload.usr, expiresAt: payload.exp };
  } catch {
    return null;
  }
}

// The latest pending hand-off per user, so the Pi Browser home screen can
// offer "pay for the document waiting in your browser" even if the link's
// path got lost on the way. Memory only (like downloadStore): a restart
// just drops the reminder; the link itself still works.
interface PendingEntry {
  token: string;
  expiresAt: number; // unix seconds
}
const globalForHandoff = globalThis as unknown as { __inkwellPendingHandoffs?: Map<string, PendingEntry> };
const pending = (globalForHandoff.__inkwellPendingHandoffs ??= new Map<string, PendingEntry>());

export function rememberPendingHandoff(userId: string, token: string, expiresAt: number): void {
  pending.set(userId, { token, expiresAt });
}

export function getPendingHandoff(userId: string, now = Date.now()): PendingEntry | null {
  const entry = pending.get(userId);
  if (!entry) return null;
  if (entry.expiresAt * 1000 <= now) {
    pending.delete(userId);
    return null;
  }
  return entry;
}

export function clearPendingHandoff(userId: string): void {
  pending.delete(userId);
}
