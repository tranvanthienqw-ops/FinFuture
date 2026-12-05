import mongoose, { Schema, Document } from "mongoose";

export interface ISavingPlan extends Document {
  user_id: mongoose.Types.ObjectId;
  wallet_id: mongoose.Types.ObjectId;
  name: string;
  principal: number;
  maturity_amount: number;
  maturity_date: Date;
  createdAt: Date;
}

const SavingPlanSchema = new Schema<ISavingPlan>({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: "Wallet", required: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  principal: { type: Number, required: true, min: 1 },
  maturity_amount: { type: Number, required: true, min: 1 },
  maturity_date: { type: Date, required: true }
}, { timestamps: true });

SavingPlanSchema.index({ user_id: 1, maturity_date: 1 });

export default mongoose.models.SavingPlan || mongoose.model<ISavingPlan>("SavingPlan", SavingPlanSchema);
