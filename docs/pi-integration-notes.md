# Pi Network Integration Notes

Read from `https://developers.minepi.com/docs` on 2026-09-18. Re-verify against
the live docs before relying on this if it has aged more than a few months —
Pi's Platform API is v2 and the docs note breaking changes can ship without
notice for security/privacy fixes.

## SDK installation

Client SDK is a CDN script, not an npm package:

```html
<script src="https://sdk.minepi.com/pi-sdk.js"></script>
```

Must be present in **every** environment including production — the Pi
Browser does not inject `window.Pi`. We load it in `src/app/layout.tsx` with
`strategy="beforeInteractive"`.

Before any other SDK call:

```js
Pi.init({ version: "2.0", sandbox: true }); // sandbox: false in production
```

## Authentication

1. Client: `const auth = await Pi.authenticate(['username', 'payments'], onIncompletePaymentFound)`
   → returns `{ accessToken, user: { uid, username } }`.
2. Client sends `accessToken` to our backend (`POST /api/auth/pi`).
3. Backend calls `GET https://api.minepi.com/v2/me` with
   `Authorization: Bearer <accessToken>` to verify it and get the confirmed
   `uid`/`username`. **The client's `auth.user` object is never trusted
   directly** — only what `/me` returns. See `AuthService.authenticateWithPi`.
4. Backend upserts our `User` by `piUid` and issues our own session (httpOnly
   JWT, sent as an `Authorization: Bearer` header) — a completely separate
   credential from the Pi access token.

`onIncompletePaymentFound` is a required callback passed to `authenticate()`.
It fires *during* `authenticate()`, before we have our session token, so
`piClient` queues the payment id and, once signed in, posts it to
`POST /api/payments/pi/incomplete` (`PiPaymentService.resolveIncomplete`).
The server re-reads the payment from Pi, checks it belongs to the signed-in
Pioneer, then **completes** it if a blockchain transaction exists (it becomes
a paid-but-unused credit that unlocks their next document) or **cancels** it
otherwise. This matters: the SDK refuses every new payment while one is
incomplete. `piClient.ensureReadyForPayment()` retries the queue before each
payment, and re-runs `authenticate()` if the page was reloaded (the SDK only
allows `createPayment` after `authenticate` in the current page).

## Payments (U2A — user pays app)

Three-step handshake, split across client and server:

1. **Client** — `Pi.createPayment({ amount, memo, metadata }, callbacks)`.
   - `onReadyForServerApproval(paymentId)` → client calls our backend.
   - `onReadyForServerCompletion(paymentId, txid)` → client calls our backend.
   - `onCancel` / `onError` must be handled — never assume success.
2. **Backend, on approval** — `POST /v2/payments/{paymentId}/approve` with
   `Authorization: Key <PI_SERVER_API_KEY>`.
3. **Backend, on completion** — `POST /v2/payments/{paymentId}/complete` with
   the same auth header and body `{ "txid": "<txid>" }`.

The Server API Key is **server-only** and must never reach client code — it's
read in exactly one module, `src/lib/pi/platformClient.ts`.

We only deliver the paid feature (final PDF) after our backend receives a
successful `/complete` response — never on a client-side `paid=true` flag, per
spec. `PiPaymentService` implements it:

- **Approve** fetches the payment from Pi *first* and verifies the owner
  (`user_uid` = session's Pi uid), direction and amount, and only then
  approves — an under-priced or someone else's payment is never approved.
- **Complete / cancel** are owner-checked and idempotent (a retried call
  can't move a completed payment backwards).
- Payment ids are URL-encoded before being put in Platform API paths.

Replay protection: `Payment.piPaymentId` is unique and `Payment.consumed` is
flipped atomically, so one Pi payment unlocks exactly one document. A
completed-but-unconsumed payment (reload, failed generation, recovered
incomplete payment) is reused automatically instead of charging again.

**Session transport:** a Bearer token in the `Authorization` header, kept in
sessionStorage (`src/lib/api/apiFetch.ts`), not a cookie. `sandbox.minepi.com`
and Pi Browser embed the app in a cross-site iframe, where browsers that block
third-party cookies silently drop a session cookie (sign-in appears to work,
then every request is a 401 — hit in Sandbox testing). A header also can't be
attached by another site, so there is no CSRF exposure. Tokens expire after 24h.

## Environments

| Concept | What it is |
|---|---|
| Localhost | Dev server, e.g. `http://localhost:3000` |
| Sandbox URL | `sandbox.minepi.com` — Pi maps your localhost onto this for desktop-browser testing with Test Pi |
| Hosted URL | Where the app is actually deployed (Vercel/AWS/etc.) |
| App URL | The `https://` domain Pioneers hit inside the Pi Browser |

**Manual Developer Portal steps (cannot be automated from this codebase):**

1. Open the Developer Portal *inside the Pi Browser* at `pi://develop.pinet.com`.
2. Register **two separate apps** — one on Pi Testnet, one on Pi Mainnet. The
   network cannot be changed after registration.
3. For each app: set the Development URL (maps to the Sandbox URL), generate
   the **Server API Key**, and create the app's Pi wallet (its private key
   cannot be recovered if lost — store it in Secrets Manager, not in the repo).
4. Use the Testnet app's key everywhere except the Mainnet deployment.
   `NEXT_PUBLIC_PI_SANDBOX` is about *where the app is opened*, not the
   network: `true` only for desktop testing via `sandbox.minepi.com`,
   `false` for any deploy opened in the Pi Browser (including Testnet).

Step-by-step hosting + Portal walkthrough: `docs/deployment.md`.

## Known gaps / next integration work

- The whole payment flow has not yet been exercised against a real
  Testnet app through `sandbox.minepi.com` — do that before anything else.
- Blob downloads (`<a download>`) inside the Pi Browser webview are
  unverified; the review screen offers "Open the PDF" as a fallback.
- A2U payouts, ads, and other native features are out of scope for MVP and
  intentionally not integrated.
