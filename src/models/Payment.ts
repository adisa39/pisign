import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { PAYMENT_STATUSES } from '@/types/enums';

const paymentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    // Client-generated UUID correlating this payment to one
    // completion attempt. Nothing about the document itself is
    // stored — Inkwell never persists document content (see
    // /docs/architecture-decisions.md) — this is purely a
    // correlation key so a resumed /api/completions call after the
    // Pi payment sheet closes can find its payment.
    completionId: { type: String, required: true, index: true },

    // The Pi Platform payment identifier. Unique so the same Pi
    // payment can never be attached to a second completion — this is
    // the primary replay-protection key (see PiPaymentService).
    piPaymentId: { type: String, required: true, unique: true },
    txid: { type: String, default: null },

    amount: { type: Number, required: true },
    currency: { type: String, required: true, default: 'PI' },

    status: { type: String, enum: PAYMENT_STATUSES, default: 'created', index: true },

    // Set true the moment a completed payment has actually been used
    // to generate and stream back a document. A completed-but-unused
    // payment can be retried against /api/completions; a consumed
    // one can never be redeemed again — this is what actually
    // prevents replay, independent of the Pi-side payment status.
    consumed: { type: Boolean, default: false, index: true },

    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

export type PaymentDoc = InferSchemaType<typeof paymentSchema> & { _id: Schema.Types.ObjectId };

export const Payment = (models.Payment as Model<PaymentDoc>) ?? model<PaymentDoc>('Payment', paymentSchema);
