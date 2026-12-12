import mongoose from 'mongoose';
import { env } from '@/lib/env';
import { connectToDatabase } from '@/lib/db/connect';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * For the host's deploy health check. Fails (503) if the environment
 * is misconfigured or MongoDB is unreachable, so a broken deploy is
 * caught before Pioneers hit it. Reveals no config values or error
 * detail — those go to the server log only.
 */
export async function GET() {
  try {
    void env.SESSION_JWT_SECRET; // forces full env validation
    await connectToDatabase();
    await mongoose.connection.db?.admin().ping();
    return Response.json({ ok: true, sandbox: env.PI_SANDBOX }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    logger.error({ err }, 'health.failed');
    return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
