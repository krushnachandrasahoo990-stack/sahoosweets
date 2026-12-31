const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const User = require('../models/User');
const PaymentSession = require('../models/PaymentSession');
const OrderManager = require('../services/OrderManager');
const { PaymentStrategyContext } = require('../strategies/PaymentStrategy');
const { storeState } = require('../config/db');
const { normalizeUserKey, hasAdminCredentials } = require('../utils/authUtils');

async function listOrders(req, res) {
  try {
    const { userIdentifier, role } = req.query;
    const normUser = normalizeUserKey(userIdentifier);

    if (role === 'admin') {
      if (!hasAdminCredentials(req)) {
        return res.status(403).json({
          success: false,
          code: 'ADMIN_AUTH_REQUIRED',
          message: 'Admin authorization required to view all store orders.'
        });
      }
      const orders = storeState.isDbConnected
        ? await Order.find({}).sort({ createdAt: -1 })
        : storeState.orders;
      return res.json({ success: true, orders });
    }

    if (!normUser) return res.json({ success: true, orders: [] });

    const orders = storeState.isDbConnected
      ? await Order.find({ userIdentifier: normUser }).sort({ createdAt: -1 })
      : storeState.orders.filter((o) => normalizeUserKey(o.userIdentifier) === normUser);

    return res.json({ success: true, orders });
  } catch (err) {
    console.error('[Orders API Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load orders.' });
  }
}

async function createOrder(req, res) {
  try {
    const orderData = req.body || {};
    const payMethod = String(orderData.paymentDetails?.paymentMethod || orderData.paymentMethod || 'COD').toUpperCase();
    const payableAmount = Number(orderData.grandTotal ?? orderData.total ?? 0);

    if (payMethod === 'CARD') {
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_METHOD_DISABLED',
        message: 'Card payment is disabled. Please use QR Code, UPI, or Cash on Delivery (COD).'
      });
    }

    const isImmediateAllowed = payMethod === 'COD' || payableAmount <= 0 || payMethod === 'WALLET_INTERNAL';
    if (!isImmediateAllowed) {
      const verifiedPaymentId = orderData.verifiedPaymentId || orderData.paymentId;
      if (!verifiedPaymentId) {
        return res.status(400).json({
          success: false,
          code: 'PAYMENT_VERIFICATION_REQUIRED',
          message: 'Online payment must be verified before confirming the order.'
        });
      }
      const session = storeState.isDbConnected
        ? await PaymentSession.findOne({ paymentId: verifiedPaymentId })
        : storeState.payments.get(verifiedPaymentId);

      if (!session || session.status !== 'PAID') {
        return res.status(400).json({
          success: false,
          code: 'PAYMENT_NOT_VERIFIED',
          message: 'Payment has not been verified yet. Please complete payment first.'
        });
      }

      if (session.confirmedOrderId) {
        const existingOrder = storeState.isDbConnected
          ? await Order.findOne({ id: session.confirmedOrderId })
          : storeState.orders.find((o) => o.id === session.confirmedOrderId);
        if (existingOrder) {
          return res.status(200).json({ success: true, order: existingOrder, message: 'Order already confirmed.' });
        }
      }
    }

    const { strategy, error } = PaymentStrategyContext.getStrategy(payableAmount <= 0 ? 'COD' : payMethod);
    if (error && isImmediateAllowed) {
      const result = await OrderManager.createAndConfirmOrder(orderData);
      if (!result.ok) return res.status(result.statusCode || 400).json({ success: false, code: result.code, message: result.message });
      return res.status(201).json({ success: true, message: result.message, order: result.order, earnedPoints: result.earnedPoints, updatedMenu: result.updatedMenu });
    }
    if (error) return res.status(400).json({ success: false, message: error });

    if (isImmediateAllowed) {
      const resStrat = await strategy.initiate({ orderDraft: orderData });
      if (!resStrat.ok) return res.status(resStrat.statusCode || 400).json({ success: false, code: resStrat.code, message: resStrat.message });
      return res.status(201).json({
        success: true,
        message: 'Order placed & confirmed!',
        order: resStrat.order,
        earnedPoints: resStrat.earnedPoints,
        updatedMenu: resStrat.updatedMenu
      });
    }

    const result = await OrderManager.createAndConfirmOrder(orderData);
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ success: false, code: result.code, message: result.message });
    }
    return res.status(201).json({
      success: true,
      message: result.message,
      order: result.order,
      earnedPoints: result.earnedPoints,
      updatedMenu: result.updatedMenu
    });
  } catch (err) {
    console.error('[Create Order Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to place order' });
  }
}

