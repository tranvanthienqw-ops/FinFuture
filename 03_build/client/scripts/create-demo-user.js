const mongoose = require('mongoose');
require('dotenv').config({ path: '.env.local' });

async function createDemoUser() {
  try {
    const demoEmail = process.env.DEMO_USER_EMAIL;
    const demoPassword = process.env.DEMO_USER_PASSWORD;
    if (!demoEmail || !demoPassword || demoPassword.length < 12) {
      throw new Error('Set DEMO_USER_EMAIL and a DEMO_USER_PASSWORD of at least 12 characters in .env.local before running this script.');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const User = mongoose.model('User', new mongoose.Schema({
      username: String,
      email: String,
      password_hash: String,
      currency_preference: { type: String, default: 'VND' },
      createdAt: { type: Date, default: Date.now }
    }));

    const Wallet = mongoose.model('Wallet', new mongoose.Schema({
      user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: String,
      type: String,
      balance: { type: Number, default: 0 },
      createdAt: { type: Date, default: Date.now }
    }));

    const Transaction = mongoose.model('Transaction', new mongoose.Schema({
      user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet' },
      category: String,
      amount: Number,
      type: String,
      description: String,
      date: { type: Date, default: Date.now }
    }));

    const Category = mongoose.model('Category', new mongoose.Schema({
      user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: String,
      type: String,
      icon: String,
      color: String,
      createdAt: { type: Date, default: Date.now }
    }));

    const Budget = mongoose.model('Budget', new mongoose.Schema({
      user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
      wallet_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet' },
      amount: Number,
      period: String,
      start_date: Date,
      end_date: Date,
      createdAt: { type: Date, default: Date.now }
    }));

    // Check if demo user exists
    let user = await User.findOne({ email: demoEmail });

    if (!user) {
      const bcrypt = require('bcrypt');
      const password_hash = await bcrypt.hash(demoPassword, 12);
      user = await User.create({
        username: 'Demo User',
        email: demoEmail,
        password_hash,
        currency_preference: 'VND'
      });
      console.log('Created demo user:', user._id);
    } else {
      console.log('Demo user exists:', user._id);
    }

    // Check if wallets exist
    const walletCount = await Wallet.countDocuments({ user_id: user._id });
    if (walletCount === 0) {
      const wallet = await Wallet.create({
        user_id: user._id,
        name: 'Tiền mặt',
        type: 'Cash',
        balance: 5000000
      });
      console.log('Created wallet:', wallet._id);

      // Create sample categories
      const catFood = await Category.create({
        user_id: user._id,
        name: 'Ăn uống',
        type: 'Expense',
        icon: '🍔',
        color: '#ef4444'
      });
      const catSalary = await Category.create({
        user_id: user._id,
        name: 'Lương',
        type: 'Income',
        icon: '💰',
        color: '#22c55e'
      });
      const catTransport = await Category.create({
        user_id: user._id,
        name: 'Đi lại',
        type: 'Expense',
        icon: '🚌',
        color: '#f97316'
      });
      const catEntertainment = await Category.create({
        user_id: user._id,
        name: 'Giải trí',
        type: 'Expense',
        icon: '🎮',
        color: '#8b5cf6'
      });

      // Create some sample transactions
      await Transaction.create([
        { user_id: user._id, wallet_id: wallet._id, category: 'Ăn uống', amount: 150000, type: 'Expense', description: 'Trưa nay', date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) },
        { user_id: user._id, wallet_id: wallet._id, category: 'Lương', amount: 10000000, type: 'Income', description: 'Lương tháng 1', date: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) },
        { user_id: user._id, wallet_id: wallet._id, category: 'Đi lại', amount: 50000, type: 'Expense', description: 'Xe bus', date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000) },
        { user_id: user._id, wallet_id: wallet._id, category: 'Giải trí', amount: 200000, type: 'Expense', description: 'Xem phim', date: new Date() },
      ]);
      console.log('Created sample transactions');

      // Create a sample budget
      await Budget.create({
        user_id: user._id,
        category_id: catFood._id,
        wallet_id: wallet._id,
        amount: 2000000,
        period: 'Monthly',
        start_date: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
        end_date: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
      });
      console.log('Created sample budget');
    }

    console.log('\n=== DEMO USER ID FOR FRONTEND ===');
    console.log(user._id.toString());
    console.log('=================================\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

createDemoUser();