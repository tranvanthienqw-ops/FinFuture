import mongoose, { Schema, Document } from 'mongoose';

export interface ICategory extends Document {
  user_id: mongoose.Types.ObjectId;
  name: string;
  type: 'Income' | 'Expense';
  icon: string;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema: Schema = new Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
  type: { type: String, enum: ['Income', 'Expense'], required: true },
  icon: { type: String, default: 'wallet' }
}, { timestamps: true });

export default mongoose.models.Category || mongoose.model<ICategory>('Category', CategorySchema);