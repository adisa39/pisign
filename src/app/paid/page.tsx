'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppHeader } from '@/components/ui/Shell';
import { IconCheck } from '@/components/ui/Icons';
import { peekDraft } from '@/lib/editor/draftStore';

/**
 * Where the Pi Browser sends a Pioneer back to (in their regular browser)
 * after paying. It's usually a new tab: the document they prepared is
 * kept on this device, so "Finish my document" picks it up here; the
 * original tab, if still open, would also finish it — only one does.
 */
export default function PaidPage() {
  const [hasDraft, setHasDraft] = useState<boolean | null>(null);
  useEffect(() => {
    void peekDraft().then((d) => setHasDraft(d !== null));
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 pb-10 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-white shadow-card">
          <IconCheck className="h-8 w-8" />
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Payment received</h1>
        {hasDraft === false ? (
          <p className="mt-2 text-[15px] text-ink/60">
            Your document isn’t in this browser. Go back to the browser or tab where you prepared it: it finishes there on its own.
          </p>
        ) : (
          <p className="mt-2 text-[15px] text-ink/60">Your document is ready to finish and download.</p>
        )}
        {hasDraft !== false && (
          <Link href="/new" className="btn-primary mt-6 h-14 w-full text-base">
            Finish my document
          </Link>
        )}
        <Link href="/" className="btn-ghost mt-3">
          Inkwell home
        </Link>
      </main>
    </div>
  );
}
