'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AppHeader, ErrorNote } from '@/components/ui/Shell';
import { Spinner } from '@/components/ui/Icons';
import { parseCallback, takePendingSignIn } from '@/lib/pi/piSignIn';
import { setSessionToken } from '@/lib/api/apiFetch';

/**
 * Where Pi Sign-in sends a regular browser back to. The access token is
 * in the URL fragment (never sent to any server by the browser); we hand
 * it to our server once, which verifies it with Pi and returns our own
 * session, then wipe it from the address bar and history.
 */
export default function PiSignInCallbackPage() {
  const [error, setError] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState('/');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // React strict mode runs effects twice in dev
    started.current = true;

    const result = parseCallback(window.location.hash, takePendingSignIn());
    window.history.replaceState(null, '', window.location.pathname);
    setReturnTo(result.returnTo);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    (async () => {
      setSessionToken(null);
      const res = await fetch('/api/auth/pi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: result.accessToken, via: 'pi-signin' }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok: boolean;
        data?: { sessionToken: string };
        error?: { message: string };
      } | null;
      if (!res.ok || !json?.ok || !json.data?.sessionToken) {
        throw new Error(json?.error?.message ?? 'Sign-in failed. Please try again.');
      }
      setSessionToken(json.data.sessionToken);
      // A full load, so the whole app starts signed in.
      window.location.replace(result.returnTo);
    })().catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.'));
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
        {error ? (
          <>
            <h1 className="text-xl font-semibold">Couldn’t sign you in</h1>
            <div className="mt-4 w-full text-left">
              <ErrorNote>{error}</ErrorNote>
            </div>
            <Link href={returnTo} className="btn-primary mt-6 h-14 w-full text-base">
              Try again
            </Link>
          </>
        ) : (
          <>
            <Spinner className="h-7 w-7 text-brand" />
            <p className="mt-4 text-[15px] text-ink/60">Signing you in…</p>
          </>
        )}
      </main>
    </div>
  );
}
