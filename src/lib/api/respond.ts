import { NextResponse } from 'next/server';
import { isAppError } from '@/lib/errors/AppError';
import { logger } from '@/lib/logger';

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

/**
 * Translates any thrown error into a safe JSON response. Known
 * AppErrors surface their own message/status; anything else is
 * logged with full detail server-side and returned to the client as
 * an opaque 500 — never leak internals (DB errors, stack traces,
 * third-party response bodies) into the response body.
 */
export function fail(err: unknown, context: Record<string, unknown> = {}) {
  if (isAppError(err)) {
    if (err.statusCode >= 500) {
      logger.error({ ...context, err }, 'request.failed');
    } else {
      logger.warn({ ...context, code: err.code, msg: err.message }, 'request.rejected');
    }
    return NextResponse.json({ ok: false, error: { code: err.code, message: err.message } }, { status: err.statusCode });
  }

  if (isDatabaseUnavailable(err)) {
    // Log the cause compactly — the full mongoose topology dump is huge.
    logger.error({ ...context, cause: (err as Error).message }, 'request.database_unavailable');
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'We couldn’t reach our database just now, so nothing was used up. Please try again in a moment.',
        },
      },
      { status: 503 },
    );
  }

  logger.error({ ...context, err }, 'request.unhandled_error');
  return NextResponse.json(
    { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } },
    { status: 500 },
  );
}

/** MongoDB couldn't be reached (network, Atlas IP allow-list, cluster paused) — transient, not a bug. */
function isDatabaseUnavailable(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  return name === 'MongooseServerSelectionError' || name === 'MongoServerSelectionError' || name === 'MongoNetworkError';
}
