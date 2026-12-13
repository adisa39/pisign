import { connectToDatabase } from '@/lib/db/connect';
import { AuditEvent } from '@/models/AuditEvent';
import type { AuditEventName } from '@/types/enums';
import { logger } from '@/lib/logger';

export interface RecordAuditEventInput {
  userId: string;
  completionId?: string;
  event: AuditEventName;
  metadata?: Record<string, unknown>;
}

export const AuditService = {
  /**
   * Best-effort by design: a failure to write an audit row must never
   * fail the user-facing action it's describing. We log the failure
   * loudly instead so it's caught by monitoring, not swallowed.
   *
   * `metadata` must never contain document content or raw signature
   * data — only correlation ids, counts, and hashes. See
   * /docs/architecture-decisions.md.
   */
  async record(input: RecordAuditEventInput): Promise<void> {
    try {
      await connectToDatabase();
      await AuditEvent.create({
        userId: input.userId,
        completionId: input.completionId ?? null,
        event: input.event,
        metadata: input.metadata ?? {},
      });
    } catch (err) {
      logger.error({ err, event: input.event, userId: input.userId }, 'audit.write_failed');
    }
  },

  /**
   * Guards against double-consuming a trial or payment on a retried
   * request for the same completionId. This does NOT let us re-serve
   * the file itself — nothing is stored — it only stops the retry
   * from being charged/consumed twice. See known-gaps in
   * /docs/architecture-decisions.md.
   */
  async hasCompletionSucceeded(userId: string, completionId: string): Promise<boolean> {
    await connectToDatabase();
    const existing = await AuditEvent.findOne({ userId, completionId, event: 'completion.succeeded' }).lean();
    return existing !== null;
  },

  /** Whether this free-revision grant (by its one-time id) was already used. */
  async hasRevisionBeenUsed(userId: string, revisionJti: string): Promise<boolean> {
    await connectToDatabase();
    const existing = await AuditEvent.findOne({
      userId,
      event: 'completion.succeeded',
      'metadata.revisionJti': revisionJti,
    }).lean();
    return existing !== null;
  },
};
