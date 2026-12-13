# Architecture Decisions

## Inkwell is fully ephemeral — no document content is ever persisted

**Decision:** Neither the uploaded source file nor the final signed PDF is
ever written to disk, object storage, or a database. The user downloads the
completed document once, immediately after it's generated, and it's gone
from the server the moment the HTTP response finishes.

**Why:** stated product decision, for privacy — the smallest possible
footprint of a Pioneer's document content on our infrastructure is "none at
all," not "encrypted and retained under a policy."

**What this rules out, that the original spec assumed:**
- No `Document`, `DocumentField`, or `Signature` MongoDB collections
- No "My documents" history screen, no drafts, no re-download later
- No `StorageService` — there's nothing to abstract a provider for
- No server-side field editor persistence between requests — the field
  editor (not yet built) must hold its working state client-side (React
  state, backed by IndexedDB for resilience across a page reload or the Pi
  payment sheet interrupting the flow)

**What's still persisted, and why it has to be:** `User` (identity),
`UserUsage` (the 2-free-completions counter must be enforced server-side —
spec principle #6), `Payment` (Pi payment idempotency/replay protection is
impossible without a durable record), and `AuditEvent` (the trail itself —
see below). None of these ever contain document content.

## Document-integrity trail without document retention

The spec asks for "an audit trail and document-integrity architecture that
can later support stronger e-signature compliance," which normally implies
being able to reproduce or verify the signed artifact later. Full
ephemerality is in tension with that. The compromise implemented:

- Every completion records a SHA-256 hash of both the source and final PDF
  bytes (`src/lib/crypto/hash.ts`), plus field/page counts and which
  payment (if any) unlocked it, in `AuditEvent`.
- This proves a specific document existed and was signed at a specific time,
  and lets two copies be compared for a match later — but **cannot
  reproduce the document itself**. If a real dispute needs the actual
  signed file, this design cannot produce it. That's the accepted tradeoff
  of the no-storage decision, not an oversight.

## Upload types: PDF, images, and DOCX — normalized to PDF before anything else

**Decision:** `/api/uploads/convert` accepts PDF, PNG/JPEG, and DOCX,
validates each by extension + declared MIME type + file signature (magic
bytes), and returns a normalized single PDF. Nothing about the source type
survives past this step — the editor, signature pad, and completion flow
all work against a PDF, uniformly.

- **Images** → embedded as a single Letter-size PDF page via `pdf-lib`
  (`UploadConversionService.toPdf`). Fully implemented, no external
  dependency.
- **DOCX** → shelled out to a LibreOffice headless conversion
  (`soffice --headless --convert-to pdf`). **This requires `soffice` on
  PATH in the deployment image** (e.g. `apt-get install
  libreoffice-writer`) — it has not been verified against a real
  LibreOffice install in this environment (no such binary was installed or
  exercised here). Until verified in a real deployment, treat DOCX upload
  as implemented-but-unverified; it fails loudly (a clear
  `UpstreamServiceError`) rather than silently if `soffice` is missing.
- DOCX's magic-byte check only confirms "this is a zip container" (all
  OOXML formats share that signature) — combined with the required
  extension and declared MIME type, this still blocks a wholesale format
  spoof, but is weaker than the PDF/image checks. Documented, not solved,
  per spec's own deferral of malware scanning to a pre-production step.

## Payment is decoupled from any stored document

**Decision:** `Payment.documentId` doesn't exist — there's no Document to
reference. Instead, `Payment.completionId` is a client-generated UUID that
correlates one attempt end-to-end: price quote → Pi payment → completion
request. `CompletionService.run` generates the final PDF **before** touching
trial/payment state, specifically so a failed generation never costs the
user anything (spec requirement). Replay protection is the `Payment.consumed`
flag, flipped atomically in `PiPaymentService.consumeCompletedPayment` —
the same Pi payment can unlock exactly one completion, ever.

**Known gap, accepted as part of the ephemeral tradeoff:** because nothing
is stored, if the final HTTP response from `/api/completions` is lost after
the server has already marked the trial/payment consumed (a dropped
connection, a client crash), the document cannot be regenerated or re-sent
— the user has spent a completion (or a payment) and has no file. A
persistent-storage design wouldn't have this failure mode. This is the cost
of the privacy decision, not an implementation bug, and should be called out
to Pioneers in the UI (e.g. "don't close this screen until the download
starts") once that screen is built.

## pdf.js worker is served statically, not bundled

**Problem hit while building this:** the natural pattern for pdf.js in a
webpack app is `new URL('pdfjs-dist/build/pdf.worker.min.mjs',
import.meta.url)`. Under Next's production build, this makes webpack try to
run its JS minifier (Terser) over that file — but pdf.js's worker build is
an ES module (top-level `import`/`export`), which Terser can't parse, and
the build fails with an opaque `Syntax Error` deep in a webpack loader.

**Fix:** `scripts/copy-pdf-worker.mjs` runs on `npm install` (via
`postinstall`) and copies the worker file into `public/pdf.worker.min.mjs`.
`src/lib/editor/pdfjs.ts` points `GlobalWorkerOptions.workerSrc` at that
static path instead of a webpack-resolved URL, so webpack never touches the
file at all. If you ever bump `pdfjs-dist`'s version, re-run `npm install`
(or the script directly) to refresh the copied worker.

## Field placement without AcroForm detection

The spec's fuller vision distinguishes AcroForm fields (auto-detected) from
manual overlay fields. Given there's no persisted Document to run detection
against ahead of time, and OCR/AI detection is explicitly optional for MVP,
**this build implements the manual-overlay path only**: fields are drawn
directly onto the PDF content stream at client-supplied normalized
coordinates (`PdfService.fillAndRender`). Drawing directly is already
non-interactive/non-editable, which satisfies "flatten fields where
appropriate" for this path without a separate flatten step. AcroForm
detection remains a valid future addition and wasn't ruled out by this
decision — it would just also need to work without persisting the document,
e.g. as another stage of the same in-memory pipeline.
