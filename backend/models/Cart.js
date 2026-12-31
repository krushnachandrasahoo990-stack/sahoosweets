const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema({
  productId: { type: String, default: '' },
  name: { type: String, required: true },
  variant: { type: String, default: '' },
  unit: { type: String, default: 'pcs' },
  price: { type: Number, required: true, min: 0 },
  qty: { type: Number, required: true, min: 1 },
  img: { type: String, default: '' }
}, { _id: false });

const cartSchema = new mongoose.Schema({
  userIdentifier: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  outletId: { type: String, default: 'outlet-1', index: true },
  items: { type: [cartItemSchema], default: [] }
}, { timestamps: true });

module.exports = mongoose.models.Cart || mongoose.model('Cart', cartSchema);
