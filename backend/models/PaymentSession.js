const mongoose = require('mongoose');

const paymentSessionSchema = new mongoose.Schema({
  paymentId: { type: String, required: true, unique: true, index: true },
  outletId: { type: String, default: 'outlet-1' },
  userIdentifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  paymentMethod: { type: String, required: true }, // 'QR_CODE', 'UPI', 'COD'
  paymentChannel: { type: String, default: '' },
  upiId: { type: String, default: 'paytmqr5o31tt@ptys' },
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
