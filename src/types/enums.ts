export const FIELD_TYPES = ['text', 'date', 'checkbox', 'signature'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const UPLOAD_SOURCE_TYPES = ['pdf', 'image', 'docx'] as const;
export type UploadSourceType = (typeof UPLOAD_SOURCE_TYPES)[number];

// Payment state machine: created -> approved -> completed, with
// cancelled/failed branches at any point before completed. Completed,
// cancelled and failed are terminal — see PiPaymentService for the
// enforced transition table.
export const PAYMENT_STATUSES = ['created', 'approved', 'completed', 'cancelled', 'failed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// Known audit event names. Kept as a union of string literals (not a
// closed enum) so AuditService can still accept a new event name
// without a model migration — see AuditService for the widening rule.
// Nothing here should ever include document content. Inkwell is
// fully ephemeral (see /docs/architecture-decisions.md) — the audit
// trail records that an action happened and, for completions, a
// content hash for tamper-evidence, never the content itself.
export const AUDIT_EVENTS = [
  'user.authenticated',
  'upload.converted',
  'upload.rejected',
  'completion.attempted',
  'completion.succeeded',
  'completion.failed',
  'trial.consumed',
  'payment.created',
  'payment.approved',
  'payment.completed',
  'payment.cancelled',
  'payment.failed',
  'payment.replay_rejected',
] as const;
export type AuditEventName = (typeof AUDIT_EVENTS)[number] | (string & {});
