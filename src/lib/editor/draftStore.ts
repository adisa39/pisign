'use client';

import type { EditorField } from './types';

/**
 * Documents waiting to be paid for in the Pi Browser, kept ON THIS DEVICE
 * ONLY (IndexedDB) — never sent to or stored on our servers. While the
 * Pioneer is in the Pi Browser, the phone may unload this browser tab, or
 * Pi may send them back into a new tab; either way the prepared document
 * is still here when they return.
 *
 * - One entry per document (keyed by its completionId), so two documents
 *   waiting in two tabs can't overwrite each other.
 * - Each entry records which account made it: another account signed in
 *   on the same browser never gets it, and its arrival deletes it.
 * - Deleted when finished, when left, on sign-out, or after DRAFT_TTL_MS.
 * - A finished document leaves a small marker (no content) so another tab
 *   waiting on the same document knows it was finished there.
 */
export const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;
const DB_NAME = 'inkwell';
const DB_VERSION = 2;
const STORE = 'pending-documents';
const LEGACY_STORE = 'drafts';

export interface Draft {
  ownerId: string;
  completionId: string;
  savedAt: number;
  fileName: string;
  sourcePdf: ArrayBuffer;
  fields: EditorField[];
}

interface FinishedMarker {
  ownerId: string;
  completionId: string;
  finishedAt: number;
  finished: true;
}

type Entry = Draft | FinishedMarker;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser can’t keep the document while you pay. Try another browser, or use the Pi Browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (db.objectStoreNames.contains(LEGACY_STORE)) db.deleteObjectStore(LEGACY_STORE); // unowned, single-slot format
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local storage'));
    req.onblocked = () => reject(new Error('Close other Inkwell tabs and try again.'));
  });
}

/** Runs `fn` in one transaction and resolves with its result once the transaction commits. */
async function transact<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result: T;
      fn(tx.objectStore(STORE), (value) => {
        result = value;
      });
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error('Local storage failed'));
      tx.onabort = () => reject(tx.error ?? new Error('Local storage failed'));
    });
  } finally {
    db.close();
  }
}

function isFinished(e: unknown): e is FinishedMarker {
  return !!e && (e as FinishedMarker).finished === true;
}

function isDraft(e: unknown): e is Draft {
  const d = e as Draft;
  return (
    !!d &&
    typeof d.ownerId === 'string' &&
    typeof d.completionId === 'string' &&
    typeof d.savedAt === 'number' &&
    d.sourcePdf instanceof ArrayBuffer &&
    Array.isArray(d.fields)
  );
}

function expired(e: Entry, now: number): boolean {
  return now - (isFinished(e) ? e.finishedAt : e.savedAt) > DRAFT_TTL_MS;
}

/** Walks every entry, deleting expired, malformed, and (when `ownerId` is given) other accounts' entries. */
function forEachKept(store: IDBObjectStore, now: number, ownerId: string | null, visit: (e: Entry) => void, end: () => void): void {
  const cursorReq = store.openCursor();
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (!cursor) {
      end();
      return;
    }
    const e = cursor.value as unknown;
    if ((!isDraft(e) && !isFinished(e)) || expired(e, now) || (ownerId !== null && e.ownerId !== ownerId)) {
      cursor.delete();
    } else {
      visit(e);
    }
    cursor.continue();
  };
}

export async function saveDraft(draft: Omit<Draft, 'savedAt'>): Promise<void> {
  await transact<void>('readwrite', (store, done) => {
    store.put({ ...draft, savedAt: Date.now() } satisfies Draft, draft.completionId);
    done(undefined);
  });
}

/**
 * The newest document this account left waiting on this device, if any.
 * Also clears out expired entries and any left by other accounts.
 */
export async function latestDraftFor(ownerId: string, now = Date.now()): Promise<Draft | null> {
  try {
    return await transact<Draft | null>('readwrite', (store, done) => {
      let newest: Draft | null = null;
      forEachKept(
        store,
        now,
        ownerId,
        (e) => {
          if (isDraft(e) && (!newest || e.savedAt > newest.savedAt)) newest = e;
        },
        () => done(newest),
      );
    });
  } catch {
    return null;
  }
}

/** Is any (unexpired) document waiting on this device? Reveals nothing about it. */
export async function hasAnyDraft(now = Date.now()): Promise<boolean> {
  try {
    return await transact<boolean>('readwrite', (store, done) => {
      let found = false;
      forEachKept(
        store,
        now,
        null,
        (e) => {
          if (isDraft(e)) found = true;
        },
        () => done(found),
      );
    });
  } catch {
    return false;
  }
}

export type ClaimResult =
  | { status: 'claimed'; draft: Draft }
  | { status: 'finished-elsewhere' }
  | { status: 'missing' };

/**
 * Takes this document's stored copy and removes it in one transaction, so
 * if two tabs see the payment arrive at once, only one finishes it; the
 * other learns it was finished elsewhere.
 */
export async function claimDraft(completionId: string, ownerId: string, now = Date.now()): Promise<ClaimResult> {
  try {
    return await transact<ClaimResult>('readwrite', (store, done) => {
      const get = store.get(completionId);
      get.onsuccess = () => {
        const e = get.result as unknown;
        if (isFinished(e) && e.ownerId === ownerId && !expired(e, now)) {
          done({ status: 'finished-elsewhere' });
        } else if (isDraft(e) && e.ownerId === ownerId && !expired(e, now)) {
          store.delete(completionId);
          done({ status: 'claimed', draft: e });
        } else {
          done({ status: 'missing' });
        }
      };
    });
  } catch {
    return { status: 'missing' };
  }
}

/** Replaces a finished document's copy with a content-free "finished" marker. */
export async function markFinished(completionId: string, ownerId: string): Promise<void> {
  try {
    await transact<void>('readwrite', (store, done) => {
      store.put({ ownerId, completionId, finishedAt: Date.now(), finished: true } satisfies FinishedMarker, completionId);
      done(undefined);
    });
  } catch {
    // Best-effort: only affects the message another waiting tab would show.
  }
}

export async function clearDraft(completionId: string): Promise<void> {
  try {
    await transact<void>('readwrite', (store, done) => {
      store.delete(completionId);
      done(undefined);
    });
  } catch {
    // Nothing to clear, or storage unavailable.
  }
}

/** Sign-out: nothing of this person's documents stays on the device. */
export async function clearAllDrafts(): Promise<void> {
  try {
    await transact<void>('readwrite', (store, done) => {
      store.clear();
      done(undefined);
    });
  } catch {
    // see clearDraft
  }
}
