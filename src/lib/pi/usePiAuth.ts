'use client';

import { useCallback, useState } from 'react';
import { piClient } from './piClient';
import { apiFetch, setSessionToken } from '@/lib/api/apiFetch';

export interface PiAuthUser {
  id: string;
  username: string;
}

interface UsePiAuthState {
  status: 'idle' | 'authenticating' | 'authenticated' | 'error';
  user: PiAuthUser | null;
  error: string | null;
}

export function usePiAuth() {
  const [state, setState] = useState<UsePiAuthState>({ status: 'idle', user: null, error: null });

  const login = useCallback(async () => {
    setState({ status: 'authenticating', user: null, error: null });
    try {
      // piClient queues any payment reported by onIncompletePaymentFound;
      // it's resolved server-side below, once we have our session token.
      const auth = await piClient.login();

      setSessionToken(null); // never send a previous Pioneer's token with a new sign-in
      const res = await apiFetch('/api/auth/pi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: auth.accessToken }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { user: PiAuthUser; sessionToken: string };
        error?: { message: string };
      };

      if (!res.ok || !json.ok || !json.data?.sessionToken) {
        throw new Error(json.error?.message ?? 'Sign-in failed');
      }
      setSessionToken(json.data.sessionToken);

      // Best-effort here: a failure is retried before the next payment
      // (piClient.ensureReadyForPayment), so it must not block sign-in.
      await piClient.resolveIncompletePayments().catch((err: unknown) => {
        console.warn('Could not resolve an incomplete Pi payment yet:', err);
      });

      setState({ status: 'authenticated', user: json.data.user, error: null });
      return json.data.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed';
      setState({ status: 'error', user: null, error: message });
      return null;
    }
  }, []);

  return { ...state, login };
}
