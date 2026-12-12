import { connectToDatabase } from '@/lib/db/connect';
import { UserUsage } from '@/models/UserUsage';
import { env } from '@/lib/env';
import { PiPaymentService } from './PiPaymentService';

export interface Entitlement {
  requiresPayment: boolean;
  freeCompletionsRemaining: number;
  /** A completed Pi payment that hasn't unlocked a document yet — use it instead of paying again. */
  unusedPaymentId: string | null;
  priceAmount: number;
  priceCurrency: string;
}

export const UsageService = {
  /**
   * Read-only check the client calls before starting the editing
   * completion, to decide whether to route through PiPaymentService
   * first. This is advisory for the UI — consumeFreeCompletion below
   * is the actual enforcement point and re-checks atomically.
   */
  async getEntitlement(userId: string): Promise<Entitlement> {
    await connectToDatabase();
    const usage = await UserUsage.findOneAndUpdate(
      { userId },
      { $setOnInsert: { freeCompletionsUsed: 0, totalCompletions: 0 } },
      { upsert: true, new: true },
    );
    const remaining = Math.max(0, env.FREE_COMPLETIONS_LIMIT - usage.freeCompletionsUsed);
    const unusedPaymentId = remaining > 0 ? null : await PiPaymentService.findUnusedPaymentId(userId);
    return {
      requiresPayment: remaining <= 0 && unusedPaymentId === null,
      freeCompletionsRemaining: remaining,
      unusedPaymentId,
      priceAmount: env.COMPLETION_PRICE_PI,
      priceCurrency: env.COMPLETION_PRICE_CURRENCY,
    };
  },

  /**
   * Atomically consumes one free completion. Only call this AFTER
   * final PDF generation has actually succeeded (per spec: uploading,
   * opening the editor, or a failed generation must never consume a
   * trial). The `$expr` guard makes this a single conditional update,
   * so two concurrent requests near the boundary can't both succeed —
   * exactly one wins the last free slot.
   */
  async consumeFreeCompletion(userId: string): Promise<boolean> {
    await connectToDatabase();
    const result = await UserUsage.findOneAndUpdate(
      {
        userId,
        // Compared against the configured limit, not the per-user
        // stored copy, so changing FREE_COMPLETIONS_LIMIT applies to
        // existing Pioneers too.
        freeCompletionsUsed: { $lt: env.FREE_COMPLETIONS_LIMIT },
      },
      { $inc: { freeCompletionsUsed: 1, totalCompletions: 1 } },
      { new: true },
    );
    return result !== null;
  },

  /** Records a paid completion against the usage counter (does not touch the free counter). */
  async recordPaidCompletion(userId: string): Promise<void> {
    await connectToDatabase();
    await UserUsage.findOneAndUpdate({ userId }, { $inc: { totalCompletions: 1 } }, { upsert: true });
  },
};
