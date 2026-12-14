/**
 * Pi Sign-in: Pi's OAuth 2.0 implicit flow for regular browsers
 * (https://github.com/pi-apps/pi-platform-docs/blob/master/pi-sign-in.md).
 * We send the browser to accounts.pinet.com; the Pioneer approves in the
 * Pi Browser; Pi sends this browser back to /signin/callback with an
 * access token in the URL fragment. The token is then verified by our
 * server against Pi's /me exactly like a Pi Browser sign-in.
 */
export const PI_AUTHORIZE_URL = 'https://accounts.pinet.com/oauth/authorize';
const STORAGE_KEY = 'inkwell_pi_signin';
// Long enough to approve on a phone; a stale request is refused.
export const SIGNIN_REQUEST_TTL_MS = 15 * 60 * 1000;

export interface PendingSignIn {
  state: string;
  returnTo: string;
  createdAt: number;
}

export function buildAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL(PI_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'username');
  url.searchParams.set('state', state);
  return url.toString();
}

/** Only same-site paths, so the callback can't be used to redirect elsewhere. */
export function safeReturnPath(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return '/';
  if (path.startsWith('/signin/')) return '/';
  return path;
}

export type CallbackResult =
  | { ok: true; accessToken: string; returnTo: string }
  | { ok: false; error: string; returnTo: string };

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'You declined the sign-in in Pi. Try again when you’re ready.',
  cancelled: 'The Pi sign-in was cancelled.',
  expired: 'The Pi sign-in request timed out. Please try again.',
  server_error: 'Pi couldn’t complete the sign-in just now. Please try again.',
};

/**
 * Reads the callback fragment and checks it against the request this
 * browser started. `state` is kept in localStorage (not sessionStorage)
 * because the browser may come back in a different tab.
 */
export function parseCallback(hash: string, pending: PendingSignIn | null, now = Date.now()): CallbackResult {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const returnTo = safeReturnPath(pending?.returnTo);
  const state = params.get('state');
  if (!pending || !state || state !== pending.state) {
    return { ok: false, error: 'This sign-in link isn’t from this browser, or was already used. Please sign in again.', returnTo };
  }
  if (now - pending.createdAt > SIGNIN_REQUEST_TTL_MS) {
    return { ok: false, error: 'The sign-in took too long. Please try again.', returnTo };
  }
  const error = params.get('error');
  if (error) return { ok: false, error: ERROR_MESSAGES[error] ?? 'Pi sign-in failed. Please try again.', returnTo };
  const accessToken = params.get('access_token');
  if (!accessToken) return { ok: false, error: 'Pi didn’t return a sign-in token. Please try again.', returnTo };
  return { ok: true, accessToken, returnTo };
}

export function savePendingSignIn(pending: PendingSignIn): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
}

/** Returns and forgets the pending request (each one is single-use). */
export function takePendingSignIn(): PendingSignIn | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PendingSignIn>;
    if (typeof value.state !== 'string' || typeof value.returnTo !== 'string' || typeof value.createdAt !== 'number') {
      return null;
    }
    return { state: value.state, returnTo: value.returnTo, createdAt: value.createdAt };
  } catch {
    return null;
  }
}

/** Leaves this page for Pi's sign-in. Resolves never (the page navigates away). */
export function startPiSignIn(config: { clientId: string; redirectUri: string }, returnTo: string): void {
  const state = crypto.randomUUID();
  savePendingSignIn({ state, returnTo: safeReturnPath(returnTo), createdAt: Date.now() });
  window.location.assign(buildAuthorizeUrl(config.clientId, config.redirectUri, state));
}
