import mongoose, { ClientSession } from "mongoose";
import Wallet, { IWallet } from "@/models/Wallet";
import Transaction from "@/models/Transaction";

/**
 * Older wallets stored only the opening balance in "balance".
 * Initialize those records once by applying their existing transactions.
 * New wallets always have opening_balance set, so this is a one-time migration.
 */
export async function initializeWalletBalance(
  wallet: IWallet,
  session?: ClientSession
): Promise<IWallet> {
  if (wallet.opening_balance !== undefined && wallet.opening_balance !== null) {
    return wallet;
  }

  let aggregate = Transaction.aggregate([
    {
      $match: {
        user_id: wallet.user_id,
        wallet_id: wallet._id
      }
    },
    {
      $group: {
        _id: null,
        net: {
          $sum: {
            $cond: [
              { $eq: ["$type", "Income"] },
              "$amount",
              { $multiply: ["$amount", -1] }
            ]
          }
        }
      }
    }
  ]);

  if (session) aggregate = aggregate.session(session);
  const [summary] = await aggregate;

  const openingBalance = Number(wallet.balance || 0);
  const currentBalance = openingBalance + Number(summary?.net || 0);

  const filter = {
    _id: wallet._id,
    user_id: wallet.user_id,
    $or: [
      { opening_balance: { $exists: false } },
      { opening_balance: null }
    ]
  };

  await Wallet.updateOne(
    filter,
    {
      $set: {
        opening_balance: openingBalance,
        balance: currentBalance
      }
    },
    session ? { session } : {}
  );

  let refreshedQuery = Wallet.findOne({ _id: wallet._id, user_id: wallet.user_id });
  if (session) refreshedQuery = refreshedQuery.session(session);
  const refreshed = await refreshedQuery;

  if (!refreshed) {
    throw new Error("Không tìm thấy ví sau khi cập nhật số dư");
  }

  return refreshed;
}
