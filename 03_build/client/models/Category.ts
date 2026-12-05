import mongoose, { Schema, Document } from "mongoose";

export interface ICategory extends Document {
  user_id: mongoose.Types.ObjectId;
  name: string;
  type: "Income" | "Expense";
  icon: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema: Schema = new Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ["Income", "Expense"], required: true },
  icon: { type: String, default: "📦" },
  color: { type: String, default: "#6366f1" }
}, { timestamps: true });

CategorySchema.index({ user_id: 1, type: 1 });

export default mongoose.models.Category || mongoose.model<ICategory>("Category", CategorySchema);
