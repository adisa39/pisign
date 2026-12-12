'use client';

/**
 * Every call from the browser to our own /api goes through here.
 *
 * The session travels as an `Authorization: Bearer` header, not a
 * cookie. Inside the Pi Sandbox (and Pi Browser) the app runs in a
 * cross-site iframe, where browsers that block third-party cookies
 * (Chrome Incognito, tracking protection, Safari) silently drop a
 * session cookie — sign-in "works" and then every request is a 401.
 * A header is never blocked, and it also can't be attached by another
 * site, so there's no cross-site request forgery to defend against.
 *
 * The token is kept in sessionStorage: it survives a reload of this tab
 * but not closing it. Pi apps re-run Pi.authenticate on load anyway.
 */
const STORAGE_KEY = 'pisign_session';
let memoryToken: string | null = null;

function readToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    memoryToken = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in some embedded contexts — memory only then.
  }
  return memoryToken;
}

export function setSessionToken(token: string | null): void {
  memoryToken = token;
  try {
    if (token) window.sessionStorage.setItem(STORAGE_KEY, token);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // see readToken
  }
}

export function hasSessionToken(): boolean {
  return readToken() !== null;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = readToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401) setSessionToken(null); // expired or invalid — force a fresh sign-in
  return res;
}
