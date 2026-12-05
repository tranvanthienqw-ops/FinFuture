import mongoose, { Schema, Document } from "mongoose";

export interface IUser extends Document {
  username: string;
  email: string;
  password_hash: string;
  currency_preference: string;
  ai_keys?: { gemini?: string; groq?: string };
  ai_provider?: "gemini" | "groq";
  ai_model?: string;
  ai_auto_fallback?: boolean;
  ai_auto_apply_transactions?: boolean;
  advanced_features_enabled?: boolean;
  smart_detection_enabled?: boolean;
  location_consent_at?: Date | null;
  coarse_location?: { lat: number; lon: number; seenAt: Date; visits: number }[];
  last_smart_detection_at?: Date | null;
  web_push_subscription?: Record<string, unknown> | null;
  createdAt: Date;
}

const UserSchema: Schema = new Schema({
  username: { type: String, required: true, trim: true, minlength: 2, maxlength: 40 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  password_hash: { type: String, required: true, select: true },
  currency_preference: { type: String, default: "VND" },
  ai_keys: { type: Schema.Types.Mixed, default: {} },
  ai_provider: { type: String, enum: ["gemini", "groq"], default: "gemini" },
  ai_model: { type: String, default: "auto" },
  ai_auto_fallback: { type: Boolean, default: true },
  ai_auto_apply_transactions: { type: Boolean, default: false },
  advanced_features_enabled: { type: Boolean, default: false },
  smart_detection_enabled: { type: Boolean, default: false },
  location_consent_at: { type: Date, default: null },
  coarse_location: { type: [Schema.Types.Mixed], default: [] },
  last_smart_detection_at: { type: Date, default: null },
  web_push_subscription: { type: Schema.Types.Mixed, default: null },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
