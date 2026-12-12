import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { env } from '@/lib/env';

const userUsageSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    freeCompletionsUsed: { type: Number, default: 0, min: 0 },
    freeCompletionsLimit: { type: Number, default: () => env.FREE_COMPLETIONS_LIMIT },
    totalCompletions: { type: Number, default: 0, min: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export type UserUsageDoc = InferSchemaType<typeof userUsageSchema> & { _id: Schema.Types.ObjectId };

export const UserUsage =
  (models.UserUsage as Model<UserUsageDoc>) ?? model<UserUsageDoc>('UserUsage', userUsageSchema);
