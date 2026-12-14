'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isPiEnvironment } from '@/lib/pi/environment';
import { getAppConfig } from '@/lib/clientConfig';
import { OpenInPiBrowser } from '@/components/OpenInPiBrowser';

// Readable anywhere: Pi's listing review and the PiNet preview need them.
const ALWAYS_OPEN = ['/privacy', '/terms'];

/**
 * In "open-in-pi" mode, regular browsers see a screen sending them to the
 * Pi Browser instead of the app. In "signin" mode (and always inside the
 * Pi Browser) this renders the app unchanged.
 */
export function BrowserGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const [gate, setGate] = useState<{ pinetUrl: string | null } | null>(null);

  useEffect(() => {
    if (isPiEnvironment()) return;
    let cancelled = false;
    getAppConfig()
      .then((config) => {
        if (!cancelled && config.regularBrowserMode === 'open-in-pi') setGate({ pinetUrl: config.pinetUrl });
      })
      .catch(() => undefined); // can't tell: show the app, whose sign-in explains itself
    return () => {
      cancelled = true;
    };
  }, []);

  if (gate && !ALWAYS_OPEN.includes(pathname)) {
    const path = typeof window === 'undefined' ? pathname : `${window.location.pathname}${window.location.search}`;
    return <OpenInPiBrowser pinetUrl={gate.pinetUrl} path={path} />;
  }
  return <>{children}</>;
}
