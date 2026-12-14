'use client';

import type { PiAuthResult, PiPayment, PiPaymentCallbacks, PiPaymentData } from '@/types/pi-sdk';
import { apiFetch } from '@/lib/api/apiFetch';
import { isPiEnvironment } from './environment';

const SCOPES = ['username', 'payments'];

let initialized = false;
let authenticatedThisPage = false;
// Payments reported by onIncompletePaymentFound before we have our own
// session token (the callback fires during Pi.authenticate, i.e. before
// POST /api/auth/pi). Flushed by resolveIncompletePayments().
const pendingIncompletePaymentIds = new Set<string>();

function onIncompletePaymentFound(payment: PiPayment): void {
  if (payment?.identifier) pendingIncompletePaymentIds.add(payment.identifier);
}

/**
 * Mirrors the PiService pattern from the Pi Network docs: one place
 * that owns window.Pi so calls aren't scattered across components.
 * Pi.init() must run before any other SDK call, and the SDK script
 * must be present in every environment — see app/layout.tsx head.
 */
export const piClient = {
  init(): void {
    if (initialized) return;
    if (!window.Pi) {
      throw new Error('Pi SDK not found — please open Inkwell in the Pi Browser.');
    }
    window.Pi.init({
      version: process.env.NEXT_PUBLIC_PI_SDK_VERSION ?? '2.0',
      sandbox: process.env.NEXT_PUBLIC_PI_SANDBOX === 'true',
    });
    initialized = true;
  },

  /** Runs Pi.authenticate with the scopes the whole app needs (payments included). */
  async login(): Promise<PiAuthResult> {
    this.init();
    const auth = await window.Pi!.authenticate(SCOPES, onIncompletePaymentFound);
    authenticatedThisPage = true;
    return auth;
  },

  /**
   * The Pi SDK only allows createPayment after authenticate() (with
   * the `payments` scope) has run in the *current page*. Our session
   * cookie survives a reload but the SDK's state doesn't — so re-run
   * authenticate here when needed, then clear any stranded payment
   * (the SDK refuses new payments while one is incomplete).
   */
  async ensureReadyForPayment(): Promise<void> {
    if (!authenticatedThisPage) await this.login();
    await this.resolveIncompletePayments();
  },

  /** Hands every reported incomplete payment to the backend to complete or cancel. Needs our session. */
  async resolveIncompletePayments(): Promise<void> {
    for (const piPaymentId of Array.from(pendingIncompletePaymentIds)) {
      const res = await apiFetch('/api/payments/pi/incomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ piPaymentId }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
        throw new Error(json?.error?.message ?? 'A previous Pi payment could not be resolved. Please try again.');
      }
      pendingIncompletePaymentIds.delete(piPaymentId);
    }
  },

  /**
   * True inside a Pi Browser that can hand links to the phone's own browser.
   * The SDK script defines openUrlInSystemBrowser in EVERY browser, so the
   * function existing isn't enough: in Chrome/Safari it does nothing, and
   * those browsers must download the file themselves.
   */
  canOpenInSystemBrowser(): boolean {
    return (
      typeof window !== 'undefined' &&
      isPiEnvironment() &&
      typeof window.Pi?.openUrlInSystemBrowser === 'function'
    );
  },

  /** Opens an https URL in the phone's system browser (downloads work there). */
  async openInSystemBrowser(url: string): Promise<void> {
    this.init();
    await window.Pi!.openUrlInSystemBrowser!(url);
  },

  createPayment(data: PiPaymentData, callbacks: PiPaymentCallbacks): void {
    if (!window.Pi) throw new Error('Pi SDK not available');
    window.Pi.createPayment(data, callbacks);
  },
};
