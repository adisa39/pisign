'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/pi/AuthProvider';
import { isPiEnvironment } from '@/lib/pi/environment';
import { piClient } from '@/lib/pi/piClient';
import { runPiPayment } from '@/lib/pi/runPiPayment';
import { apiFetch } from '@/lib/api/apiFetch';
import { getAppConfig } from '@/lib/clientConfig';
import { formatCurrency, useEntitlement } from '@/lib/useEntitlement';
import { AppHeader, ErrorNote } from '@/components/ui/Shell';
import { OpenInPiBrowser } from '@/components/OpenInPiBrowser';
import { IconCheck, IconExternal, Spinner } from '@/components/ui/Icons';

interface HandoffCheck {
  valid: boolean;
  matchesSignedInUser: boolean;
  expectedUsername: string | null;
  returnUrl: string;
}

/**
 * Opened in the Pi Browser from a regular browser (via the PiNet link) to
 * pay for a document prepared there. Pays with the normal Pi flow, then
 * sends the Pioneer back to their regular browser, where the waiting tab
 * finishes the document. See lib/payHandoff.ts.
 */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

export default function PayInPiBrowserPage({ params }: { params: { token: string } }) {
  const token = safeDecode(params.token);
  const { status, user, login, error: authError } = useAuth();
  const signedIn = status === 'authenticated';
  const { entitlement, refresh } = useEntitlement(signedIn);

  const [inPi, setInPi] = useState(true);
  const [pinetUrl, setPinetUrl] = useState<string | null>(null);
  const [check, setCheck] = useState<HandoffCheck | null>(null);
  const [stage, setStage] = useState<'ready' | 'paying' | 'paid'>('ready');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pi = isPiEnvironment();
    setInPi(pi);
    if (!pi) getAppConfig().then((c) => setPinetUrl(c.pinetUrl)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    if (!token) {
      setCheck({ valid: false, matchesSignedInUser: false, expectedUsername: null, returnUrl: '' });
      return;
    }
    let cancelled = false;
    apiFetch('/api/payments/handoff/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const json = (await res.json()) as { ok: boolean; data?: HandoffCheck; error?: { message: string } };
        if (!res.ok || !json.ok || !json.data) throw new Error(json.error?.message ?? 'Couldn’t check this payment link.');
        if (!cancelled) setCheck(json.data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Couldn’t check this payment link.');
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, token]);

  const alreadyCovered = !!entitlement && (!entitlement.requiresPayment || !!entitlement.unusedPaymentId);

  const pay = useCallback(async () => {
    if (!entitlement) return;
    setError(null);
    setStage('paying');
    try {
      await runPiPayment(crypto.randomUUID(), entitlement.priceAmount, 'Inkwell — document completion');
      setStage('paid');
      void refresh();
    } catch (err) {
      setStage('ready');
      setError(err instanceof Error ? err.message : 'Payment failed. Please try again.');
    }
  }, [entitlement, refresh]);

  async function returnToBrowser() {
    if (!check) return;
    setError(null);
    try {
      await piClient.openInSystemBrowser(check.returnUrl);
    } catch {
      setError('Couldn’t open your browser automatically. Switch back to it yourself — your document finishes there.');
    }
  }

  if (!inPi) {
    // Someone opened the payment link in a regular browser: it only works in the Pi Browser.
    return <OpenInPiBrowser pinetUrl={pinetUrl} path={`/pay/${encodeURIComponent(token)}`} />;
  }

  let body: React.ReactNode;
  if (!signedIn) {
    body = (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Pay for your document</h1>
        <p className="mt-2 text-[15px] text-ink/60">Sign in with Pi to pay for the document you prepared in your browser.</p>
        <button
          onClick={() => void login()}
          disabled={status === 'authenticating' || status === 'restoring'}
          className="btn-primary mt-6 h-14 w-full text-base"
        >
          {status === 'authenticating' || status === 'restoring' ? (
            <>
              <Spinner /> Waiting for Pi…
            </>
          ) : (
            'Sign in with Pi'
          )}
        </button>
        {authError && (
          <div className="mt-4 w-full text-left">
            <ErrorNote>{authError}</ErrorNote>
          </div>
        )}
      </>
    );
  } else if (!check || !entitlement) {
    body = error ? (
      <div className="w-full text-left">
        <ErrorNote>{error}</ErrorNote>
      </div>
    ) : (
      <Spinner className="h-7 w-7 text-brand" />
    );
  } else if (!token || !check.valid) {
    body = (
      <>
        <h1 className="text-xl font-semibold">This payment link has expired</h1>
        <p className="mt-2 text-[15px] text-ink/60">
          Go back to your browser and tap “Pay in the Pi Browser” again to get a new link. Your document is still there.
        </p>
      </>
    );
  } else if (!check.matchesSignedInUser) {
    body = (
      <>
        <h1 className="text-xl font-semibold">Different Pi account</h1>
        <p className="mt-2 text-[15px] text-ink/60">
          This payment is for <b>@{check.expectedUsername}</b>, but the Pi Browser is signed in as <b>@{user?.username}</b>. Sign in
          to the Pi Browser with @{check.expectedUsername} and open the link again, or sign in to your browser with @{user?.username}.
        </p>
      </>
    );
  } else if (stage === 'paid' || alreadyCovered) {
    body = (
      <>
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-white shadow-card">
          <IconCheck className="h-8 w-8" />
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          {stage === 'paid' ? 'Payment received' : entitlement.unusedPaymentId ? 'Already paid' : 'Nothing to pay'}
        </h1>
        <p className="mt-2 text-[15px] text-ink/60">
          {stage === 'paid' || entitlement.unusedPaymentId
            ? 'Go back to your browser to finish and download your document. It continues on its own.'
            : 'You have a free document available, so there’s nothing to pay. Go back to your browser to finish.'}
        </p>
        {piClient.canOpenInSystemBrowser() && (
          <button onClick={() => void returnToBrowser()} className="btn-primary mt-6 h-14 w-full text-base">
            <IconExternal /> Back to my browser
          </button>
        )}
        {error && (
          <div className="mt-4 w-full text-left">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
      </>
    );
  } else {
    body = (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Pay for your document</h1>
        <p className="mt-2 text-[15px] text-ink/60">
          You prepared a document in your browser as @{check.expectedUsername}. Pay here, then go back to download it.
        </p>
        <section className="card mt-6 w-full p-4 text-left">
          <p className="text-[13px] font-medium uppercase tracking-wide text-ink/45">Cost</p>
          <p className="mt-1 text-2xl font-bold tracking-tight">
            {entitlement.priceAmount} {formatCurrency(entitlement.priceCurrency)}
          </p>
          <p className="mt-1 text-[14px] text-ink/60">One signed document.</p>
        </section>
        <button onClick={() => void pay()} disabled={stage === 'paying'} className="btn-primary mt-6 h-14 w-full text-base">
          {stage === 'paying' ? (
            <>
              <Spinner /> Waiting for Pi payment…
            </>
          ) : (
            `Pay ${entitlement.priceAmount} ${formatCurrency(entitlement.priceCurrency)}`
          )}
        </button>
        {error && (
          <div className="mt-4 w-full text-left">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 pb-10 text-center">
        {body}
        <Link href="/" className="btn-ghost mt-4">
          Inkwell home
        </Link>
      </main>
    </div>
  );
}
