'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api/apiFetch';

export interface Entitlement {
  requiresPayment: boolean;
  freeCompletionsRemaining: number;
  unusedPaymentId: string | null;
  priceAmount: number;
  priceCurrency: string;
}

/** What the next completion will cost this Pioneer. Advisory: the server re-checks on completion. */
export function useEntitlement(enabled: boolean) {
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (): Promise<Entitlement | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/usage/entitlement');
      const json = (await res.json()) as { ok: boolean; data?: Entitlement; error?: { message: string } };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(
          res.status === 401
            ? 'Your sign-in expired. Go back to the home screen and sign in with Pi again.'
            : (json.error?.message ?? 'Couldn’t check your free documents. Please try again.'),
        );
      }
      setEntitlement(json.data);
      return json.data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t check your free documents. Please try again.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  return { entitlement, error, loading, refresh };
}

export function describePlan(e: Entitlement): string {
  if (e.unusedPaymentId) return 'Your next document is already paid for';
  if (!e.requiresPayment) {
    return `${e.freeCompletionsRemaining} free document${e.freeCompletionsRemaining === 1 ? '' : 's'} left`;
  }
  return `${e.priceAmount} ${formatCurrency(e.priceCurrency)} per document`;
}

export function formatCurrency(currency: string): string {
  return currency.toUpperCase() === 'PI' ? 'Pi' : currency;
}
