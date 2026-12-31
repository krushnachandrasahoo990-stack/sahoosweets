const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const User = require('../models/User');
const Rating = require('../models/Rating');
const OrderFactory = require('../factories/OrderFactory');
const CartService = require('./CartService');
const NotificationService = require('./NotificationService');
const { storeState } = require('../config/db');
const { normalizeUserKey } = require('../utils/authUtils');
const { inferUnitFromLabel, PRIMARY_OUTLET } = require('../utils/seedData');

function parseItemNameAndVariant(rawName = '') {
  const match = String(rawName).match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return { baseName: match[1].trim(), variantLabel: match[2].trim() };
  }
  return { baseName: String(rawName).trim(), variantLabel: '' };
}

class OrderManager {
  async validateAndResolveOrderItems(rawItemsList = []) {
    if (!Array.isArray(rawItemsList) || rawItemsList.length === 0) {
      return {
        ok: false,
        statusCode: 400,
        code: 'EMPTY_ORDER',
        message: 'Cart is empty. Please add at least one sweet or snack before ordering.'
      };
    }

    const resolvedItems = [];
    const catalog = storeState.isDbConnected ? await MenuItem.find({}) : storeState.menuItems;

    for (const rawItem of rawItemsList) {
      const qty = Math.max(1, parseInt(rawItem.qty, 10) || 1);
      const { baseName, variantLabel } = parseItemNameAndVariant(rawItem.name);
      const variant = rawItem.variant || variantLabel || '';
      const matched = catalog.find(
        (m) =>
          (rawItem.productId && m.id === rawItem.productId) ||
          (rawItem.id && m.id === rawItem.id) ||
          m.name.toLowerCase() === baseName.toLowerCase()
      );

      const unitPrice = Number(rawItem.unitPrice ?? rawItem.price) || 0;
      const lineTotal = unitPrice * qty;
      const unit = rawItem.unit || (variant ? inferUnitFromLabel(variant) : matched?.unit) || 'pcs';

      if (matched) {
        const availableQty = Number(matched.stockQuantity ?? 0);
        if (matched.isAvailable === false || availableQty <= 0) {
          return {
            ok: false,
            statusCode: 400,
            code: 'OUT_OF_STOCK',
            message: `${matched.name} is currently out of stock.`
          };
        }
        if (availableQty < qty) {
          return {
            ok: false,
            statusCode: 400,
            code: 'INSUFFICIENT_STOCK',
            message: `Insufficient stock for ${matched.name}: only ${availableQty} ${matched.unit || 'pcs'} available, you requested ${qty}.`
          };
        }
      }

      resolvedItems.push({
        productId: matched ? matched.id : (rawItem.productId || rawItem.id || ''),
        name: rawItem.name || matched?.name || 'Sweet Item',
        variant,
        unit,
        qty,
        unitPrice,
        price: unitPrice,
        lineTotal,
        img: rawItem.img || matched?.img || ''
      });
    }

    return { ok: true, resolvedItems };
  }

