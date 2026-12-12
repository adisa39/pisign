'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePiAuth } from '@/lib/pi/usePiAuth';
import { apiFetch } from '@/lib/api/apiFetch';

interface Entitlement {
  requiresPayment: boolean;
  freeCompletionsRemaining: number;
  priceAmount: number;
  priceCurrency: string;
}

export default function HomePage() {
  const { status, user, error, login } = usePiAuth();
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    apiFetch('/api/usage/entitlement')
      .then((res) => res.json())
      .then((json: { ok: boolean; data?: Entitlement }) => {
        if (!cancelled && json.ok && json.data) setEntitlement(json.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-4xl font-semibold tracking-tight text-ink">Fill. Sign. Download.</h1>
      <p className="mt-3 text-base text-ink/60">
        Upload a document, fill it in, sign it by hand, and get a finished PDF — right inside Pi
        Browser. Nothing you upload or sign is stored on our servers.
      </p>

      {status !== 'authenticated' ? (
        <button
          onClick={login}
          disabled={status === 'authenticating'}
          className="mt-10 h-14 w-full rounded-xl2 bg-accent text-base font-medium text-white transition active:scale-[0.98] disabled:opacity-60"
        >
          {status === 'authenticating' ? 'Signing in…' : 'Sign in with Pi'}
        </button>
      ) : (
        <div className="mt-10 flex flex-col gap-3">
          <p className="text-sm text-ink/60">Signed in as {user?.username}</p>
          {entitlement && (
            <p className="text-sm text-ink/60">
              {entitlement.requiresPayment
                ? `${entitlement.priceAmount} ${entitlement.priceCurrency} per document from here on`
                : `${entitlement.freeCompletionsRemaining} free completion${entitlement.freeCompletionsRemaining === 1 ? '' : 's'} remaining`}
            </p>
          )}
          <Link
            href="/new"
            className="flex h-14 w-full items-center justify-center rounded-xl2 bg-accent text-base font-medium text-white transition active:scale-[0.98]"
          >
            Create document
          </Link>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      <footer className="mt-12 flex gap-4 text-xs text-ink/40">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </main>
  );
}
