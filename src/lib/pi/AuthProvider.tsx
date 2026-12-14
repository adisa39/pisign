'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { piClient } from './piClient';
import { apiFetch, hasSessionToken, setSessionToken } from '@/lib/api/apiFetch';
import { isPiEnvironment } from './environment';
import { startPiSignIn } from './piSignIn';
import { getAppConfig } from '@/lib/clientConfig';
import { clearAllDrafts } from '@/lib/editor/draftStore';

export interface PiAuthUser {
  id: string;
  username: string;
}

type AuthStatus = 'restoring' | 'signed_out' | 'authenticating' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: PiAuthUser | null;
  error: string | null;
  login: () => Promise<PiAuthUser | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Pi.authenticate never settles outside the Pi Browser / Pi Sandbox,
// and can stall on a bad connection. Don't leave the button spinning.
const AUTH_TIMEOUT_MS = 60_000;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * One sign-in state for the whole app. The session token lives in this
 * tab's sessionStorage (see apiFetch.ts), so moving between screens —
 * home → editor → finished → home — keeps the Pioneer signed in; on
 * load we restore the user from the token instead of asking Pi again.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<PiAuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!hasSessionToken()) {
      setStatus('signed_out');
      return;
    }
    apiFetch('/api/auth/session')
      .then(async (res) => {
        const json = (await res.json()) as { ok: boolean; data?: { user: PiAuthUser } };
        if (cancelled) return;
        if (res.ok && json.ok && json.data) {
          setUser(json.data.user);
          setStatus('authenticated');
        } else {
          // 401 already cleared the token in apiFetch.
          setStatus('signed_out');
        }
      })
      .catch(() => {
        // Network hiccup: keep the token, but ask to sign in again (which
        // works offline-tolerantly once the network is back).
        if (!cancelled) setStatus('signed_out');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async () => {
    setStatus('authenticating');
    setError(null);

    // Outside the Pi Browser, Pi.authenticate can't work: use Pi Sign-in
    // (leaves this page and comes back via /signin/callback), or — in
    // fallback mode — BrowserGate is already sending people to the Pi Browser.
    if (!isPiEnvironment()) {
      try {
        const config = await getAppConfig();
        if (config.regularBrowserMode === 'signin' && config.piSignIn) {
          startPiSignIn(config.piSignIn, `${window.location.pathname}${window.location.search}`);
          return null; // stays 'authenticating' while the page navigates away
        }
        throw new Error('Open Inkwell in the Pi Browser to sign in.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
        setStatus('signed_out');
        return null;
      }
    }

    try {
      // piClient queues any payment reported by onIncompletePaymentFound;
      // it's resolved server-side below, once we have our session token.
      const auth = await withTimeout(
        piClient.login(),
        AUTH_TIMEOUT_MS,
        'Pi sign-in didn’t respond. Make sure Inkwell is open in the Pi Browser, then try again.',
      );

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
        throw new Error(json.error?.message ?? 'Sign-in failed. Please try again.');
      }
      setSessionToken(json.data.sessionToken);

      // Best-effort here: a failure is retried before the next payment
      // (piClient.ensureReadyForPayment), so it must not block sign-in.
      await piClient.resolveIncompletePayments().catch((err: unknown) => {
        console.warn('Could not resolve an incomplete Pi payment yet:', err);
      });

      setUser(json.data.user);
      setStatus('authenticated');
      return json.data.user;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      setUser(null);
      setStatus('signed_out');
      return null;
    }
  }, []);

  const logout = useCallback(() => {
    setSessionToken(null);
    // On a shared computer, leave nothing of this person's documents behind.
    void clearAllDrafts();
    setUser(null);
    setError(null);
    setStatus('signed_out');
  }, []);

  const value = useMemo(() => ({ status, user, error, login, logout }), [status, user, error, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
