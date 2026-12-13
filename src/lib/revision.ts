import { SignJWT, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { env } from '@/lib/env';

/**
 * Free revisions: after a completion succeeds, the Pioneer may go back,
 * fix something, and finish THE SAME source document again without
 * paying or using another free document — a few times, for a short
 * while. The grant is a signed token (nothing about the document is
 * stored): it names the user and the source PDF's hash, so it can't be
 * used for a different document or by someone else. Each grant has a
 * one-time id (jti) checked against the audit log, so replaying the
 * same token doesn't give unlimited revisions.
 */
export const REVISION_WINDOW_SECONDS = 30 * 60;
export const MAX_REVISIONS = 3;
const AUDIENCE = 'pisign:revision';

export interface RevisionGrant {
  userId: string;
  sourceSha256: string;
  remaining: number;
  jti: string;
  expiresAt: number; // unix seconds
}

function getSecret(): Uint8Array {
  return new TextEncoder().encode(env.SESSION_JWT_SECRET);
}

export async function issueRevisionToken(
  input: Omit<RevisionGrant, 'jti' | 'expiresAt'>,
  expiresAt?: number,
): Promise<{ token: string; expiresAt: number }> {
  const exp = expiresAt ?? Math.floor(Date.now() / 1000) + REVISION_WINDOW_SECONDS;
  const token = await new SignJWT({ sub: input.userId, src: input.sourceSha256, rem: input.remaining })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(getSecret());
  return { token, expiresAt: exp };
}

/** Returns null when the token is invalid, expired, or not a revision token. */
export async function verifyRevisionToken(token: string): Promise<RevisionGrant | null> {
  const secret = getSecret();
  try {
    const { payload } = await jwtVerify(token, secret, { audience: AUDIENCE });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.src !== 'string' ||
      typeof payload.rem !== 'number' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    return { userId: payload.sub, sourceSha256: payload.src, remaining: payload.rem, jti: payload.jti, expiresAt: payload.exp };
  } catch {
    return null;
  }
}
