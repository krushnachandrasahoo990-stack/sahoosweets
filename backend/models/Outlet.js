const mongoose = require('mongoose');

const outletSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  area: { type: String, default: 'Nagapur, Gop', trim: true },
  address: { type: String, required: true, trim: true },
  city: { type: String, default: 'Puri', trim: true },
  state: { type: String, default: 'Odisha', trim: true },
  pin: { type: String, default: '752110', trim: true },
  phone: { type: String, default: '+91 8763332962', trim: true },
  email: { type: String, default: 'noreply@sahoosweets.in', trim: true },
  upiId: { type: String, default: 'paytmqr5o31tt@ptys', trim: true },
  isOpen: { type: Boolean, default: true },
  isPrimary: { type: Boolean, default: false },
  openTime: { type: String, default: '06:30 AM' },
  closeTime: { type: String, default: '10:30 PM' },
  deliveryRadiusKm: { type: Number, default: 12 },
  tags: { type: [String], default: ['nagapur', 'gop', 'puri', 'pnb', 'odisha sweets'] }
}, { timestamps: true });

module.exports = mongoose.models.Outlet || mongoose.model('Outlet', outletSchema);
