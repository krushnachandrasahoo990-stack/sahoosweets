const PaymentSession = require('../models/PaymentSession');
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const { PaymentStrategyContext } = require('../strategies/PaymentStrategy');
const { storeState } = require('../config/db');

async function initiatePayment(req, res) {
  try {
    const { paymentMethod = 'QR_CODE', paymentChannel = '', upiId = '', orderDraft = {}, userIdentifier = '' } = req.body || {};
    const { strategy, error } = PaymentStrategyContext.getStrategy(paymentMethod);
    if (error) {
      return res.status(400).json({ success: false, code: 'PAYMENT_METHOD_DISABLED', message: error });
    }

    const result = await strategy.initiate({ paymentChannel, upiId, orderDraft, userIdentifier });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ success: false, code: result.code, message: result.message });
    }

    return res.status(result.statusCode || 201).json({ success: true, ...result });
  } catch (err) {
    console.error('[Payment Initiate Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to initiate payment session.' });
  }
}

async function getPaymentStatus(req, res) {
  try {
    const { paymentId } = req.params;
    const session = storeState.isDbConnected
      ? await PaymentSession.findOne({ paymentId })
      : storeState.payments.get(paymentId);

    if (!session) {
      return res.status(404).json({ success: false, message: 'Payment session not found.' });
    }

    const now = Date.now();
    const expTime = new Date(session.expiresAt).getTime();
    let currentStatus = session.status;

    if (currentStatus === 'PENDING' && now > expTime) {
      currentStatus = 'EXPIRED';
      session.status = 'EXPIRED';
      if (storeState.isDbConnected) await session.save();
    }

    let confirmedOrder = null;
    let updatedMenu = null;
    if (currentStatus === 'PAID' && session.confirmedOrderId) {
      confirmedOrder = storeState.isDbConnected
        ? await Order.findOne({ id: session.confirmedOrderId })
        : storeState.orders.find((o) => o.id === session.confirmedOrderId);
      updatedMenu = storeState.isDbConnected
        ? await MenuItem.find({}).sort({ id: 1 })
        : storeState.menuItems;
    }

    return res.json({
      success: true,
      paymentId: session.paymentId,
      status: currentStatus,
      amount: session.amount,
      transactionRef: session.transactionRef || '',
      remainingSeconds: currentStatus === 'PENDING' ? Math.max(0, Math.ceil((expTime - now) / 1000)) : 0,
      order: confirmedOrder,
      updatedMenu
    });
  } catch (err) {
    console.error('[Payment Status Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to check payment status.' });
  }
}

async function verifyPayment(req, res) {
  try {
    const { paymentId } = req.params;
    const { transactionRef } = req.body || {};

    const session = storeState.isDbConnected
      ? await PaymentSession.findOne({ paymentId })
      : storeState.payments.get(paymentId);

    if (!session) {
      return res.status(404).json({ success: false, message: 'Payment session not found.' });
    }

    const result = await PaymentStrategyContext.completeVerifiedSession(session, transactionRef);
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ success: false, code: result.code, message: result.message });
    }

    return res.status(200).json({
      success: true,
      status: 'PAID',
      message: 'Payment verified and order confirmed!',
      transactionRef: result.transactionRef,
      order: result.order,
      earnedPoints: result.earnedPoints,
      updatedMenu: result.updatedMenu
    });
  } catch (err) {
    console.error('[Payment Verify Error]:', err);
    return res.status(500).json({ success: false, message: 'Payment verification failed.' });
  }
}

async function paymentWebhook(req, res) {
  try {
    const { paymentId, status, transactionRef } = req.body || {};
    if (!paymentId) return res.status(400).json({ success: false, message: 'paymentId is required.' });

    const session = storeState.isDbConnected
      ? await PaymentSession.findOne({ paymentId })
      : storeState.payments.get(paymentId);

    if (!session) return res.status(404).json({ success: false, message: 'Payment session not found.' });

    if (status === 'FAILED') {
      session.status = 'FAILED';
      if (storeState.isDbConnected) await session.save();
      return res.json({ success: true, status: 'FAILED' });
    }

    const result = await PaymentStrategyContext.completeVerifiedSession(session, transactionRef || `GW-${Date.now()}`);
    if (!result.ok) return res.status(result.statusCode || 400).json({ success: false, code: result.code, message: result.message });

    return res.json({ success: true, status: 'PAID', order: result.order });
  } catch (err) {
    console.error('[Payment Webhook Error]:', err);
    return res.status(500).json({ success: false, message: 'Webhook processing error.' });
  }
}

module.exports = {
  initiatePayment,
  getPaymentStatus,
  verifyPayment,
  paymentWebhook
};
