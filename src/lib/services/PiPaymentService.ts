import { connectToDatabase } from '@/lib/db/connect';
import { Payment, type PaymentDoc } from '@/models/Payment';
import { approvePiPayment, completePiPayment, cancelPiPayment, getPiPayment } from '@/lib/pi/platformClient';
import type { PiPaymentDTO } from '@/lib/pi/types';
import type { SessionPayload } from '@/lib/session';
import { env } from '@/lib/env';
import { ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors/AppError';
import { AuditService } from './AuditService';

const AMOUNT_EPSILON = 1e-6;

export interface PriceQuote {
  amount: number;
  currency: string;
}

export type IncompletePaymentResolution = 'completed' | 'cancelled' | 'already_completed';

/**
 * Every decision here is made from the payment as the Pi Platform API
 * reports it (fetched with our Server API Key) — never from what the
 * client claims about the payment. The client only supplies the id.
 */
function assertOwnedByUser(dto: PiPaymentDTO, session: SessionPayload): void {
  if (dto.user_uid !== session.piUid) {
    throw new ForbiddenError('This payment belongs to a different Pi account');
  }
  if (dto.direction !== 'user_to_app') {
    throw new ConflictError('Unexpected payment direction');
  }
}

function metadataCompletionId(dto: PiPaymentDTO): string | null {
  const value = dto.metadata?.completionId;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export const PiPaymentService = {
  /** The price is always computed here, from backend config — never trusted from the client. */
  getAuthorizedPrice(): PriceQuote {
    return { amount: env.COMPLETION_PRICE_PI, currency: env.COMPLETION_PRICE_CURRENCY };
  },

  /**
   * Called once the client's `onReadyForServerApproval` fires.
   *
   * The payment is fetched and verified (owner, direction, amount)
   * BEFORE we approve it on the Pi side. Approving first and checking
   * afterwards would let a tampered client get an under-priced payment
   * into the approved state before we noticed.
   *
   * Idempotent: a retried call for an already-approved payment is a
   * no-op, and it never moves a completed payment back to "approved".
   */
  async approve(session: SessionPayload, completionId: string, piPaymentId: string): Promise<void> {
    const { userId } = session;
    const dto = await getPiPayment(piPaymentId);
    assertOwnedByUser(dto, session);

    const expected = this.getAuthorizedPrice();
    if (Math.abs(dto.amount - expected.amount) > AMOUNT_EPSILON) {
      await cancelPiPayment(piPaymentId).catch(() => undefined);
      await AuditService.record({
        userId,
        completionId,
        event: 'payment.failed',
        metadata: { reason: 'amount_mismatch', piPaymentId, expected: expected.amount, actual: dto.amount },
      });
      throw new ConflictError('Payment amount does not match the current price');
    }

    await connectToDatabase();
    const existing = await Payment.findOne({ piPaymentId });
    if (existing) {
      if (String(existing.userId) !== userId) throw new ForbiddenError();
      if (existing.status === 'cancelled' || existing.status === 'failed') {
        throw new ConflictError('This payment was already cancelled');
      }
    }

    if (!dto.status.developer_approved) {
      await approvePiPayment(piPaymentId);
    }

    await Payment.updateOne(
      { piPaymentId },
      {
        $setOnInsert: {
          userId,
          completionId,
          amount: dto.amount,
          currency: expected.currency,
          status: 'approved',
        },
      },
      { upsert: true },
    );

    await AuditService.record({ userId, completionId, event: 'payment.approved', metadata: { piPaymentId } });
  },

  /** Called once the client's `onReadyForServerCompletion` fires, with the on-chain txid. */
  async complete(session: SessionPayload, piPaymentId: string, txid: string): Promise<void> {
    const { userId } = session;
    await connectToDatabase();
    const existing = await Payment.findOne({ piPaymentId });
    if (!existing) throw new NotFoundError('Payment not found — call approve first');
    if (String(existing.userId) !== userId) throw new ForbiddenError();
    if (existing.status === 'completed') return; // retried call — already done
    if (existing.status !== 'approved') {
      throw new ConflictError(`Payment cannot be completed from status "${existing.status}"`);
    }

    await completePiPayment(piPaymentId, txid);

    await Payment.updateOne({ piPaymentId, status: 'approved' }, { $set: { status: 'completed', txid } });
    await AuditService.record({
      userId,
      completionId: existing.completionId,
      event: 'payment.completed',
      metadata: { piPaymentId },
    });
  },

  async cancel(session: SessionPayload, piPaymentId: string): Promise<void> {
    const { userId } = session;
    await connectToDatabase();
    const existing = await Payment.findOne({ piPaymentId });
    if (existing) {
      if (String(existing.userId) !== userId) throw new ForbiddenError();
      if (existing.status === 'completed') {
        throw new ConflictError('A completed payment cannot be cancelled');
      }
    } else {
      // Not in our DB yet (cancelled before approval): confirm with Pi
      // that it belongs to this Pioneer before cancelling it with our key.
      const dto = await getPiPayment(piPaymentId);
      assertOwnedByUser(dto, session);
    }

    await cancelPiPayment(piPaymentId).catch(() => undefined);
    if (existing) {
      await Payment.updateOne({ piPaymentId }, { $set: { status: 'cancelled' } });
      await AuditService.record({
        userId,
        completionId: existing.completionId,
        event: 'payment.cancelled',
        metadata: { piPaymentId },
      });
    }
  },

  /**
   * Handles a payment reported by `onIncompletePaymentFound` during
   * Pi.authenticate. Until it's resolved, the Pi SDK refuses to start
   * any new payment for this Pioneer, so this is not optional.
   *
   * - The Pioneer already signed the blockchain transaction → we
   *   complete it and record it as a completed, unconsumed payment, so
   *   it unlocks their next document instead of being lost.
   * - No transaction yet → cancel it so they can start a fresh one.
   */
  async resolveIncomplete(session: SessionPayload, piPaymentId: string): Promise<IncompletePaymentResolution> {
    const { userId } = session;
    const dto = await getPiPayment(piPaymentId);
    assertOwnedByUser(dto, session);

    await connectToDatabase();
    const existing = await Payment.findOne({ piPaymentId });
    if (existing && String(existing.userId) !== userId) throw new ForbiddenError();
    const completionId = existing?.completionId ?? metadataCompletionId(dto) ?? `recovered:${piPaymentId}`;

    const txid = dto.transaction?.txid;
    if (!txid) {
      await cancelPiPayment(piPaymentId).catch(() => undefined);
      if (existing) await Payment.updateOne({ piPaymentId }, { $set: { status: 'cancelled' } });
      await AuditService.record({
        userId,
        completionId,
        event: 'payment.cancelled',
        metadata: { piPaymentId, reason: 'incomplete_without_transaction' },
      });
      return 'cancelled';
    }

    const alreadyCompleted = dto.status.developer_completed;
    if (!alreadyCompleted) {
      await completePiPayment(piPaymentId, txid);
    }

    await Payment.updateOne(
      { piPaymentId },
      {
        $set: { status: 'completed', txid },
        $setOnInsert: { userId, completionId, amount: dto.amount, currency: env.COMPLETION_PRICE_CURRENCY },
      },
      { upsert: true },
    );
    await AuditService.record({
      userId,
      completionId,
      event: 'payment.completed',
      metadata: { piPaymentId, recoveredIncomplete: true },
    });
    return alreadyCompleted ? 'already_completed' : 'completed';
  },

  /**
   * A completed payment that hasn't unlocked a document yet (e.g. the
   * app reloaded, or generation failed after paying). The Pioneer
   * already paid for one completion — the next one should use it
   * rather than charging them again.
   */
  async findUnusedPaymentId(userId: string): Promise<string | null> {
    await connectToDatabase();
    const unused = await Payment.findOne({ userId, status: 'completed', consumed: false })
      .sort({ createdAt: 1 })
      .lean();
    return unused?.piPaymentId ?? null;
  },

  /**
   * The actual replay-protection choke point. Atomically flips
   * `consumed` from false to true only if the payment is completed
   * and belongs to this user — two concurrent /api/completions calls
   * (or a replayed request) for the same payment can't both succeed,
   * so a single Pi payment can never unlock a second document.
   *
   * Deliberately NOT bound to the completionId the payment was made
   * for: a paid-but-unused payment must still unlock the Pioneer's
   * document after a reload (which generates a new completionId).
   * `consumed` is what guarantees one payment = one document.
   */
  async consumeCompletedPayment(userId: string, piPaymentId: string, completionId: string): Promise<PaymentDoc> {
    await connectToDatabase();
    const result = await Payment.findOneAndUpdate(
      { piPaymentId, userId, status: 'completed', consumed: false },
      { $set: { consumed: true, 'metadata.consumedByCompletionId': completionId } },
      { new: true },
    );
    if (!result) {
      await AuditService.record({
        userId,
        completionId,
        event: 'payment.replay_rejected',
        metadata: { reason: 'not_completed_or_already_consumed', piPaymentId },
      });
      throw new ConflictError('This payment cannot be used to unlock a document (not completed, or already used)');
    }
    return result;
  },
};
