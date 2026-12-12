const mongoose = require('mongoose');

const paymentSessionSchema = new mongoose.Schema({
  paymentId: { type: String, required: true, unique: true, index: true },
  userIdentifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  paymentMethod: { type: String, required: true }, // 'QR_CODE', 'UPI', 'WALLET', 'NETBANKING'
  paymentChannel: { type: String, default: '' }, // e.g., 'PhonePe', 'Google Pay (GPay)', 'UPI QR'
  upiId: { type: String, default: '' },
  qrPayload: { type: String, default: '' },
  amount: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['PENDING', 'PAID', 'EXPIRED', 'FAILED'],
    default: 'PENDING',
    index: true
  },
  transactionRef: { type: String, default: '' },
  expiresAt: { type: Date, required: true },
  verifiedAt: { type: Date },
  confirmedOrderId: { type: String, default: '' },
  orderDraft: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

module.exports = mongoose.models.PaymentSession || mongoose.model('PaymentSession', paymentSessionSchema);