  async createAndConfirmOrder(orderData = {}) {
    const normalizedOrderUser = normalizeUserKey(orderData.userIdentifier) || '8763332962';
    const rawItemsList = Array.isArray(orderData.itemsList) ? orderData.itemsList : [];

    // 1. Validate Stock
    const stockCheck = await this.validateAndResolveOrderItems(rawItemsList);
    if (!stockCheck.ok) return stockCheck;
    const { resolvedItems } = stockCheck;

    // 2. Lookup user & build order via OrderFactory (validates Delivery address or Scheduled time BEFORE deducting stock!)
    const userDoc = storeState.isDbConnected
      ? await User.findOne({ identifier: normalizedOrderUser })
      : storeState.users.get(normalizedOrderUser);

    const factoryResult = await OrderFactory.buildOrder(orderData, resolvedItems, userDoc, normalizedOrderUser);
    if (!factoryResult.ok) return factoryResult;
    const newOrder = factoryResult.order;

    // 3. Atomic Stock Deduction with Rollback Safety
    const decremented = [];
    if (storeState.isDbConnected) {
      for (const item of resolvedItems) {
        if (!item.productId) continue;
        const updated = await MenuItem.findOneAndUpdate(
          { id: item.productId, isAvailable: true, stockQuantity: { $gte: item.qty } },
          { $inc: { stockQuantity: -item.qty, orderedQuantity: item.qty, totalSold: item.qty } },
          { new: true }
        );

        if (!updated) {
          for (const prev of decremented) {
            await MenuItem.findOneAndUpdate(
              { id: prev.productId },
              { $inc: { stockQuantity: prev.qty, orderedQuantity: -prev.qty, totalSold: -prev.qty }, $set: { isAvailable: true } }
            );
          }
          return {
            ok: false,
            statusCode: 400,
            code: 'INSUFFICIENT_STOCK',
            message: `Insufficient stock for ${item.name}. Please adjust quantity and try again.`
          };
        }

        let needsSave = false;
        if (updated.stockQuantity <= 0) {
          updated.isAvailable = false;
          needsSave = true;
        }
        if (item.variant && Array.isArray(updated.variants)) {
          const v = updated.variants.find((vr) => vr.label === item.variant);
          if (v) {
            v.stockQuantity = Math.max(0, (v.stockQuantity ?? 40) - item.qty);
            needsSave = true;
          }
        }
        if (needsSave) await updated.save();
        decremented.push(item);
      }
    } else {
      for (const item of resolvedItems) {
        if (!item.productId) continue;
        const memItem = storeState.menuItems.find((m) => m.id === item.productId);
        if (!memItem || !memItem.isAvailable || (memItem.stockQuantity ?? 0) < item.qty) {
          for (const prev of decremented) {
            const mPrev = storeState.menuItems.find((m) => m.id === prev.productId);
            if (mPrev) {
              mPrev.stockQuantity += prev.qty;
              mPrev.orderedQuantity = Math.max(0, (mPrev.orderedQuantity || 0) - prev.qty);
              mPrev.totalSold = Math.max(0, (mPrev.totalSold || 0) - prev.qty);
              mPrev.isAvailable = true;
            }
          }
          return { ok: false, statusCode: 400, code: 'INSUFFICIENT_STOCK', message: `Insufficient stock for ${item.name}.` };
        }
        memItem.stockQuantity = Math.max(0, (memItem.stockQuantity ?? 0) - item.qty);
        memItem.orderedQuantity = (memItem.orderedQuantity || 0) + item.qty;
        memItem.totalSold = (memItem.totalSold || 0) + item.qty;
        if (memItem.stockQuantity <= 0) memItem.isAvailable = false;
        if (item.variant && Array.isArray(memItem.variants)) {
          const v = memItem.variants.find((vr) => vr.label === item.variant);
          if (v) v.stockQuantity = Math.max(0, (v.stockQuantity ?? 40) - item.qty);
        }
        decremented.push(item);
      }
    }

    const earnedPoints = Math.max(1, Math.round(newOrder.grandTotal * 0.1));
    let savedOrder;

    if (storeState.isDbConnected) {
      savedOrder = await Order.create(newOrder);
      if (userDoc) {
        const walletDebit = Number(newOrder.paymentDetails?.walletAmountUsed || 0);
        if (walletDebit > 0) {
          userDoc.walletBalance = Math.max(0, (userDoc.walletBalance || 0) - walletDebit);
          userDoc.walletHistory.unshift({
            id: Date.now(),
            type: 'debit',
            title: `Paid for Order #${newOrder.id}`,
            amount: walletDebit,
            date: newOrder.date
          });
        }
        userDoc.rewardPoints = (userDoc.rewardPoints || 0) + earnedPoints;
        userDoc.rewardsHistory.unshift({
          id: Date.now() + 1,
          type: 'earned',
          title: `Order #${newOrder.id} Purchase Points`,
          points: earnedPoints,
          date: newOrder.date
        });
        await userDoc.save();
      }
    } else {
      savedOrder = newOrder;
      storeState.orders.unshift(newOrder);
      if (userDoc) {
        const walletDebit = Number(newOrder.paymentDetails?.walletAmountUsed || 0);
        if (walletDebit > 0) {
          userDoc.walletBalance = Math.max(0, (userDoc.walletBalance || 0) - walletDebit);
          userDoc.walletHistory.unshift({
            id: Date.now(),
            type: 'debit',
            title: `Paid for Order #${newOrder.id}`,
            amount: walletDebit,
            date: newOrder.date
          });
        }
        userDoc.rewardPoints = (userDoc.rewardPoints || 0) + earnedPoints;
        userDoc.rewardsHistory.unshift({
          id: Date.now() + 1,
          type: 'earned',
          title: `Order #${newOrder.id} Purchase Points`,
          points: earnedPoints,
          date: newOrder.date
        });
      }
    }

    // Clear persistent cart & dispatch notifications
    await CartService.clearCart(normalizedOrderUser);
    await NotificationService.notifyOrderConfirmed(savedOrder);

    const updatedMenu = storeState.isDbConnected
      ? await MenuItem.find({}).sort({ id: 1 })
      : storeState.menuItems;

    return {
      ok: true,
      statusCode: 201,
      message: 'Order placed & stock updated cleanly!',
      order: savedOrder,
      earnedPoints,
      updatedMenu
    };
  }

