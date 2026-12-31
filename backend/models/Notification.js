const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  userIdentifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  orderId: { type: String, default: '' },
  type: { type: String, default: 'ORDER_UPDATE' },
  channel: { type: String, enum: ['in-app', 'email', 'both'], default: 'in-app' },
  title: { type: String, required: true },
  message: { type: String, required: true },
  isRead: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
