import mongoose, { Schema, Document } from "mongoose";

export interface IBudget extends Document {
  user_id: mongoose.Types.ObjectId;
  category_id: mongoose.Types.ObjectId;
  wallet_id?: mongoose.Types.ObjectId | null;
  limit_amount: number;
  month: number;
  year: number;
  period?: "Weekly" | "Monthly" | "Quarterly" | "Yearly";
  start_date?: Date;
  end_date?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const BudgetSchema: Schema = new Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  category_id: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
  wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: "Wallet", default: null },
  limit_amount: { type: Number, required: true, min: 1 },
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true, min: 2000 },
  period: { type: String, enum: ["Weekly", "Monthly", "Quarterly", "Yearly"], default: "Monthly" },
  start_date: { type: Date },
  end_date: { type: Date }
}, { timestamps: true });

export default mongoose.models.Budget || mongoose.model<IBudget>("Budget", BudgetSchema);
