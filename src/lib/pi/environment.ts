'use client';

/**
 * Is this page running where the Pi SDK can sign in and pay — the Pi
 * Browser (or the Pi Sandbox during development)? Everywhere else is a
 * "regular browser", which gets Pi Sign-in and pays via a hand-off to
 * the Pi Browser (or, in fallback mode, is sent to the Pi Browser).
 *
 * The Pi Browser identifies itself with "PiBrowser" in its user agent;
 * PiNet's own pages rely on the same check.
 *
 * Call only in the browser (effects, event handlers): on the server it
 * answers true so the first render matches the Pi Browser flow.
 */
export function isPiEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true;
  if (process.env.NEXT_PUBLIC_PI_SANDBOX === 'true') return true;
  return /pibrowser/i.test(navigator.userAgent);
}

/** Phones and tablets, where a PiNet link can open the Pi Browser app directly. */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
}
