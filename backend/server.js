// =============================================================================
// SAHOO SWEETS - PRODUCTION BACKEND SERVER (Modular Express + MongoDB LLD)
// =============================================================================
require('dotenv').config();
const express = require('express');
const cors = require('cors');

const { storeState, connectToDatabase } = require('./config/db');
const { ADMIN_ACCESS_PIN } = require('./utils/authUtils');

const authController = require('./controllers/authController');
const outletController = require('./controllers/outletController');
const menuController = require('./controllers/menuController');
const cartController = require('./controllers/cartController');
const orderController = require('./controllers/orderController');
const paymentController = require('./controllers/paymentController');
const adminController = require('./controllers/adminController');
const userController = require('./controllers/userController');

const app = express();

// Allowed Origins for CORS (Vercel Frontend, Localhost, Render, or custom FRONTEND_URL)
const rawFrontendUrls = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((u) => u.trim())
  .filter(Boolean);

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
  'https://sahoosweets.vercel.app',
  'http://sahoosweets.vercel.app',
  'https://sahoosweets-hh5wm5wg0-campos15.vercel.app',
  'http://sahoosweets-hh5wm5wg0-campos15.vercel.app',
  ...rawFrontendUrls
];

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  const clean = origin.trim().replace(/\/+$/, '').toLowerCase();
  if (allowedOrigins.some((ao) => ao.replace(/\/+$/, '').toLowerCase() === clean)) return true;
  if (/^https?:\/\/([a-zA-Z0-9_\-]+\.)*vercel\.app$/i.test(clean)) return true;
  if (/^https?:\/\/([a-zA-Z0-9_\-]+\.)*onrender\.com$/i.test(clean)) return true;
  if (/^http:\/\/localhost(:\d+)?$/i.test(clean)) return true;
  if (/^http:\/\/127\.0\.0\.1(:\d+)?$/i.test(clean)) return true;
  return false;
};

