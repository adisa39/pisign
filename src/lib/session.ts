import { SignJWT, jwtVerify } from 'jose';
import { env } from '@/lib/env';
import { UnauthorizedError } from '@/lib/errors/AppError';

// Read lazily (not at import) so `next build` works without secrets.
function getSecret(): Uint8Array {
  return new TextEncoder().encode(env.SESSION_JWT_SECRET);
}
// 24h: the token is held by the page (sessionStorage, sent as a Bearer
// header — see src/lib/api/apiFetch.ts), so keep its lifetime short.
const SESSION_TTL_SECONDS = 60 * 60 * 24;

export interface SessionPayload {
  userId: string; // our Mongo User._id, not the Pi uid
  piUid: string;
}

export async function issueSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload> {
  const secret = getSecret(); // outside the try: a config error must not masquerade as a 401
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.userId !== 'string' || typeof payload.piUid !== 'string') {
      throw new Error('malformed session payload');
    }
    return { userId: payload.userId, piUid: payload.piUid };
  } catch {
    throw new UnauthorizedError('Session is invalid or has expired');
  }
}

