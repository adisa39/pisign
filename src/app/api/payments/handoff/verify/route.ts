import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { readJson } from '@/lib/api/readJson';
import { ValidationError } from '@/lib/errors/AppError';
import { verifyHandoffToken } from '@/lib/payHandoff';
import { appUrl } from '@/lib/appConfig';
import { rateLimit } from '@/lib/rateLimit';
import { connectToDatabase } from '@/lib/db/connect';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ token: z.string().min(20).max(2000) });

/**
 * From the Pi Browser's payment page: is this payment link still valid,
 * and is it for the Pi account signed in here? Also returns where to send
 * the Pioneer afterwards (the app in their regular browser).
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    rateLimit(`handoff-verify:${session.userId}`, 60, 10 * 60_000);
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('token is required');

    const handoff = await verifyHandoffToken(parsed.data.token);
    const matches = handoff !== null && handoff.userId === session.userId;
    // The link itself carries no username (it travels through PiNet and
    // browser history); look it up only to explain an account mismatch.
    let expectedUsername: string | null = null;
    if (handoff) {
      await connectToDatabase();
      const owner = await User.findById(handoff.userId).lean().catch(() => null);
      expectedUsername = owner?.username ?? null;
    }
    return ok({
      valid: handoff !== null,
      matchesSignedInUser: matches,
      expectedUsername,
      expiresAt: handoff?.expiresAt ?? null,
      returnUrl: appUrl('/paid'),
    });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/handoff/verify' });
  }
}
