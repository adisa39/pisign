import { afterEach, describe, expect, it } from 'vitest';
import { DOWNLOAD_TTL_MS, clearDownloads, getDownload, putDownload } from './downloadStore';

afterEach(() => clearDownloads());

describe('downloadStore', () => {
  it('returns the bytes for a fresh token', () => {
    const { token } = putDownload(new Uint8Array([1, 2, 3]));
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(Array.from(getDownload(token)!)).toEqual([1, 2, 3]);
  });

  it('forgets a token after it expires', () => {
    const now = 1_000_000;
    const { token, expiresAt } = putDownload(new Uint8Array([1]), now);
    expect(expiresAt).toBe(now + DOWNLOAD_TTL_MS);
    expect(getDownload(token, expiresAt - 1)).not.toBeNull();
    expect(getDownload(token, expiresAt)).toBeNull();
  });

  it('returns null for an unknown token', () => {
    expect(getDownload('nope')).toBeNull();
  });

  it('drops the oldest files when memory runs short', () => {
    const big = new Uint8Array(60 * 1024 * 1024);
    const a = putDownload(big).token;
    const b = putDownload(big).token;
    const c = putDownload(big).token; // 180 MB > 150 MB cap → a is dropped
    expect(getDownload(a)).toBeNull();
    expect(getDownload(b)).not.toBeNull();
    expect(getDownload(c)).not.toBeNull();
  });
});
