import { NextRequest } from 'next/server';
import { z } from 'zod';
import { AuthService } from '@/lib/services/AuthService';
import { ok, fail } from '@/lib/api/respond';
import { ValidationError } from '@/lib/errors/AppError';
import { readJson } from '@/lib/api/readJson';
import { clientIp, rateLimit } from '@/lib/rateLimit';

const bodySchema = z.object({
  accessToken: z.string().min(1),
  // How the token was obtained: Pi.authenticate in the Pi Browser, or
  // Pi Sign-in (OAuth) in a regular browser. Both are verified the same
  // way, against Pi's /me; this only labels the audit record.
  via: z.enum(['pi-browser', 'pi-signin']).default('pi-browser'),
});

export async function POST(req: NextRequest) {
  try {
    // Each attempt costs a call to Pi's API: cap it per client.
    rateLimit(`auth:${clientIp()}`, 20, 60_000);
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('accessToken is required');

    const { sessionToken, user } = await AuthService.authenticateWithPi(parsed.data.accessToken, parsed.data.via);

    // Returned in the body, not set as a cookie: the app runs in a
    // cross-site iframe inside Pi, where third-party cookies are often
    // blocked. The client sends it back as `Authorization: Bearer`
    // (src/lib/api/apiFetch.ts).
    return ok({ user, sessionToken });
  } catch (err) {
    return fail(err, { route: 'POST /api/auth/pi' });
  }
}
