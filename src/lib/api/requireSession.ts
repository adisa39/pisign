import { headers } from 'next/headers';
import { verifySessionToken, type SessionPayload } from '@/lib/session';
import { UnauthorizedError } from '@/lib/errors/AppError';

/**
 * The single choke point every protected route calls first. Never
 * trust a userId/piUid passed in a request body — it must come from
 * this verified session token, issued only via AuthService.
 *
 * The token comes from the `Authorization: Bearer` header (see
 * src/lib/api/apiFetch.ts for why it isn't a cookie).
 */
export async function requireSession(): Promise<SessionPayload> {
  const authorization = headers().get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match?.[1]) throw new UnauthorizedError();
  return verifySessionToken(match[1]);
}
