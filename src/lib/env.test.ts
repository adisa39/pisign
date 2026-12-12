import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE = {
  APP_BASE_URL: 'http://localhost:3000',
  MONGODB_URI: 'mongodb://localhost:27017/pisign',
  SESSION_JWT_SECRET: 'x'.repeat(40),
};

async function loadEnvWith(vars: Record<string, string>) {
  vi.resetModules();
  for (const key of ['PI_NETWORK_API_KEY', 'PI_SERVER_API_KEY']) vi.stubEnv(key, '');
  for (const [key, value] of Object.entries({ ...BASE, ...vars })) vi.stubEnv(key, value);
  // vi.stubEnv('', …) sets an empty string; treat those as unset.
  for (const key of ['PI_NETWORK_API_KEY', 'PI_SERVER_API_KEY']) {
    if (process.env[key] === '') delete process.env[key];
  }
  return (await import('./env')).env;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('env Pi API key', () => {
  it('accepts PI_NETWORK_API_KEY (the name in Pi’s onboarding docs)', async () => {
    const env = await loadEnvWith({ PI_NETWORK_API_KEY: 'network-key' });
    expect(env.PI_SERVER_API_KEY).toBe('network-key');
  });

  it('still accepts the older PI_SERVER_API_KEY name', async () => {
    const env = await loadEnvWith({ PI_SERVER_API_KEY: 'server-key' });
    expect(env.PI_SERVER_API_KEY).toBe('server-key');
  });

  it('prefers PI_NETWORK_API_KEY when both are set', async () => {
    const env = await loadEnvWith({ PI_NETWORK_API_KEY: 'network-key', PI_SERVER_API_KEY: 'server-key' });
    expect(env.PI_SERVER_API_KEY).toBe('network-key');
  });

  it('fails clearly, on first read, when neither is set', async () => {
    const env = await loadEnvWith({});
    expect(() => env.PI_SERVER_API_KEY).toThrow(/PI_NETWORK_API_KEY/);
  });
});

describe('env APP_BASE_URL', () => {
  it('falls back to Render’s RENDER_EXTERNAL_URL when unset', async () => {
    const env = await loadEnvWith({ APP_BASE_URL: '', PI_NETWORK_API_KEY: 'k', RENDER_EXTERNAL_URL: 'https://pisign.onrender.com' });
    expect(env.APP_BASE_URL).toBe('https://pisign.onrender.com');
  });

  it('prefers an explicit APP_BASE_URL', async () => {
    const env = await loadEnvWith({ PI_NETWORK_API_KEY: 'k', RENDER_EXTERNAL_URL: 'https://pisign.onrender.com' });
    expect(env.APP_BASE_URL).toBe('http://localhost:3000');
  });
});
