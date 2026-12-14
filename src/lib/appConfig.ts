import { env } from '@/lib/env';

/** What the browser needs to know to handle visitors outside the Pi Browser. Nothing here is secret. */
export interface PublicAppConfig {
  regularBrowserMode: 'signin' | 'open-in-pi';
  /** Present only in 'signin' mode. */
  piSignIn: { clientId: string; redirectUri: string } | null;
  /** The app's PiNet address (opens the Pi Browser), or null when not configured. */
  pinetUrl: string | null;
}

export const PI_SIGNIN_CALLBACK_PATH = '/signin/callback';

export function getPublicAppConfig(): PublicAppConfig {
  const clientId = env.PI_SIGNIN_CLIENT_ID ?? null;
  const mode = env.REGULAR_BROWSER_MODE ?? (clientId ? 'signin' : 'open-in-pi');
  // 'signin' without a client id can't work: fall back rather than break.
  const regularBrowserMode = mode === 'signin' && clientId ? 'signin' : 'open-in-pi';
  return {
    regularBrowserMode,
    piSignIn:
      regularBrowserMode === 'signin' && clientId
        ? { clientId, redirectUri: new URL(PI_SIGNIN_CALLBACK_PATH, env.APP_BASE_URL).toString() }
        : null,
    pinetUrl: env.PINET_APP_URL ? env.PINET_APP_URL.replace(/\/+$/, '') : null,
  };
}

/** Where a Pi Browser page should send someone back to: the app's own address, opened in their regular browser. */
export function appUrl(path: string): string {
  return new URL(path, env.APP_BASE_URL).toString();
}

/** A link that opens this app's `path` in the Pi Browser (via PiNet), or the plain app URL when PiNet isn't configured. */
export function piBrowserUrl(path: string): string {
  const base = env.PINET_APP_URL ? env.PINET_APP_URL.replace(/\/+$/, '') : env.APP_BASE_URL.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
