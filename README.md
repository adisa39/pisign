# Inkwell

Mobile-first Pi Browser app: Pioneers upload a document, fill it in, sign it
by hand, and download the completed PDF. Pi Network handles authentication
and payment; the handwritten canvas signature is the document signature
(not automatically a legally qualified e-signature).

**Inkwell is fully ephemeral by design** — no uploaded or completed document
is ever stored server-side. See `docs/architecture-decisions.md` for why,
and what that trades off against the original spec's "document history"
feature.

## Status

Incremental build-out, not a finished app.

**Implemented:**
- ✅ Pi authentication: client login → server-side `/me` verification → our
  own session token (Bearer header, works inside Pi's iframe) → `User` upsert
- ✅ Upload normalization (`/api/uploads/convert`): PDF, PNG/JPEG, and DOCX
  all validated (extension + MIME + magic bytes) and converted to a single
  in-memory PDF — DOCX conversion needs LibreOffice on the deployment image,
  see the architecture doc
- ✅ Free-completion tracking with a concurrency-safe atomic reservation
  (`UsageService`)
- ✅ Full Pi payment state machine (`PiPaymentService` +
  `/api/payments/pi/*`): amount verified server-side against backend config,
  approve/complete/cancel, atomic replay-protected "consume"
- ✅ `PdfService`: fills text/date/checkbox/signature fields and renders them
  directly onto the page (manual overlay, not AcroForm — see architecture
  doc), entirely in memory
- ✅ `CompletionService` + `/api/completions`: generates the final PDF
  *before* touching trial/payment state, so a failed generation never costs
  the user anything; streams the result back and stores nothing
- ✅ Structured logging with mandatory redaction of tokens/signature/PDF bytes
- ✅ Audit trail (`AuditEvent`) with SHA-256 content hashes for
  tamper-evidence, without retaining content
- ✅ Field editor (`/new`): client-side PDF rendering via pdf.js, drag/resize
  field placement (text/date/checkbox/signature), mobile-first top bar +
  bottom nav per spec
- ✅ Signature pad: touch-first, transparent background, high-DPI, Clear/Undo/Confirm
- ✅ Review → Pi payment (when required) → `/api/completions` → browser download,
  end to end
- ⬜ Desktop editor layout (left thumbnail rail / right property panel) — the
  mobile layout works at any width but doesn't yet switch to the spec's
  desktop arrangement
- ✅ Incomplete-payment recovery (`/api/payments/pi/incomplete`) and reuse of
  paid-but-unused payments, so a Pioneer is never charged twice
- 🟨 Tests: `PdfService` covered (`npm test`); payment/usage services not yet
- ⬜ Unicode text in fields (only Latin/WinAnsi for now — needs an embedded
  font) and rotated PDF pages (rejected with a clear error for now)
- ⬜ Rate limiting, production hardening — not started
- ⬜ Resilience if the app reloads mid-edit (fields/PDF live in React state
  only — a hard refresh loses the in-progress document; see architecture doc)

**Deploying:** see `docs/deployment.md` (Docker + MongoDB Atlas + Pi Testnet
Portal setup, with an end-to-end test checklist).

See `docs/pi-integration-notes.md` for the Pi-specific research this was
built against, and `docs/architecture-decisions.md` for the ephemeral-storage
and upload-type decisions and their tradeoffs.

## Project structure

Single Next.js App Router application (spec explicitly allows this for the
MVP over a monorepo).

```
src/
  app/                 routes (pages + API route handlers)
  lib/
    env.ts             validated, typed environment config
    logger.ts          pino logger with redaction rules
    session.ts          app session JWT (separate from the Pi access token)
    errors/             AppError hierarchy → safe HTTP responses
    api/                route-handler helpers (session, response envelopes)
    crypto/              content hashing (no content retention)
    pi/                  Pi SDK client wrapper + server-side Platform API client
    services/            AuthService, UsageService, UploadConversionService,
                          PdfService, PiPaymentService, CompletionService,
                          AuditService
    validation/           upload validation
    db/                  Mongoose connection
  models/                User, UserUsage, Payment, AuditEvent — identity,
                         entitlement, and payment records only, never
                         document content
  types/                  shared enums, field/completion schemas, Pi SDK types
docs/                    written deliverables (integration notes, architecture decisions)
```

## Local setup

```bash
cp .env.example .env.local     # fill in real values — see below
npm install
npm run typecheck              # tsc --noEmit --strict
npm run lint
npm run dev                    # http://localhost:3000
```

You'll need:
- A local or hosted MongoDB instance (`MONGODB_URI`) — for identity, trial
  counters, payments, and audit events only
- A Testnet app registered in the Pi Developer Portal (see
  `docs/pi-integration-notes.md`) for `PI_SERVER_API_KEY`
- A 32+ byte random string for `SESSION_JWT_SECRET`
- If you want to test DOCX upload: `soffice` (LibreOffice) available on
  PATH — see the architecture doc for why this is an unverified gap

`npm install` also copies pdf.js's worker file into `public/` (see
`scripts/copy-pdf-worker.mjs`) — required for the editor's PDF rendering,
and deliberately served as a static file rather than bundled by webpack
(see the architecture doc for why).

The app only truly works when loaded inside the Pi Browser (or its sandbox),
since `window.Pi` is injected there — `npm run dev` serves the UI, but
"Sign in with Pi" needs that context to succeed.

## Verification commands

```bash
npm run typecheck   # strict TypeScript, no `any` leakage
npm run lint         # next lint, includes @typescript-eslint rules
npm run build        # full production build (also type-checks all routes)
```

All three currently pass against the implemented slice.

## Security notes for what's implemented

- The Pi Server API Key is read in exactly one module
  (`src/lib/pi/platformClient.ts`) and never sent to the client.
- Our session is a separate, self-issued JWT — never a re-export of the Pi
  access token — issued only after `/me` verification succeeds server-side.
- Uploads are checked on extension, declared MIME type, *and* file
  signature — not extension alone. Malware scanning is a documented
  pre-production-scale gap, per spec.
- The logger redacts access tokens, signature data, and raw PDF bytes by
  path — enforced centrally, not left to call-site discipline.
- A Pi payment's amount is verified against backend config before it's
  approved — a tampered client can't negotiate a cheaper price.
- A completed payment can unlock exactly one completion, ever
  (`Payment.consumed`, flipped atomically).
- A free completion or a payment is only consumed *after* the final PDF has
  actually been generated — never on upload, never on a failed validation
  or generation.
