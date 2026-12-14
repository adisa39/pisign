import { ok, fail } from '@/lib/api/respond';
import { getPublicAppConfig } from '@/lib/appConfig';

export const dynamic = 'force-dynamic';

/**
 * Public settings for the browser (no secrets). Served at runtime rather
 * than baked into the bundle, so switching REGULAR_BROWSER_MODE on
 * Render takes effect on restart without a rebuild.
 */
export async function GET() {
  try {
    const res = ok(getPublicAppConfig());
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (err) {
    return fail(err, { route: 'GET /api/config' });
  }
}
