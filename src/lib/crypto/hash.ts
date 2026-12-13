import { createHash } from 'crypto';

/**
 * Inkwell never persists document content (see
 * /docs/architecture-decisions.md), so the audit trail can't rely on
 * "look up the stored file" for integrity checks. A SHA-256 hash of
 * the source and final bytes, recorded per completion, still gives
 * tamper-evidence and a way to later prove two files matched — at
 * the cost of not being able to reproduce the content itself if a
 * dispute needs the actual document. That tradeoff is the point.
 */
export function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}
