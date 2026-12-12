'use client';

import { piClient } from './piClient';
import { apiFetch } from '@/lib/api/apiFetch';

export interface RunPiPaymentResult {
  piPaymentId: string;
}

async function postJson(url: string, body: unknown): Promise<void> {
  const res = await apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
    throw new Error(json?.error?.message ?? `Request to ${url} failed`);
  }
}

/**
 * The Pi SDK's flow is callback-driven, not promise-based — this
 * wraps it so the caller can `await` a completed, server-verified
 * payment. Server-side approve/complete calls happen from inside the
 * SDK's own callbacks, per the docs' required flow; we never call
 * our approve/complete endpoints except in direct response to Pi
 * telling us the payment is ready for that step.
 */
export async function runPiPayment(completionId: string, amount: number, memo: string): Promise<RunPiPaymentResult> {
  // authenticate() with the payments scope must have run in this page,
  // and no stranded payment may be pending, or createPayment fails.
  await piClient.ensureReadyForPayment();

  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    const markCancelled = (piPaymentId: string | undefined) => {
      // Best-effort: keeps our Payment row in step with Pi's.
      if (piPaymentId) void postJson('/api/payments/pi/cancel', { piPaymentId }).catch(() => undefined);
    };

    piClient.createPayment(
      { amount, memo, metadata: { completionId } },
      {
        onReadyForServerApproval: (piPaymentId) => {
          postJson('/api/payments/pi/approve', { completionId, piPaymentId }).catch((err: unknown) =>
            settle(() => reject(err instanceof Error ? err : new Error('Payment approval failed'))),
          );
        },
        onReadyForServerCompletion: (piPaymentId, txid) => {
          postJson('/api/payments/pi/complete', { piPaymentId, txid })
            .then(() => settle(() => resolve({ piPaymentId })))
            .catch((err: unknown) =>
              settle(() => reject(err instanceof Error ? err : new Error('Payment completion failed'))),
            );
        },
        onCancel: (piPaymentId) => {
          markCancelled(piPaymentId);
          settle(() => reject(new Error('Payment was cancelled')));
        },
        onError: (error, payment) => {
          // If the Pioneer already signed the transaction, don't cancel:
          // it's recovered as an incomplete payment on the next sign-in.
          if (payment && !(payment as { transaction?: unknown }).transaction) markCancelled(payment.identifier);
          settle(() => reject(error instanceof Error ? error : new Error('Payment failed')));
        },
      },
    );
  });
}
