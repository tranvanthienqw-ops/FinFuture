import mongoose, { Schema, Document } from "mongoose";

export interface IMcpAllowedUser extends Document {
  owner_user_id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  access_key_hash?: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const McpAllowedUserSchema = new Schema<IMcpAllowedUser>({
  owner_user_id: { type: Schema.Types.ObjectId, required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  access_key_hash: { type: String, default: null, select: false },
  enabled: { type: Boolean, default: true }
}, { timestamps: true });

McpAllowedUserSchema.index({ owner_user_id: 1, email: 1 }, { unique: true });

export default mongoose.models.McpAllowedUser ||
  mongoose.model<IMcpAllowedUser>("McpAllowedUser", McpAllowedUserSchema);
