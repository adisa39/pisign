import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { connectToDatabase } from '@/lib/db/connect';
import { User } from '@/models/User';
import { UnauthorizedError } from '@/lib/errors/AppError';

export const dynamic = 'force-dynamic';

/**
 * Who is signed in, for a page that already holds a session token
 * (e.g. back on the home screen after finishing a document). Lets the
 * app keep the Pioneer signed in across screens without re-running
 * Pi.authenticate every time.
 */
export async function GET() {
  try {
    const session = await requireSession();
    await connectToDatabase();
    const user = await User.findById(session.userId).lean();
    if (!user) throw new UnauthorizedError('Session is invalid or has expired');
    return ok({ user: { id: String(user._id), username: user.username } });
  } catch (err) {
    return fail(err, { route: 'GET /api/auth/session' });
  }
}
