import { beforeAll, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
  vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017/pisign');
  vi.stubEnv('SESSION_JWT_SECRET', 'r'.repeat(40));
  vi.stubEnv('PI_NETWORK_API_KEY', 'k');
});

describe('revision tokens', () => {
  it('round-trips user, document hash and remaining count', async () => {
    const { issueRevisionToken, verifyRevisionToken } = await import('./revision');
    const { token } = await issueRevisionToken({ userId: 'u1', sourceSha256: 'abc', remaining: 3 });
    const grant = await verifyRevisionToken(token);
    expect(grant).toMatchObject({ userId: 'u1', sourceSha256: 'abc', remaining: 3 });
    expect(grant?.jti).toBeTruthy();
  });

  it('keeps the original expiry when a revision issues the next grant', async () => {
    const { issueRevisionToken, verifyRevisionToken } = await import('./revision');
    const exp = Math.floor(Date.now() / 1000) + 600;
    const { token } = await issueRevisionToken({ userId: 'u1', sourceSha256: 'abc', remaining: 2 }, exp);
    expect((await verifyRevisionToken(token))?.expiresAt).toBe(exp);
  });

  it('rejects expired and tampered tokens', async () => {
    const { issueRevisionToken, verifyRevisionToken } = await import('./revision');
    const past = Math.floor(Date.now() / 1000) - 5;
    const { token: expired } = await issueRevisionToken({ userId: 'u1', sourceSha256: 'abc', remaining: 1 }, past);
    expect(await verifyRevisionToken(expired)).toBeNull();
    const { token } = await issueRevisionToken({ userId: 'u1', sourceSha256: 'abc', remaining: 1 });
    expect(await verifyRevisionToken(token.slice(0, -2) + 'xx')).toBeNull();
  });

  it('is not interchangeable with a session token', async () => {
    const { issueRevisionToken, verifyRevisionToken } = await import('./revision');
    const { issueSessionToken, verifySessionToken } = await import('./session');
    const session = await issueSessionToken({ userId: 'u1', piUid: 'p1' });
    expect(await verifyRevisionToken(session)).toBeNull();
    const { token } = await issueRevisionToken({ userId: 'u1', sourceSha256: 'abc', remaining: 1 });
    await expect(verifySessionToken(token)).rejects.toThrow();
  });
});
