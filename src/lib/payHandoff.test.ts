import { beforeAll, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
  vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017/pisign');
  vi.stubEnv('SESSION_JWT_SECRET', 'h'.repeat(40));
  vi.stubEnv('PI_NETWORK_API_KEY', 'k');
});

describe('payment hand-off tokens', () => {
  it('round-trips the account it was made for', async () => {
    const { issueHandoffToken, verifyHandoffToken } = await import('./payHandoff');
    const { token, expiresAt } = await issueHandoffToken('u1');
    expect(await verifyHandoffToken(token)).toEqual({ userId: 'u1', expiresAt });
  });

  it('expires after 30 minutes', async () => {
    const { issueHandoffToken, verifyHandoffToken, HANDOFF_TTL_SECONDS } = await import('./payHandoff');
    const now = Date.now();
    const { token } = await issueHandoffToken('u1', now);
    expect(await verifyHandoffToken(token, now + (HANDOFF_TTL_SECONDS - 5) * 1000)).not.toBeNull();
    expect(await verifyHandoffToken(token, now + (HANDOFF_TTL_SECONDS + 5) * 1000)).toBeNull();
  });

  it('is not interchangeable with session or revision tokens', async () => {
    const { verifyHandoffToken, issueHandoffToken } = await import('./payHandoff');
    const { issueSessionToken, verifySessionToken } = await import('./session');
    const { issueRevisionToken } = await import('./revision');

    const session = await issueSessionToken({ userId: 'u1', piUid: 'p1' });
    expect(await verifyHandoffToken(session)).toBeNull();
    const revision = await issueRevisionToken({ userId: 'u1', sourceSha256: 'x', remaining: 1 });
    expect(await verifyHandoffToken(revision.token)).toBeNull();

    const { token } = await issueHandoffToken('u1');
    await expect(verifySessionToken(token)).rejects.toThrow();
  });

  it('carries no username and a distinct id per link', async () => {
    const { issueHandoffToken } = await import('./payHandoff');
    const a = await issueHandoffToken('u1');
    const b = await issueHandoffToken('u1');
    expect(a.token).not.toBe(b.token);
    const payload = JSON.parse(Buffer.from(a.token.split('.')[1] ?? '', 'base64url').toString());
    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'jti', 'sub']);
  });

  it('remembers one pending hand-off per user until it expires or is cleared', async () => {
    const { rememberPendingHandoff, getPendingHandoff, clearPendingHandoff } = await import('./payHandoff');
    const now = Date.now();
    rememberPendingHandoff('u2', 'tok', Math.floor(now / 1000) + 60);
    expect(getPendingHandoff('u2', now)?.token).toBe('tok');
    expect(getPendingHandoff('u2', now + 61_000)).toBeNull();
    rememberPendingHandoff('u2', 'tok2', Math.floor(now / 1000) + 60);
    clearPendingHandoff('u2');
    expect(getPendingHandoff('u2', now)).toBeNull();
  });
});
