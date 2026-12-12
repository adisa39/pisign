import { env } from '@/lib/env';
import { UpstreamServiceError, UnauthorizedError } from '@/lib/errors/AppError';
import { logger } from '@/lib/logger';
import type { PiUserDTO, PiPaymentDTO } from './types';

/**
 * All calls to api.minepi.com/v2 go through here. This is the only
 * module allowed to read PI_SERVER_API_KEY — never pass it up to a
 * caller, never let it near a client bundle.
 */

async function piFetch<T>(path: string, init: RequestInit & { authorization: string }): Promise<T> {
  const { authorization, ...requestInit } = init;
  const res = await fetch(`${env.PI_API_BASE}${path}`, {
    ...requestInit,
    // Next 14 caches GET fetches in route handlers by default — a cached
    // /me or /payments/:id response would be a correctness bug here.
    cache: 'no-store',
    headers: {
      ...requestInit.headers,
      Authorization: authorization,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

  if (!res.ok) {
    // Never forward the raw upstream body to the client — it may
    // contain internal detail we don't want to leak. Log it instead.
    const bodyText = await res.text().catch(() => '');
    logger.warn({ path, status: res.status, body: bodyText }, 'pi_platform.request_failed');
    if (res.status === 401) throw new UnauthorizedError('Pi authentication could not be verified');
    throw new UpstreamServiceError(`Pi Platform API request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

/** Verifies a user's access token against Pi's /me and returns the confirmed identity. */
export async function fetchPiUser(accessToken: string): Promise<PiUserDTO> {
  return piFetch<PiUserDTO>('/me', {
    method: 'GET',
    authorization: `Bearer ${accessToken}`,
  });
}

// Payment ids come from the client. Always encode them before putting
// them in a path, so a crafted id like "x/../../me" can't steer a
// request carrying our Server API Key to a different Pi endpoint.
function paymentPath(paymentId: string, action?: 'approve' | 'complete' | 'cancel'): string {
  return `/payments/${encodeURIComponent(paymentId)}${action ? `/${action}` : ''}`;
}

export async function approvePiPayment(paymentId: string): Promise<PiPaymentDTO> {
  return piFetch<PiPaymentDTO>(paymentPath(paymentId, 'approve'), {
    method: 'POST',
    authorization: `Key ${env.PI_SERVER_API_KEY}`,
  });
}

export async function completePiPayment(paymentId: string, txid: string): Promise<PiPaymentDTO> {
  return piFetch<PiPaymentDTO>(paymentPath(paymentId, 'complete'), {
    method: 'POST',
    authorization: `Key ${env.PI_SERVER_API_KEY}`,
    body: JSON.stringify({ txid }),
  });
}

export async function cancelPiPayment(paymentId: string): Promise<PiPaymentDTO> {
  return piFetch<PiPaymentDTO>(paymentPath(paymentId, 'cancel'), {
    method: 'POST',
    authorization: `Key ${env.PI_SERVER_API_KEY}`,
  });
}

export async function getPiPayment(paymentId: string): Promise<PiPaymentDTO> {
  return piFetch<PiPaymentDTO>(paymentPath(paymentId), {
    method: 'GET',
    authorization: `Key ${env.PI_SERVER_API_KEY}`,
  });
}
