/**
 * Pi embeds the app in an iframe (the Pi Sandbox on *.minepi.com, and
 * Pi Browser on *.pinet.com). Per Pi's agent onboarding guide
 * (developers.minepi.com/agents.md):
 *  - never send X-Frame-Options (it would block the embed outright)
 *  - frame-ancestors: only 'self', https://*.pinet.com, https://*.minepi.com
 *  - connect-src: 'self' plus https://socialchain.app (Pi SDK API calls)
 * Only these two directives are set, so scripts, workers, images etc.
 * are not otherwise restricted by this policy.
 */
const isDev = process.env.NODE_ENV === 'development';

const contentSecurityPolicy = [
  "frame-ancestors 'self' https://*.pinet.com https://*.minepi.com",
  // `ws:` only in dev, for Next's hot-reload socket.
  `connect-src 'self' https://socialchain.app${isDev ? ' ws:' : ''}`,
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: 'standalone',
  experimental: {
    // Loaded with Node's require at runtime instead of being bundled:
    // pino's transports (pino-pretty) run in a worker thread that
    // webpack can't resolve, and mongoose is server-only anyway.
    serverComponentsExternalPackages: ['pino', 'pino-pretty', 'mongoose'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // These URLs carry a payment-link token or a sign-in result: never
        // pass them on to other sites (e.g. the app store links) as a Referer.
        source: '/pay/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/signin/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
};

module.exports = nextConfig;
