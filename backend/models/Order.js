const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  productId: { type: String, default: '' },
  name: { type: String, required: true },
  variant: { type: String, default: '' },
  unit: { type: String, default: 'pcs' },
  qty: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, default: 0 },
  price: { type: Number, required: true },
  lineTotal: { type: Number, default: 0 },
  img: { type: String }
}, { _id: false });

const deliveryDetailsSchema = new mongoose.Schema({
  recipientName: { type: String, default: 'Customer' },
  contactPhone: { type: String, default: '8763332962' },
  address: { type: String, default: 'Nagapur, Near Punjab National Bank, Gop, Puri' },
  landmark: { type: String, default: '' },
  deliveryInstructions: { type: String, default: '' },
  deliveryStatus: { type: String, default: 'Confirmed' }
}, { _id: false });

const paymentDetailsSchema = new mongoose.Schema({
  paymentMethod: { type: String, default: 'COD' }, // 'QR_CODE', 'UPI', 'COD', 'WALLET_INTERNAL'
  paymentStatus: { type: String, enum: ['Pending', 'Paid', 'Partially Paid', 'Failed', 'Refunded'], default: 'Pending' },
  transactionRef: { type: String, default: '' },
  amount: { type: Number, default: 0 },
  walletAmountUsed: { type: Number, default: 0 }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  outletId: { type: String, default: 'outlet-1', index: true },
  outletName: { type: String, default: 'Sahoo Sweets' },
  outletAddress: { type: String, default: 'Nagapur, Near Punjab National Bank, Gop, Puri' },
  orderFulfillmentType: { type: String, enum: ['Delivery', 'Pickup'], default: 'Delivery' },
  orderTimingType: { type: String, enum: ['Now', 'Scheduled'], default: 'Now' },
  scheduledFor: { type: Date, default: null },
  scheduledSlotLabel: { type: String, default: '' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  userIdentifier: { type: String, required: true, index: true },
  customerName: { type: String, default: 'Customer' },
  customerPhone: { type: String, default: '8763332962' },
  customerEmail: { type: String, default: '' },
  date: { type: String, default: () => new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) },
  items: { type: String, required: true },
  itemsList: { type: [orderItemSchema], default: [] },
  subtotal: { type: Number, default: 0 },
  itemTotal: { type: Number, default: 0 },
  deliveryFee: { type: Number, default: 35 },
  platformFee: { type: Number, default: 5 },
  discount: { type: Number, default: 0 },
  tip: { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  total: { type: Number, required: true },
  status: { type: String, default: 'Confirmed' },
  statusIndex: { type: Number, default: 0 }, // 0..4 (-1 if Cancelled)
  steps: { type: [String], default: ['Order Confirmed', 'Placed', 'Preparing', 'Out for Delivery', 'Delivered'] },
  payment: { type: String, default: 'Cash on Delivery (COD)' },
  paymentMethod: { type: String, default: 'COD' },
  paymentDetails: { type: paymentDetailsSchema, default: () => ({}) },
  address: { type: String, required: true },
  deliveryDetails: { type: deliveryDetailsSchema, default: () => ({}) },
  deliveryInstructions: { type: String, default: '' },
  cookingInstruction: { type: String, default: '' },
  partner: {
    name: { type: String, default: 'Ramesh Kumar' },
    phone: { type: String, default: '+91 98612 34567' },
    rating: { type: Number, default: 4.9 },
    deliveries: { type: String, default: '1,420+' },
    avatar: { type: String, default: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80' },
    badge: { type: String, default: 'Top Rated Valet' }
  },
  estimatedMinutes: { type: Number, default: 25 },
  estimatedDeliveryTime: { type: Date, default: () => new Date(Date.now() + 25 * 60 * 1000) },
  deliveredAt: { type: Date, default: null },
  deliveryTimeliness: { type: String, enum: ['Pending', 'On Time', 'Delayed'], default: 'Pending' },
  delayMinutes: { type: Number, default: 0 },
  rating: { type: Number },
  deliveryRating: { type: Number },
  feedback: { type: String },
  ratingTags: { type: [String], default: [] },
  ratedAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
