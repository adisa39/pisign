'use client';

import { useEffect, useState } from 'react';
import { AppHeader } from '@/components/ui/Shell';
import { LogoMark } from '@/components/brand/Logo';
import { QrCode } from '@/components/QrCode';
import { isMobileDevice } from '@/lib/pi/environment';

const APP_STORE_URL = 'https://apps.apple.com/app/pi-browser/id1560911608';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=pi.browser';

/**
 * Shown to regular-browser visitors when Inkwell runs in "open-in-pi"
 * mode: a link to the same page through the app's PiNet address, which
 * opens it in the Pi Browser (a QR code on computers).
 */
export function OpenInPiBrowser({ pinetUrl, path }: { pinetUrl: string | null; path: string }) {
  const [mobile, setMobile] = useState(true);
  useEffect(() => setMobile(isMobileDevice()), []);
  const href = `${pinetUrl ?? ''}${path}`;

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-6 pb-10 pt-10 text-center">
        <LogoMark size={64} />
        <h1 className="mt-5 text-2xl font-bold tracking-tight">Open Inkwell in the Pi Browser</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/60">
          Inkwell signs you in and takes payments with your Pi account, which works inside the Pi Browser.
        </p>

        {!pinetUrl ? (
          <p className="mt-6 text-[15px] text-ink/70">Open the Pi Browser and search for Inkwell.</p>
        ) : mobile ? (
          // _top: PiNet itself shows apps in a frame; the link must leave it.
          <a href={href} target="_top" className="btn-primary mt-8 h-14 w-full text-base">
            Open in Pi Browser
          </a>
        ) : (
          <div className="mt-8 flex flex-col items-center">
            <QrCode value={href} label="QR code that opens Inkwell in the Pi Browser" />
            <p className="mt-3 text-[14px] text-ink/60">Scan with your phone’s camera to open Inkwell in the Pi Browser.</p>
          </div>
        )}

        <p className="mt-8 text-[13px] text-ink/50">Don’t have the Pi Browser?</p>
        <div className="mt-2 flex gap-4 text-[14px] font-semibold text-brand">
          <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
            App Store
          </a>
          <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
            Google Play
          </a>
        </div>
      </main>
    </div>
  );
}
