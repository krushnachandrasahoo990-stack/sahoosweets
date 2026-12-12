const mongoose = require('mongoose');

const authSessionSchema = new mongoose.Schema({
  token: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  identifier: { type: String, required: true, lowercase: true, trim: true, index: true },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer' },
  expiresAt: { type: Date, required: true, index: { expires: 0 } } // MongoDB TTL auto-cleanup
}, { timestamps: true });

module.exports = mongoose.models.AuthSession || mongoose.model('AuthSession', authSessionSchema);
