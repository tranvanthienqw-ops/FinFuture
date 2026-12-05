import mongoose, { Schema, Document } from "mongoose";

export interface IOAuthClient extends Document {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: "none";
  createdAt: Date;
}

const OAuthClientSchema = new Schema<IOAuthClient>({
  client_id: { type: String, required: true, unique: true, index: true },
  client_name: { type: String, required: true, maxlength: 100 },
  redirect_uris: { type: [String], required: true },
  grant_types: { type: [String], required: true },
  response_types: { type: [String], required: true },
  token_endpoint_auth_method: { type: String, enum: ["none"], default: "none" }
}, { timestamps: true });

export default mongoose.models.OAuthClient || mongoose.model<IOAuthClient>("OAuthClient", OAuthClientSchema);
