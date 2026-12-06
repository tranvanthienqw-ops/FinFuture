import mongoose, { Schema, Document } from 'mongoose';

export interface ITransaction extends Document {
  user_id: mongoose.Types.ObjectId;
  wallet_id: mongoose.Types.ObjectId;
  transfer_to_wallet_id?: mongoose.Types.ObjectId | null;
  category: string;
  amount: number;
  type: string;
  description: string;
  date: Date;
  batch_id?: string;
  batch_index?: number;
}

const TransactionSchema: Schema = new Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet', required: true },
  transfer_to_wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet', default: null },
  category: { type: String, required: true },
  amount: { type: Number, required: true },
  type: { type: String, enum: ['Income', 'Expense', 'Transfer'], required: true },
  description: { type: String },
  date: { type: Date, default: Date.now },
  batch_id: { type: String },
  batch_index: { type: Number }
});

TransactionSchema.index({ user_id: 1, date: -1, _id: -1 });
TransactionSchema.index({ user_id: 1, type: 1, date: -1 });
TransactionSchema.index({ user_id: 1, wallet_id: 1, date: -1 });
TransactionSchema.index(
  { user_id: 1, batch_id: 1, batch_index: 1 },
  { unique: true, partialFilterExpression: { batch_id: { $type: "string" } } }
);

export default mongoose.models.Transaction || mongoose.model<ITransaction>('Transaction', TransactionSchema);
