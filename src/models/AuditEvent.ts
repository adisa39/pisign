import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const auditEventSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    // Correlates events for one completion attempt (matches
    // Payment.completionId when a payment was involved). Never a
    // reference to stored document content — nothing here should
    // ever let a document be reconstructed. See
    // /docs/architecture-decisions.md.
    completionId: { type: String, default: null, index: true },

    event: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditEventSchema.index({ completionId: 1, createdAt: 1 });

export type AuditEventDoc = InferSchemaType<typeof auditEventSchema> & { _id: Schema.Types.ObjectId };

export const AuditEvent =
  (models.AuditEvent as Model<AuditEventDoc>) ?? model<AuditEventDoc>('AuditEvent', auditEventSchema);
