import { PdfService } from './PdfService';
import { UsageService } from './UsageService';
import { PiPaymentService } from './PiPaymentService';
import { AuditService } from './AuditService';
import { sha256Hex } from '@/lib/crypto/hash';
import { ConflictError, PaymentRequiredError } from '@/lib/errors/AppError';
import type { FieldInput } from '@/types/fields';
import { MAX_REVISIONS, issueRevisionToken, verifyRevisionToken, type RevisionGrant } from '@/lib/revision';

export interface RunCompletionInput {
  userId: string;
  completionId: string;
  pdfBytes: Buffer;
  fields: FieldInput[];
  paymentId?: string;
  /** A free-revision grant from a previous completion of the same document. */
  revisionToken?: string;
}

export interface RevisionInfo {
  token: string;
  remaining: number;
  expiresAt: number; // unix seconds
}

export interface RunCompletionResult {
  finalBytes: Buffer;
  /** Lets the Pioneer revise and re-finish this document for free; null when none are left. */
  revision: RevisionInfo | null;
}

export const CompletionService = {
  /**
   * Order matters here and is load-bearing, not stylistic: we
   * generate the final PDF FIRST, entirely in memory, and only
   * consume a free completion or a payment AFTER that succeeds.
   * Per spec, uploading, opening the editor, failed validation, or
   * failed generation must never cost the user a trial or a payment
   * — the only way to guarantee that is to not touch usage/payment
   * state until generation has already produced bytes.
   */
  async run(input: RunCompletionInput): Promise<RunCompletionResult> {
    const alreadySucceeded = await AuditService.hasCompletionSucceeded(input.userId, input.completionId);
    if (alreadySucceeded) {
      throw new ConflictError(
        'This completion already succeeded once and cannot be repeated — nothing is stored server-side, so the document cannot be re-sent either.',
      );
    }

    const sourceSha256 = sha256Hex(input.pdfBytes);

    // A revision must be checked before anything else is decided, but
    // (like everything else) consumes nothing until generation succeeds.
    let grant: RevisionGrant | null = null;
    if (input.revisionToken) {
      grant = await verifyRevisionToken(input.revisionToken);
      const usable =
        grant !== null &&
        grant.userId === input.userId &&
        grant.sourceSha256 === sourceSha256 &&
        grant.remaining > 0 &&
        !(await AuditService.hasRevisionBeenUsed(input.userId, grant.jti));
      if (!usable) {
        throw new ConflictError(
          'The free revision for this document has expired or was already used. Tap Finish again to continue as a new document.',
        );
      }
    }

    // Any ValidationError thrown inside here (missing required
    // fields, malformed PDF, bad signature image) propagates before
    // anything below runs.
    const finalBytes = await PdfService.fillAndRender(input.pdfBytes, input.fields);

    let paidWith: string | null = null;
    if (grant) {
      // Free revision of a document that was already completed — nothing to consume.
    } else if (input.paymentId) {
      await PiPaymentService.consumeCompletedPayment(input.userId, input.paymentId, input.completionId);
      await UsageService.recordPaidCompletion(input.userId);
      paidWith = input.paymentId;
    } else {
      const consumed = await UsageService.consumeFreeCompletion(input.userId);
      if (!consumed) {
        // Out of free completions — but if the Pioneer already paid for
        // one that never produced a document (reload, failed generation,
        // recovered incomplete payment), use that instead of charging again.
        const unusedPaymentId = await PiPaymentService.findUnusedPaymentId(input.userId);
        if (!unusedPaymentId) {
          throw new PaymentRequiredError('No free completions remaining — payment is required');
        }
        await PiPaymentService.consumeCompletedPayment(input.userId, unusedPaymentId, input.completionId);
        await UsageService.recordPaidCompletion(input.userId);
        paidWith = unusedPaymentId;
      }
    }

    await AuditService.record({
      userId: input.userId,
      completionId: input.completionId,
      event: 'completion.succeeded',
      metadata: {
        sourceSha256,
        finalSha256: sha256Hex(finalBytes),
        fieldCount: input.fields.length,
        paidWith,
        ...(grant ? { revisionJti: grant.jti } : {}),
      },
    });

    const remaining = grant ? grant.remaining - 1 : MAX_REVISIONS;
    let revision: RevisionInfo | null = null;
    if (remaining > 0) {
      // Revisions share the first completion's window; they don't extend it.
      const issued = await issueRevisionToken({ userId: input.userId, sourceSha256, remaining }, grant?.expiresAt);
      revision = { token: issued.token, remaining, expiresAt: issued.expiresAt };
    }

    return { finalBytes, revision };
  },
};