  async updateOrderStatus(id, { statusIndex, status }) {
    const statusMap = {
      0: 'Confirmed',
      1: 'Placed',
      2: 'Preparing',
      3: 'Out for Delivery',
      4: 'Delivered',
      [-1]: 'Cancelled'
    };

    const resolvedIdx = typeof statusIndex === 'number'
      ? statusIndex
      : Object.entries(statusMap).find(([, val]) => val.toLowerCase() === String(status || '').toLowerCase())?.[0];
    const numericIdx = resolvedIdx !== undefined ? Number(resolvedIdx) : 0;
    const newStatus = status || statusMap[numericIdx] || 'Confirmed';

    const applyUpdate = (ord) => {
      ord.statusIndex = numericIdx;
      ord.status = newStatus;
      if (ord.deliveryDetails) ord.deliveryDetails.deliveryStatus = newStatus;

      if (numericIdx === 4 || newStatus === 'Delivered') {
        const now = new Date();
        ord.deliveredAt = ord.deliveredAt || now;
        const eta = ord.estimatedDeliveryTime ? new Date(ord.estimatedDeliveryTime).getTime() : now.getTime();
        const diffMins = Math.round((new Date(ord.deliveredAt).getTime() - eta) / 60000);
        if (diffMins > 2) {
          ord.deliveryTimeliness = 'Delayed';
          ord.delayMinutes = diffMins;
        } else {
          ord.deliveryTimeliness = 'On Time';
          ord.delayMinutes = 0;
        }
        if (ord.paymentDetails && ord.paymentMethod === 'COD') {
          ord.paymentDetails.paymentStatus = 'Paid';
        }
      }
      return ord;
    };

    let updatedOrder = null;
    if (storeState.isDbConnected) {
      const ord = await Order.findOne({ id });
      if (!ord) return null;
      applyUpdate(ord);
      await ord.save();
      updatedOrder = ord;
    } else {
      const ord = storeState.orders.find((o) => o.id === id);
      if (!ord) return null;
      updatedOrder = applyUpdate(ord);
    }

    await NotificationService.notifyOrderStatusChange(updatedOrder);
    return updatedOrder;
  }

