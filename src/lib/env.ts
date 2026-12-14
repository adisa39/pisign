import { z } from 'zod';

/**
 * All server-side configuration flows through here. Nothing reads
 * `process.env.X` directly elsewhere — that would let an unvalidated
 * or missing var reach a service silently. Validated once, on first read.
 *
 * No STORAGE_* vars: Inkwell is fully ephemeral by product decision —
 * document content is never persisted, so there is no storage
 * provider to configure. See /docs/architecture-decisions.md.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'sandbox', 'production']).default('development'),
  APP_BASE_URL: z.string().url(),

  MONGODB_URI: z.string().min(1),

  SESSION_JWT_SECRET: z.string().min(32, 'SESSION_JWT_SECRET must be at least 32 characters'),

  PI_API_BASE: z.string().url().default('https://api.minepi.com/v2'),
  // Pi's onboarding docs name the server API key PI_NETWORK_API_KEY;
  // PI_SERVER_API_KEY is this app's original name. Either works — the
  // resolved value is exposed as PI_SERVER_API_KEY (see transform below).
  PI_NETWORK_API_KEY: z.string().min(1).optional(),
  PI_SERVER_API_KEY: z.string().min(1).optional(),
  PI_SANDBOX: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  NEXT_PUBLIC_PI_SDK_VERSION: z.string().default('2.0'),

  FREE_COMPLETIONS_LIMIT: z.coerce.number().int().nonnegative().default(2),
  COMPLETION_PRICE_PI: z.coerce.number().positive().default(5),
  COMPLETION_PRICE_CURRENCY: z.string().default('PI'),

  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26214400),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Domain-verification key from the Pi Developer Portal, served at
  // /validation-key.txt. Differs per app (Testnet vs Mainnet), hence env.
  PI_VALIDATION_KEY: z.string().min(1).optional(),

  // ── Regular (non-Pi) browsers ──────────────────────────────────────
  // Pi Sign-in's public OAuth client id (Developer Portal → Pi Sign-in).
  // Not a secret. Without it, regular browsers get the "open in Pi
  // Browser" screen instead of signing in.
  PI_SIGNIN_CLIENT_ID: z.string().min(1).optional(),
  // This app's PiNet address, e.g. https://inkwell7860.pinet.com. Links
  // to it open the app in the Pi Browser from any other browser.
  PINET_APP_URL: z.string().url().optional(),
  // What regular browsers get: 'signin' = Pi Sign-in there, pay in the
  // Pi Browser, come back to download; 'open-in-pi' = a screen sending
  // them to the Pi Browser. Unset: 'signin' when PI_SIGNIN_CLIENT_ID is
  // set, else 'open-in-pi'. The Pi Browser itself is never affected.
  REGULAR_BROWSER_MODE: z.enum(['signin', 'open-in-pi']).optional(),
})
  .superRefine((v, ctx) => {
    if (!v.PI_NETWORK_API_KEY && !v.PI_SERVER_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PI_NETWORK_API_KEY'],
        message: 'Set PI_NETWORK_API_KEY (Pi Developers → Settings → API key)',
      });
    }
  })
  .transform(({ PI_NETWORK_API_KEY, PI_SERVER_API_KEY, ...rest }) => ({
    ...rest,
    PI_SERVER_API_KEY: (PI_NETWORK_API_KEY ?? PI_SERVER_API_KEY) as string,
  }));

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse({
    ...process.env,
    // On Render the public URL is only known after the first deploy;
    // Render exposes it as RENDER_EXTERNAL_URL, so use it when unset.
    APP_BASE_URL: process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL,
  });
  if (!parsed.success) {
    // Fail loudly with every problem listed, rather than surfacing a
    // confusing error deep inside a service.
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

let cached: Env | null = null;

/**
 * Validated on first *read*, not on import. `next build` imports every
 * route module to collect page data, and build environments (Docker
 * builds, Render/Railway build steps) usually don't have runtime
 * secrets — validating on import made the build itself crash. At
 * runtime the first request still fails loudly if anything is missing;
 * `/api/health` touches env so a deploy health check catches it.
 */
export const env: Env = new Proxy({} as Env, {
  get(_target, key: string | symbol) {
    // Not config keys: `then` is probed when the object passes through a
    // Promise, symbols by inspection/logging — neither should validate.
    if (typeof key === 'symbol' || key === 'then') return undefined;
    cached ??= loadEnv();
    return cached[key as keyof Env];
  },
});

/**
 * The logger is created at import time, so it gets its own tiny schema
 * of non-secret values with defaults — it must never trigger (or fail)
 * full validation during the build.
 */
export const loggerEnv = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).catch('production'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).catch('info'),
  })
  .parse(process.env);
