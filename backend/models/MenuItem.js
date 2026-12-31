const mongoose = require('mongoose');

const variantSchema = new mongoose.Schema({
  label: { type: String, required: true },
  price: { type: Number, required: true },
  stockQuantity: { type: Number, default: 40, min: 0 },
  unit: { type: String, default: 'pcs' }
}, { _id: false });

const menuItemSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  outletId: { type: String, default: 'outlet-1', index: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, required: true, enum: ['sweets', 'breakfast'] },
  badge: { type: String, default: 'FRESH' },
  rating: { type: Number, default: 4.8 },
  reviewsCount: { type: Number, default: 0 },
  reviews: { type: String, default: '150+' },
  desc: { type: String, default: '' },
  tags: { type: [String], default: [] },
  img: { type: String, required: true },
  variants: { type: [variantSchema], default: [] },
  stockQuantity: { type: Number, default: 100, min: 0 },
  unit: { type: String, default: 'pcs', trim: true },
  lowStockThreshold: { type: Number, default: 10, min: 0 },
  orderedQuantity: { type: Number, default: 0, min: 0 },
  totalSold: { type: Number, default: 0, min: 0 },
  isAvailable: { type: Boolean, default: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

module.exports = mongoose.models.MenuItem || mongoose.model('MenuItem', menuItemSchema);
