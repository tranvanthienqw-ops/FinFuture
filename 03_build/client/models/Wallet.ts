import mongoose, { Schema, Document } from 'mongoose';

export interface IWallet extends Document {
  user_id: mongoose.Types.ObjectId;
  name: string;
  type: string; // Cash, Bank, E-wallet
  balance: number; // Current balance after all recorded transactions
  opening_balance?: number; // Balance before the first recorded transaction
  createdAt: Date;
}

const WalletSchema: Schema = new Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true },
  type: { type: String, enum: ['Cash', 'Bank', 'E-wallet'], default: 'Cash' },
  balance: { type: Number, default: 0 },
  opening_balance: { type: Number },
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.models.Wallet || mongoose.model<IWallet>('Wallet', WalletSchema);
