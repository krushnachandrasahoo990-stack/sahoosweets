const mongoose = require('mongoose');
const Outlet = require('../models/Outlet');
const MenuItem = require('../models/MenuItem');
const User = require('../models/User');
const Order = require('../models/Order');
const {
  PRIMARY_OUTLET,
  initialMenuItems,
  initialDefaultUser,
  initialSampleOrders
} = require('../utils/seedData');

const storeState = {
  isDbConnected: false,
  outlets: [{ ...PRIMARY_OUTLET }],
  menuItems: initialMenuItems.map((m) => ({ ...m })),
  users: new Map([[initialDefaultUser.identifier, { ...initialDefaultUser }]]),
  orders: initialSampleOrders.map((o) => ({ ...o })),
  carts: new Map(),
  otps: new Map(),
  sessions: new Map(),
  payments: new Map(),
  ratings: [],
  notifications: []
};

async function connectToDatabase() {
  const mongoUri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'sahoosweets';

  if (!mongoUri) {
    console.warn('⚠️ [MongoDB] MONGODB_URI not provided. Running in high-speed in-memory database fallback mode.');
    return false;
  }

  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoUri, {
      dbName,
      serverSelectionTimeoutMS: 5000,
      autoIndex: true
    });
    storeState.isDbConnected = true;
    console.log(`✅ [MongoDB] Connected to database "${dbName}"!`);

    mongoose.connection.on('disconnected', () => {
      storeState.isDbConnected = false;
      console.warn('⚠️ [MongoDB] Disconnected from MongoDB.');
    });
    mongoose.connection.on('reconnected', () => {
      storeState.isDbConnected = true;
      console.log('✅ [MongoDB] Reconnected to MongoDB.');
    });

    // Seed primary outlet
    const outletCount = await Outlet.countDocuments();
    if (outletCount === 0) {
      await Outlet.create(PRIMARY_OUTLET);
      console.log('🏪 [MongoDB] Primary outlet "Sahoo Sweets" (Nagapur, Gop, Puri) seeded.');
    }

    // Seed or backfill Menu Items
    const count = await MenuItem.countDocuments();
    if (count === 0) {
      await MenuItem.insertMany(initialMenuItems);
      console.log('🌱 [MongoDB] Seeded 25 Odia sweets & breakfast items with inventory.');
    } else {
      await MenuItem.updateMany(
        { stockQuantity: { $exists: false } },
        { $set: { stockQuantity: 100, unit: 'pcs', lowStockThreshold: 10, orderedQuantity: 0, totalSold: 0, outletId: PRIMARY_OUTLET.id } }
      );
      await MenuItem.updateMany(
        { outletId: { $exists: false } },
        { $set: { outletId: PRIMARY_OUTLET.id } }
      );
      await MenuItem.updateMany(
        { orderedQuantity: { $exists: false } },
        { $set: { orderedQuantity: 0 } }
      );
      console.log(`📦 [MongoDB] Database "${dbName}" contains ${count} menu items.`);
    }

    // Seed default user
    const userCount = await User.countDocuments();
    if (userCount === 0) {
      await User.create(initialDefaultUser);
      console.log('👤 [MongoDB] Default user profile initialized.');
    }

    // Seed initial order
    const orderCount = await Order.countDocuments();
    if (orderCount === 0 && initialSampleOrders.length > 0) {
      await Order.create(initialSampleOrders[0]);
      console.log('🧾 [MongoDB] Initial order record initialized.');
    }

    return true;
  } catch (err) {
    storeState.isDbConnected = false;
    console.warn('⚠️ [MongoDB Connection Warning]: Falling back to in-memory store:', err.message);
    return false;
  }
}

module.exports = {
  storeState,
  connectToDatabase
};
