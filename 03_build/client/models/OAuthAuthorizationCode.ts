import mongoose, { Schema, Document } from "mongoose";

export interface IOAuthAuthorizationCode extends Document {
  code_hash: string;
  client_id: string;
  user_id: mongoose.Types.ObjectId;
  allowed_user_id: mongoose.Types.ObjectId;
  redirect_uri: string;
  code_challenge: string;
  scope: string;
  resource: string;
  expires_at: Date;
  consumed_at?: Date | null;
}

const OAuthAuthorizationCodeSchema = new Schema<IOAuthAuthorizationCode>({
  code_hash: { type: String, required: true, unique: true },
  client_id: { type: String, required: true, index: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  allowed_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "McpAllowedUser", required: true, index: true },
  redirect_uri: { type: String, required: true },
  code_challenge: { type: String, required: true },
  scope: { type: String, required: true },
  resource: { type: String, required: true },
  expires_at: { type: Date, required: true },
  consumed_at: { type: Date, default: null }
}, { timestamps: true });

OAuthAuthorizationCodeSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.OAuthAuthorizationCode || mongoose.model<IOAuthAuthorizationCode>("OAuthAuthorizationCode", OAuthAuthorizationCodeSchema);
