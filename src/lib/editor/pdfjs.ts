'use client';

import type * as PdfJsLib from 'pdfjs-dist';

let modulePromise: Promise<typeof PdfJsLib> | null = null;

/**
 * pdf.js is only ever used client-side (rendering pages into the
 * editor canvas) — the server never parses/rasterizes PDFs for
 * display, only pdf-lib for filling/embedding. Loaded lazily so it's
 * not in the initial bundle for people who never open the editor.
 *
 * The worker is served as a static file from /public (copied there
 * by `scripts/copy-pdf-worker.mjs` on `npm install`) rather than
 * resolved via `new URL(..., import.meta.url)`. That pattern makes
 * Next's webpack build try to run its JS minifier (Terser) over the
 * worker's ESM output, which fails — Terser doesn't handle top-level
 * `import`/`export`. Serving it untouched from /public sidesteps
 * webpack entirely.
 */
export function loadPdfJs(): Promise<typeof PdfJsLib> {
  if (!modulePromise) {
    modulePromise = import('pdfjs-dist').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      return lib;
    });
  }
  return modulePromise;
}
