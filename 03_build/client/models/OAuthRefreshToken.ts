import mongoose, { Schema, Document } from "mongoose";

export interface IOAuthRefreshToken extends Document {
  token_hash: string;
  client_id: string;
  user_id: mongoose.Types.ObjectId;
  allowed_user_id: mongoose.Types.ObjectId;
  scope: string;
  resource: string;
  expires_at: Date;
  used_at?: Date | null;
  revoked_at?: Date | null;
}

const OAuthRefreshTokenSchema = new Schema<IOAuthRefreshToken>({
  token_hash: { type: String, required: true, unique: true },
  client_id: { type: String, required: true, index: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  allowed_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "McpAllowedUser", required: true, index: true },
  scope: { type: String, required: true },
  resource: { type: String, required: true },
  expires_at: { type: Date, required: true },
  used_at: { type: Date, default: null },
  revoked_at: { type: Date, default: null }
}, { timestamps: true });

OAuthRefreshTokenSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });
OAuthRefreshTokenSchema.index({ user_id: 1, client_id: 1, revoked_at: 1 });

export default mongoose.models.OAuthRefreshToken || mongoose.model<IOAuthRefreshToken>("OAuthRefreshToken", OAuthRefreshTokenSchema);
