import { requireSession } from '@/lib/api/requireSession';
import { ok, fail } from '@/lib/api/respond';
import { UsageService } from '@/lib/services/UsageService';

// Per-user, cookie-based data: never prerender or cache this route.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await requireSession();
    const entitlement = await UsageService.getEntitlement(session.userId);
    return ok(entitlement);
  } catch (err) {
    return fail(err, { route: 'GET /api/usage/entitlement' });
  }
}
