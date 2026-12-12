import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const userSchema = new Schema(
  {
    piUid: { type: String, required: true, unique: true },
    username: { type: String, required: true },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Schema.Types.ObjectId };

// `models.User` guards against Next.js recompiling this module and
// registering the schema twice in dev, which mongoose throws on.
export const User = (models.User as Model<UserDoc>) ?? model<UserDoc>('User', userSchema);
