import { PdfService } from './PdfService';
import { UsageService } from './UsageService';
import { PiPaymentService } from './PiPaymentService';
import { AuditService } from './AuditService';
import { sha256Hex } from '@/lib/crypto/hash';
import { ConflictError, PaymentRequiredError } from '@/lib/errors/AppError';
import type { FieldInput } from '@/types/fields';

export interface RunCompletionInput {
  userId: string;
  completionId: string;
  pdfBytes: Buffer;
  fields: FieldInput[];
  paymentId?: string;
}

export interface RunCompletionResult {
  finalBytes: Buffer;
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

    // Any ValidationError thrown inside here (missing required
    // fields, malformed PDF, bad signature image) propagates before
    // anything below runs.
    const finalBytes = await PdfService.fillAndRender(input.pdfBytes, input.fields);

    let paidWith: string | null = null;
    if (input.paymentId) {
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
        sourceSha256: sha256Hex(input.pdfBytes),
        finalSha256: sha256Hex(finalBytes),
        fieldCount: input.fields.length,
        paidWith,
      },
    });

    return { finalBytes };
  },
};
