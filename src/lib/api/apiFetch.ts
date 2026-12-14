'use client';

import { isPiEnvironment } from '@/lib/pi/environment';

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
 * Where the token is kept:
 * - Pi Browser: sessionStorage — survives a reload of this tab but not
 *   closing it; Pi apps re-run Pi.authenticate on load anyway.
 * - Regular browsers (Pi Sign-in): localStorage, shared by this site's
 *   tabs, because after paying in the Pi Browser the Pioneer is sent
 *   back into a NEW tab, which must still be signed in to finish the
 *   document. Same 24h token lifetime; "Sign out" removes it.
 */
const STORAGE_KEY = 'pisign_session';
let memoryToken: string | null = null;

function storage(): Storage | null {
  try {
    return isPiEnvironment() ? window.sessionStorage : window.localStorage;
  } catch {
    // Storage can be unavailable in some embedded contexts — memory only then.
    return null;
  }
}

function readToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    memoryToken = storage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    // see storage()
  }
  return memoryToken;
}

export function setSessionToken(token: string | null): void {
  memoryToken = token;
  try {
    const s = storage();
    if (token) s?.setItem(STORAGE_KEY, token);
    else s?.removeItem(STORAGE_KEY);
  } catch {
    // see storage()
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
