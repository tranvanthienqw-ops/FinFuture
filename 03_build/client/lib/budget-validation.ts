import dbConnect from "@/lib/mongodb";
import Category from "@/models/Category";
import Wallet from "@/models/Wallet";
import mongoose from "mongoose";

export async function validateBudgetReferences(
  userId: string,
  categoryId: string,
  walletId: string
): Promise<string | null> {
  await dbConnect();
  const ownerId = new mongoose.Types.ObjectId(userId);
  const category = await Category.findOne({
    _id: new mongoose.Types.ObjectId(categoryId),
    user_id: ownerId,
    type: "Expense"
  });
  if (!category) return "Danh mục chi tiêu không thuộc tài khoản này";

  if (walletId) {
    const wallet = await Wallet.findOne({
      _id: new mongoose.Types.ObjectId(walletId),
      user_id: ownerId
    });
    if (!wallet) return "Ví không thuộc tài khoản này";
  }
  return null;
}