  async rateOrder(id, { rating, deliveryRating, feedback, tags }) {
    const cleanRating = Math.min(5, Math.max(1, Number(rating) || 5));
    const cleanDeliveryRating = Math.min(5, Math.max(1, Number(deliveryRating) || cleanRating));
    const cleanFeedback = String(feedback || '').trim();
    const cleanTags = Array.isArray(tags) ? tags : [];

    let order = null;
    if (storeState.isDbConnected) {
      order = await Order.findOneAndUpdate(
        { id },
        {
          rating: cleanRating,
          deliveryRating: cleanDeliveryRating,
          feedback: cleanFeedback,
          ratingTags: cleanTags,
          ratedAt: new Date()
        },
        { new: true }
      );
      if (!order) return null;

      const productIds = (order.itemsList || []).map((i) => i.productId).filter(Boolean);
      await Rating.findOneAndUpdate(
        { orderId: id },
        {
          orderId: id,
          outletId: order.outletId || PRIMARY_OUTLET.id,
          userIdentifier: order.userIdentifier || '8763332962',
          customerName: order.customerName || 'Customer',
          items: order.items || '',
          productIds,
          rating: cleanRating,
          deliveryRating: cleanDeliveryRating,
          feedback: cleanFeedback,
          tags: cleanTags
        },
        { upsert: true, new: true }
      );
    } else {
      order = storeState.orders.find((o) => o.id === id);
      if (!order) return null;
      order.rating = cleanRating;
      order.deliveryRating = cleanDeliveryRating;
      order.feedback = cleanFeedback;
      order.ratingTags = cleanTags;
      order.ratedAt = new Date();

      const existingIdx = storeState.ratings.findIndex((r) => r.orderId === id);
      const ratingRecord = {
        orderId: id,
        outletId: order.outletId || PRIMARY_OUTLET.id,
        userIdentifier: order.userIdentifier || '8763332962',
        customerName: order.customerName || 'Customer',
        items: order.items || '',
        rating: cleanRating,
        deliveryRating: cleanDeliveryRating,
        feedback: cleanFeedback,
        tags: cleanTags,
        createdAt: new Date()
      };
      if (existingIdx >= 0) storeState.ratings[existingIdx] = ratingRecord;
      else storeState.ratings.unshift(ratingRecord);
    }

    return order;
  }

  async getRecommendations(userIdentifier = '', outletId = PRIMARY_OUTLET.id) {
    const normUser = normalizeUserKey(userIdentifier);
    const catalog = storeState.isDbConnected
      ? await MenuItem.find({ isAvailable: true, stockQuantity: { $gt: 0 } }).lean()
      : storeState.menuItems.filter((m) => m.isAvailable !== false && (m.stockQuantity ?? 0) > 0);

    const userOrders = normUser
      ? (storeState.isDbConnected
          ? await Order.find({ userIdentifier: normUser, statusIndex: { $ne: -1 } }).sort({ createdAt: -1 }).limit(15).lean()
          : storeState.orders.filter((o) => normalizeUserKey(o.userIdentifier) === normUser && o.statusIndex !== -1))
      : [];

    const orderedItemCounts = new Map();
    const preferredCategories = new Map();

    for (const ord of userOrders) {
      for (const it of ord.itemsList || []) {
        if (it.productId) {
          orderedItemCounts.set(it.productId, (orderedItemCounts.get(it.productId) || 0) + (it.qty || 1));
          const catItem = catalog.find((c) => c.id === it.productId);
          if (catItem) {
            preferredCategories.set(catItem.category, (preferredCategories.get(catItem.category) || 0) + 1);
          }
        }
      }
    }

    const scored = catalog.map((item) => {
      const popularity = Number(item.orderedQuantity ?? item.totalSold ?? 0);
      const historyBoost = (orderedItemCounts.get(item.id) || 0) * 6;
      const categoryBoost = (preferredCategories.get(item.category) || 0) * 3;
      const ratingScore = (Number(item.rating) || 4.7) * 2;
      const outletBoost = !outletId || item.outletId === outletId ? 2 : 0;
      const reason = historyBoost > 0
        ? 'Ordered Before'
        : categoryBoost > 0
          ? `Matches Your ${item.category === 'sweets' ? 'Sweets' : 'Snacks'} Taste`
          : popularity > 0
            ? 'Customer Favorite'
            : 'Chef Special';

      return {
        ...item,
        recommendationReason: reason,
        _recScore: popularity * 4 + historyBoost + categoryBoost + ratingScore + outletBoost
      };
    });

    scored.sort((a, b) => b._recScore - a._recScore);
    return scored.slice(0, 6).map(({ _recScore, ...rest }) => rest);
  }
}

module.exports = new OrderManager();