async function updateOrderStatus(req, res) {
  try {
    const { id } = req.params;
    const order = await OrderManager.updateOrderStatus(id, req.body || {});
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    return res.json({ success: true, order });
  } catch (err) {
    console.error('[Update Order Status Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update order status' });
  }
}

async function cancelOrder(req, res) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};

    if (storeState.isDbConnected) {
      const order = await Order.findOne({ id });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
      const wasAlreadyCancelled = order.statusIndex === -1;

      order.status = 'Cancelled';
      order.statusIndex = -1;
      if (order.deliveryDetails) order.deliveryDetails.deliveryStatus = 'Cancelled';
      await order.save();

      if (!wasAlreadyCancelled && Array.isArray(order.itemsList)) {
        for (const it of order.itemsList) {
          if (it.productId && it.qty > 0) {
            await MenuItem.findOneAndUpdate(
              { id: it.productId },
              { $inc: { stockQuantity: it.qty, orderedQuantity: -it.qty, totalSold: -it.qty }, $set: { isAvailable: true } }
            );
          }
        }
      }

      const user = await User.findOne({ identifier: normalizeUserKey(order.userIdentifier) });
      if (user) {
        user.refunds.unshift({
          orderId: order.id,
          amount: order.total,
          reason: reason || 'Customer requested cancellation',
          date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
          status: 'Processed'
        });
        await user.save();
      }
      return res.json({ success: true, message: 'Order cancelled and stock restored successfully', order });
    }

    const order = storeState.orders.find((o) => o.id === id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    const wasAlreadyCancelled = order.statusIndex === -1;

    order.status = 'Cancelled';
    order.statusIndex = -1;
    if (order.deliveryDetails) order.deliveryDetails.deliveryStatus = 'Cancelled';

    if (!wasAlreadyCancelled && Array.isArray(order.itemsList)) {
      for (const it of order.itemsList) {
        if (it.productId && it.qty > 0) {
          const m = storeState.menuItems.find((x) => x.id === it.productId);
          if (m) {
            m.stockQuantity = (m.stockQuantity || 0) + it.qty;
            m.orderedQuantity = Math.max(0, (m.orderedQuantity || 0) - it.qty);
            m.totalSold = Math.max(0, (m.totalSold || 0) - it.qty);
            m.isAvailable = true;
          }
        }
      }
    }

    const user = storeState.users.get(normalizeUserKey(order.userIdentifier));
    if (user) {
      user.refunds.unshift({
        orderId: order.id,
        amount: order.total,
        reason: reason || 'Customer requested cancellation',
        date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
        status: 'Processed'
      });
    }

    return res.json({ success: true, message: 'Order cancelled successfully', order });
  } catch (err) {
    console.error('[Cancel Order Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to cancel order' });
  }
}

async function rateOrder(req, res) {
  try {
    const { id } = req.params;
    const order = await OrderManager.rateOrder(id, req.body || {});
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    return res.json({ success: true, order });
  } catch (err) {
    console.error('[Rate Order Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit rating' });
  }
}

module.exports = {
  listOrders,
  createOrder,
  updateOrderStatus,
  cancelOrder,
  rateOrder
};