const corsOptions = {
  origin: function (origin, callback) {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS Info] Permitting origin during cloud transition: ${origin}`);
      callback(null, true);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'Origin',
    'x-admin-pin',
    'admin-pin'
  ],
  exposedHeaders: ['Content-Range', 'X-Content-Range'],
  optionsSuccessStatus: 200,
  maxAge: 86400
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

// Connect to MongoDB (`sahoosweets`) with safe in-memory fallback
connectToDatabase();

// =============================================================================
// AUTHENTICATION & OTP ROUTES
// =============================================================================
app.post('/api/auth/send-otp', authController.sendOtp);
app.post('/api/send-otp', authController.sendOtp);
app.post('/api/auth/register', authController.register);
app.post('/api/register', authController.register);
app.post('/api/auth/login', authController.loginWithPassword);
app.post('/api/auth/verify-otp', authController.verifyOtp);
app.post('/api/verify-otp', authController.verifyOtp);
app.post('/api/auth/verify-admin-pin', authController.verifyAdminPin);
app.get('/api/auth/me', authController.getMe);

// =============================================================================
// MULTI-OUTLET & LOCATION ROUTES (Zomato LLD)
// =============================================================================
app.get('/api/outlets', outletController.listOutlets);
app.post('/api/outlets', authController.requireAdmin, outletController.createOutlet);

// =============================================================================
// MENU, FUZZY SEARCH, INVENTORY & RECOMMENDATIONS ROUTES
// =============================================================================
app.get('/api/menu', menuController.getMenu);
app.get('/api/recommendations', menuController.getRecommendations);
app.post('/api/menu', authController.requireAdmin, menuController.createMenuItem);
app.patch('/api/menu/:id/stock', authController.requireAdmin, menuController.updateStock);
app.patch('/api/menu/:id/toggle-stock', authController.requireAdmin, menuController.toggleStock);

// =============================================================================
// OUTLET-TIED CART ROUTES (Zomato LLD)
// =============================================================================
app.get('/api/cart', cartController.getCart);
app.post('/api/cart/add', cartController.addItem);
app.post('/api/cart/remove', cartController.removeItem);
app.post('/api/cart/clear', cartController.clearCart);

// =============================================================================
// ORDERS, ORDER FACTORY & RATINGS ROUTES
// =============================================================================
app.get('/api/orders', orderController.listOrders);
app.post('/api/orders', orderController.createOrder);
app.patch('/api/orders/:id/status', authController.requireAdmin, orderController.updateOrderStatus);
app.post('/api/orders/:id/cancel', orderController.cancelOrder);
app.post('/api/orders/:id/rate', orderController.rateOrder);

// =============================================================================
// PAYMENT STRATEGY & 5-MINUTE QR VERIFICATION ROUTES
// =============================================================================
app.post('/api/payments/initiate', paymentController.initiatePayment);
app.get('/api/payments/:paymentId/status', paymentController.getPaymentStatus);
app.post('/api/payments/:paymentId/verify', paymentController.verifyPayment);
app.post('/api/payments/webhook', paymentController.paymentWebhook);

// =============================================================================
// ADMIN ANALYTICS, TIMELINESS & RATINGS MONITORING
// =============================================================================
app.get('/api/admin/sales', authController.requireAdmin, adminController.getSalesAnalytics);
app.get('/api/admin/ratings', authController.requireAdmin, adminController.getAllRatings);

// =============================================================================
// USER PROFILE, WALLET & IN-APP NOTIFICATIONS
// =============================================================================
app.get('/api/users/profile', userController.getProfile);
app.put('/api/users/profile', userController.updateProfile);
app.post('/api/wallet/convert-rewards', userController.convertRewards);
app.post('/api/wallet/recharge', userController.rechargeWallet);
app.get('/api/notifications', userController.getNotifications);
app.patch('/api/notifications/:id/read', userController.markNotificationRead);

// =============================================================================
// HEALTH CHECK ENDPOINTS
// =============================================================================
const healthHandler = (req, res) => {
  const emailOtpConfigured = Boolean(
    process.env.BREVO_API_KEY ||
    ((process.env.SMTP_USER || process.env.EMAIL_USER) &&
      (process.env.SMTP_PASS || process.env.EMAIL_PASS))
  );
  const smsProvider = (process.env.TWILIO_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE)
    ? 'twilio'
    : (process.env.FAST2SMS_API_KEY || process.env.SMS_API_KEY)
      ? 'fast2sms'
      : process.env.MSG91_AUTH_KEY
        ? 'msg91'
        : null;

  res.status(200).json({
    status: 'online',
    appName: 'Sahoo Sweets Backend API',
    database: storeState.isDbConnected ? 'MongoDB (Connected)' : 'In-Memory DB (Active)',
    databaseName: process.env.MONGODB_DB_NAME || 'sahoosweets',
    otpGateways: {
      emailConfigured: emailOtpConfigured,
      smsConfigured: Boolean(smsProvider),
      smsProvider: smsProvider || 'none'
    },
    timestamp: new Date().toISOString()
  });
};

app.get('/api/health', healthHandler);
app.get('/health', healthHandler);
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'online',
    appName: 'Sahoo Sweets API Server',
    database: storeState.isDbConnected ? 'MongoDB (Connected)' : 'In-Memory DB (Active)',
    message: 'Backend server is running smoothly.',
    endpoints: {
      health: '/api/health',
      outlets: '/api/outlets',
      menu: '/api/menu',
      recommendations: '/api/recommendations',
      cart: '/api/cart',
      sendOtp: '/api/auth/send-otp',
      verifyOtp: '/api/auth/verify-otp',
      login: '/api/auth/login',
      register: '/api/auth/register',
      orders: '/api/orders',
      adminSales: '/api/admin/sales',
      adminRatings: '/api/admin/ratings',
      paymentsInitiate: '/api/payments/initiate',
      paymentStatus: '/api/payments/:paymentId/status',
      paymentVerify: '/api/payments/:paymentId/verify'
    }
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`🚀 Sahoo Sweets Backend Server running on port ${PORT}`);
    console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🔐 Admin PIN:    ${ADMIN_ACCESS_PIN}`);
    console.log(`🌐 Health Check: http://localhost:${PORT}/api/health`);
    console.log(`======================================================\n`);
  });
}

module.exports = app;
