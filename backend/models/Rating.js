const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  outletId: { type: String, default: 'outlet-1', index: true },
  userIdentifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  customerName: { type: String, default: 'Customer' },
  items: { type: String, default: '' },
  productIds: { type: [String], default: [] },
  rating: { type: Number, required: true, min: 1, max: 5 },
  deliveryRating: { type: Number, default: 5, min: 1, max: 5 },
  feedback: { type: String, default: '' },
  tags: { type: [String], default: [] }
}, { timestamps: true });

module.exports = mongoose.models.Rating || mongoose.model('Rating', ratingSchema);
