import { env } from '@/lib/env';

/**
 * Pi Developer Portal domain verification: the Portal asks you to
 * serve a key at https://<your-domain>/validation-key.txt. It's read
 * from PI_VALIDATION_KEY rather than committed as a static file
 * because the Testnet and Mainnet apps each have their own key.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  const key = env.PI_VALIDATION_KEY;
  if (!key) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(key.trim(), {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
