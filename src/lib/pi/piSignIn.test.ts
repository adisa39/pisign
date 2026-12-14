import { describe, expect, it } from 'vitest';
import { buildAuthorizeUrl, parseCallback, safeReturnPath, SIGNIN_REQUEST_TTL_MS } from './piSignIn';

const pending = { state: 'abc123', returnTo: '/new', createdAt: 1_000_000 };

describe('Pi Sign-in', () => {
  it('builds the implicit-flow authorize URL', () => {
    const url = new URL(buildAuthorizeUrl('client-1', 'https://inkwell.example/signin/callback', 'abc123'));
    expect(url.origin + url.pathname).toBe('https://accounts.pinet.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'token',
      client_id: 'client-1',
      redirect_uri: 'https://inkwell.example/signin/callback',
      scope: 'username',
      state: 'abc123',
    });
  });

  it('accepts a token whose state matches the request this browser made', () => {
    const r = parseCallback('#access_token=tok&token_type=Bearer&expires_in=3600&state=abc123', pending, 1_000_500);
    expect(r).toEqual({ ok: true, accessToken: 'tok', returnTo: '/new' });
  });

  it('rejects a mismatched or missing state (CSRF) and unknown requests', () => {
    expect(parseCallback('#access_token=tok&state=other', pending, 1_000_500).ok).toBe(false);
    expect(parseCallback('#access_token=tok', pending, 1_000_500).ok).toBe(false);
    expect(parseCallback('#access_token=tok&state=abc123', null, 1_000_500).ok).toBe(false);
  });

  it('rejects stale requests', () => {
    expect(parseCallback('#access_token=tok&state=abc123', pending, pending.createdAt + SIGNIN_REQUEST_TTL_MS + 1).ok).toBe(false);
  });

  it('reports Pi errors in plain words', () => {
    const r = parseCallback('#error=access_denied&state=abc123', pending, 1_000_500);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/declined/);
  });

  it('only returns to paths on this site', () => {
    expect(safeReturnPath('/new?x=1')).toBe('/new?x=1');
    expect(safeReturnPath('https://evil.example')).toBe('/');
    expect(safeReturnPath('//evil.example')).toBe('/');
    expect(safeReturnPath('/\\evil.example')).toBe('/');
    expect(safeReturnPath('/signin/callback')).toBe('/');
    expect(safeReturnPath(null)).toBe('/');
  });
});
