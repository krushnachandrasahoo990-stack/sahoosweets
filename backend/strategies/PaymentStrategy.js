const crypto = require('crypto');
const PaymentSession = require('../models/PaymentSession');
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const OrderManager = require('../services/OrderManager');
const { storeState } = require('../config/db');
const { normalizeUserKey } = require('../utils/authUtils');

const MERCHANT_UPI_ID = process.env.MERCHANT_UPI_ID || 'paytmqr5o31tt@ptys';
const PAYMENT_TTL_MS = 5 * 60 * 1000; // 5 minutes

class BasePaymentStrategy {
  constructor(name) {
    this.name = name;
  }
  async initiate() {
    throw new Error(`initiate() not implemented for ${this.name}`);
  }
}

class CodPaymentStrategy extends BasePaymentStrategy {
  constructor() {
    super('COD');
  }

  async initiate({ orderDraft }) {
    const result = await OrderManager.createAndConfirmOrder({
      ...orderDraft,
      paymentMethod: 'COD',
      paymentDetails: {
        ...(orderDraft.paymentDetails || {}),
        paymentMethod: 'COD',
        paymentStatus: (orderDraft.grandTotal ?? orderDraft.total ?? 0) > 0 ? 'Pending' : 'Paid',
        transactionRef: 'COD'
      }
    });
    if (!result.ok) return result;
    return {
      ok: true,
      instantConfirmed: true,
      statusCode: 201,
      status: 'CONFIRMED',
      order: result.order,
      earnedPoints: result.earnedPoints,
      updatedMenu: result.updatedMenu
    };
  }
}

class OnlineSessionPaymentStrategy extends BasePaymentStrategy {
  constructor(methodName) {
    super(methodName);
  }

  async initiate({ paymentChannel = '', upiId = '', orderDraft = {}, userIdentifier = '' }) {
    const amount = Number(orderDraft.grandTotal ?? orderDraft.total ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        ok: false,
        statusCode: 400,
        message: 'Payable amount must be greater than ₹0 for online payment.'
      };
    }

    const rawItemsList = Array.isArray(orderDraft.itemsList) ? orderDraft.itemsList : [];
    const stockCheck = await OrderManager.validateAndResolveOrderItems(rawItemsList);
    if (!stockCheck.ok) return stockCheck;

    const paymentId = `PAY-${Date.now()}-${crypto.randomInt(1000, 9999)}`;
    const expiresAt = new Date(Date.now() + PAYMENT_TTL_MS);
    const normUser = normalizeUserKey(orderDraft.userIdentifier || userIdentifier) || '8763332962';

    const cleanUpiPayload = `upi://pay?pa=${MERCHANT_UPI_ID}&pn=${encodeURIComponent('Sahoo Sweets')}&am=${amount.toFixed(2)}&cu=INR`;

    const sessionData = {
      paymentId,
      outletId: orderDraft.outletId || 'outlet-1',
      userIdentifier: normUser,
      paymentMethod: this.name,
      paymentChannel: paymentChannel || this.name,
      upiId: upiId || MERCHANT_UPI_ID,
      qrPayload: cleanUpiPayload,
      amount,
      status: 'PENDING',
      transactionRef: '',
      expiresAt,
      confirmedOrderId: '',
      orderDraft: {
        ...orderDraft,
        userIdentifier: normUser,
        paymentMethod: this.name
      }
    };

    if (storeState.isDbConnected) {
      await PaymentSession.create(sessionData);
    } else {
      storeState.payments.set(paymentId, sessionData);
    }

    return {
      ok: true,
      instantConfirmed: false,
      statusCode: 201,
      paymentId,
      status: 'PENDING',
      amount,
      merchantUpiId: MERCHANT_UPI_ID,
      qrPayload: cleanUpiPayload,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: 300
    };
  }
}

class UpiPaymentStrategy extends OnlineSessionPaymentStrategy {
  constructor() {
    super('UPI');
  }
}

class QrCodePaymentStrategy extends OnlineSessionPaymentStrategy {
  constructor() {
    super('QR_CODE');
  }
}

class PaymentStrategyContext {
  constructor() {
    this.strategies = {
      COD: new CodPaymentStrategy(),
      WALLET_INTERNAL: new CodPaymentStrategy(),
      UPI: new UpiPaymentStrategy(),
      QR_CODE: new QrCodePaymentStrategy()
    };
  }

  getStrategy(method = 'COD') {
    const cleanMethod = String(method || 'COD').toUpperCase();
    if (cleanMethod === 'CARD') {
      return { error: 'Card payment has been disabled. Please choose QR Code, UPI, or Cash on Delivery (COD).' };
    }
    const strategy = this.strategies[cleanMethod];
    if (!strategy) {
      return { error: `Unsupported payment method "${cleanMethod}". Please use QR_CODE, UPI, or COD.` };
    }
    return { strategy };
  }

  async completeVerifiedSession(session, transactionRef = '') {
    const now = Date.now();
    const expTime = new Date(session.expiresAt).getTime();

    if (session.status === 'PAID' && session.confirmedOrderId) {
      const existingOrder = storeState.isDbConnected
        ? await Order.findOne({ id: session.confirmedOrderId })
        : storeState.orders.find((o) => o.id === session.confirmedOrderId);
      const updatedMenu = storeState.isDbConnected
        ? await MenuItem.find({}).sort({ id: 1 })
        : storeState.menuItems;
      return { ok: true, alreadyPaid: true, order: existingOrder, updatedMenu, transactionRef: session.transactionRef };
    }

    if (session.status === 'EXPIRED' || now > expTime) {
      session.status = 'EXPIRED';
      if (storeState.isDbConnected) await session.save();
      return {
        ok: false,
        statusCode: 400,
        code: 'PAYMENT_EXPIRED',
        message: 'This 5-minute QR/UPI payment attempt has expired. Please regenerate a fresh QR code or choose COD.'
      };
    }

    const finalRef = String(transactionRef || '').trim();
    if (!finalRef || finalRef.length < 6) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_TRANSACTION_REF',
        message: 'Please enter a valid UPI Transaction ID / UTR Reference (minimum 6 characters) after paying.'
      };
    }

    const orderDraft = {
      ...(session.orderDraft || {}),
      paymentMethod: session.paymentMethod,
      paymentDetails: {
        ...(session.orderDraft?.paymentDetails || {}),
        paymentMethod: session.paymentMethod,
        paymentStatus: 'Paid',
        transactionRef: finalRef,
        amount: session.amount,
        walletAmountUsed: Number(session.orderDraft?.paymentDetails?.walletAmountUsed ?? session.orderDraft?.sahooMoneyUsed ?? 0)
      }
    };

    const confirmResult = await OrderManager.createAndConfirmOrder(orderDraft);
    if (!confirmResult.ok) return confirmResult;

    session.status = 'PAID';
    session.transactionRef = finalRef;
    session.verifiedAt = new Date();
    session.confirmedOrderId = confirmResult.order.id;
    if (storeState.isDbConnected) await session.save();

    return {
      ok: true,
      order: confirmResult.order,
      earnedPoints: confirmResult.earnedPoints,
      updatedMenu: confirmResult.updatedMenu,
      transactionRef: finalRef
    };
  }
}

module.exports = {
  MERCHANT_UPI_ID,
  PaymentStrategyContext: new PaymentStrategyContext()
};
