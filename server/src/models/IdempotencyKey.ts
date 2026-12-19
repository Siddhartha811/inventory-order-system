import { Schema, model, InferSchemaType } from "mongoose";

const idempotencyKeySchema = new Schema(
  {
    key: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    endpoint: { type: String, required: true },
    requestHash: { type: String, required: true },
    status: { type: String, enum: ["in_progress", "completed"], default: "in_progress" },
    responseStatus: { type: Number },
    responseBody: { type: Schema.Types.Mixed },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

idempotencyKeySchema.index({ userId: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type IIdempotencyKey = InferSchemaType<typeof idempotencyKeySchema>;
export const IdempotencyKey = model("IdempotencyKey", idempotencyKeySchema);