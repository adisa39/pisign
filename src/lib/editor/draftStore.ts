'use client';

import type { EditorField } from './types';

/**
 * A document waiting to be paid for in the Pi Browser, kept ON THIS
 * DEVICE ONLY (IndexedDB) — never sent to or stored on our servers.
 * While the Pioneer is in the Pi Browser, the phone may unload this
 * browser tab, or Pi may send them back into a new tab; either way the
 * prepared document is still here when they return. It is deleted as
 * soon as the document is finished, when they leave it, or after
 * DRAFT_TTL_MS.
 */
export const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;
const DB_NAME = 'inkwell';
const STORE = 'drafts';
const KEY = 'awaiting-payment';

export interface Draft {
  savedAt: number;
  fileName: string;
  completionId: string;
  sourcePdf: ArrayBuffer;
  fields: EditorField[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser can’t keep the document while you pay.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local storage'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest | null, pick: (req: IDBRequest | null) => T): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(pick(req));
      tx.onerror = () => reject(tx.error ?? new Error('Local storage failed'));
      tx.onabort = () => reject(tx.error ?? new Error('Local storage failed'));
    });
  } finally {
    db.close();
  }
}

function fresh(value: unknown, now: number): Draft | null {
  const d = value as Draft | undefined;
  if (!d || typeof d.savedAt !== 'number' || !(d.sourcePdf instanceof ArrayBuffer) || !Array.isArray(d.fields)) return null;
  return now - d.savedAt <= DRAFT_TTL_MS ? d : null;
}

export async function saveDraft(draft: Omit<Draft, 'savedAt'>): Promise<void> {
  await withStore('readwrite', (s) => s.put({ ...draft, savedAt: Date.now() }, KEY), () => undefined);
}

/** The waiting draft, if any (left in place). */
export async function peekDraft(now = Date.now()): Promise<Draft | null> {
  try {
    return await withStore('readonly', (s) => s.get(KEY), (req) => fresh(req?.result, now));
  } catch {
    return null;
  }
}

/**
 * Takes the draft and removes it in one transaction, so if two tabs see
 * the payment arrive at once, only one of them finishes the document.
 */
export async function claimDraft(now = Date.now()): Promise<Draft | null> {
  try {
    const db = await openDb();
    try {
      return await new Promise<Draft | null>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        let result: Draft | null = null;
        const get = store.get(KEY);
        get.onsuccess = () => {
          if (get.result !== undefined) store.delete(KEY);
          result = fresh(get.result, now);
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error ?? new Error('Local storage failed'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearDraft(): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.delete(KEY), () => undefined);
  } catch {
    // Nothing to clear, or storage unavailable — either way nothing is left behind by us.
  }
}
