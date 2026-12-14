import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { connectToDatabase } from '@/lib/db/connect';
import { User } from '@/models/User';
import { UnauthorizedError } from '@/lib/errors/AppError';
import { getPendingHandoff, issueHandoffToken, rememberPendingHandoff } from '@/lib/payHandoff';
import { piBrowserUrl } from '@/lib/appConfig';
import { AuditService } from '@/lib/services/AuditService';
import { rateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * From a regular browser: get a link that opens the payment page in the
 * Pi Browser (via the app's PiNet address). See lib/payHandoff.ts.
 */
export async function POST() {
  try {
    const session = await requireSession();
    rateLimit(`handoff:${session.userId}`, 15, 10 * 60_000);
    await connectToDatabase();
    const user = await User.findById(session.userId).lean();
    if (!user) throw new UnauthorizedError('Session is invalid or has expired');

    const { token, expiresAt } = await issueHandoffToken(session.userId);
    rememberPendingHandoff(session.userId, token, expiresAt);
    await AuditService.record({ userId: session.userId, event: 'payment.handoff_created', metadata: {} });

    return ok({ token, expiresAt, payUrl: piBrowserUrl(`/pay/${token}`) });
  } catch (err) {
    return fail(err, { route: 'POST /api/payments/handoff' });
  }
}

/** From the Pi Browser: a payment link this Pioneer created in their regular browser and hasn't used yet. */
export async function GET() {
  try {
    const session = await requireSession();
    const entry = getPendingHandoff(session.userId);
    return ok(entry ? { token: entry.token, expiresAt: entry.expiresAt } : null);
  } catch (err) {
    return fail(err, { route: 'GET /api/payments/handoff' });
  }
}
