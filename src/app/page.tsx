'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api/apiFetch';
import { isPiEnvironment } from '@/lib/pi/environment';
import { useAuth } from '@/lib/pi/AuthProvider';
import { describePlan, useEntitlement } from '@/lib/useEntitlement';
import { AppHeader, ErrorNote } from '@/components/ui/Shell';
import { LogoMark } from '@/components/brand/Logo';
import { IconDownload, IconPen, IconShield, IconUpload, Spinner } from '@/components/ui/Icons';

const STEPS = [
  { icon: IconUpload, title: 'Upload', text: 'PDF, photo (JPG/PNG) or Word (DOCX)' },
  { icon: IconPen, title: 'Fill & sign', text: 'Type text, pick dates, tick boxes, draw your signature' },
  { icon: IconDownload, title: 'Download', text: 'Get the finished PDF straight to your device' },
];

export default function HomePage() {
  const { status, user, error, login, logout } = useAuth();
  const signedIn = status === 'authenticated';
  const { entitlement } = useEntitlement(signedIn);

  // In the Pi Browser: a document prepared in a regular browser that is
  // waiting for payment (in case the PiNet link landed here, not on /pay).
  const [pendingPayToken, setPendingPayToken] = useState<string | null>(null);
  useEffect(() => {
    if (!signedIn || !isPiEnvironment()) return;
    let cancelled = false;
    apiFetch('/api/payments/handoff')
      .then(async (res) => {
        const json = (await res.json()) as { ok: boolean; data?: { token: string } | null };
        if (!cancelled && res.ok && json.ok) setPendingPayToken(json.data?.token ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  const showPendingPayment = !!pendingPayToken && !!entitlement?.requiresPayment && !entitlement.unusedPaymentId;

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-36 pt-8">
        <div className="flex items-center gap-3">
          <LogoMark size={52} />
          <div>
            <p className="text-[13px] font-medium uppercase tracking-wide text-brand">Document signing</p>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">Fill. Sign. Download.</h1>
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed text-ink/65">
          Fill in and sign any document with your Pi account — no printing, no scanning.
        </p>

        {signedIn && (
          <section className="card mt-6 flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="truncate text-[13px] text-ink/55">Signed in as @{user?.username}</p>
              <p className="text-[15px] font-semibold">{entitlement ? describePlan(entitlement) : ' '}</p>
            </div>
            {entitlement && !entitlement.requiresPayment && !entitlement.unusedPaymentId && (
              <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand-dark">
                Free
              </span>
            )}
          </section>
        )}

        {showPendingPayment && (
          <Link href={`/pay/${encodeURIComponent(pendingPayToken)}`} className="card mt-4 block border-brand/40 px-4 py-3.5">
            <p className="text-[15px] font-semibold">A document is waiting for payment</p>
            <p className="text-[13px] text-ink/60">You prepared it in your browser. Tap to pay here, then go back to download it.</p>
          </Link>
        )}

        <ol className="mt-6 space-y-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="card flex items-center gap-3.5 px-4 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Icon />
              </span>
              <div>
                <p className="text-[15px] font-semibold">
                  <span className="mr-1.5 text-ink/35">{i + 1}.</span>
                  {title}
                </p>
                <p className="text-[13px] leading-snug text-ink/60">{text}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="mt-6 flex items-start gap-2.5 text-[13px] leading-relaxed text-ink/60">
          <IconShield className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          Your documents never leave this session: nothing you upload or sign is stored on our servers.
        </p>

        {error && (
          <div className="mt-5">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}

        <footer className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink/45">
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-ink">
            Terms
          </Link>
          {signedIn && (
            <button onClick={logout} className="hover:text-ink">
              Sign out
            </button>
          )}
        </footer>
      </main>

      {/* Primary action stays within thumb reach on phones. */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-paper/95 pt-3 backdrop-blur">
        <div className="mx-auto max-w-md px-5">
          {status === 'restoring' ? (
            <button key="restoring" className="btn-primary h-14 w-full" disabled>
              <Spinner /> Loading…
            </button>
          ) : signedIn ? (
            <Link key="create" href="/new" className="btn-primary h-14 w-full text-base">
              <IconUpload /> Create a document
            </Link>
          ) : (
            <button
              key="sign-in"
              onClick={() => void login()}
              disabled={status === 'authenticating'}
              className="btn-primary h-14 w-full text-base"
            >
              {status === 'authenticating' ? (
                <>
                  <Spinner /> Waiting for Pi…
                </>
              ) : (
                'Sign in with Pi'
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
