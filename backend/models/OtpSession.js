const mongoose = require('mongoose');

const otpSessionSchema = new mongoose.Schema({
  identifier: { type: String, required: true, index: true },
  otp: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  role: { type: String, default: 'customer' },
  type: { type: String, default: 'Login' },
  name: { type: String },
  phone: { type: String },
  email: { type: String },
  password: { type: String },
  lastSentAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now, expires: 300 } // Explicit MongoDB TTL index (expireAfterSeconds: 300)
}, { timestamps: true });

otpSessionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 300 });

module.exports = mongoose.models.OtpSession || mongoose.model('OtpSession', otpSessionSchema);
