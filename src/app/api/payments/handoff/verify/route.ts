import { z } from 'zod';
import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { readJson } from '@/lib/api/readJson';
import { ValidationError } from '@/lib/errors/AppError';
import { verifyHandoffToken } from '@/lib/payHandoff';
import { appUrl } from '@/lib/appConfig';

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
    const parsed = bodySchema.safeParse(await readJson(req));
    if (!parsed.success) throw new ValidationError('token is required');

    const handoff = await verifyHandoffToken(parsed.data.token);
    return ok({
      valid: handoff !== null,
      matchesSignedInUser: handoff !== null && handoff.userId === session.userId,
      expectedUsername: handoff?.username ?? null,
      expiresAt: handoff?.expiresAt ?? null,
      returnUrl: appUrl('/paid'),
    });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/handoff/verify' });
  }
}
