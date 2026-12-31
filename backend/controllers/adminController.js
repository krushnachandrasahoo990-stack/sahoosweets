const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Rating = require('../models/Rating');
const Outlet = require('../models/Outlet');
const { storeState } = require('../config/db');

async function getSalesAnalytics(req, res) {
  try {
    const orders = storeState.isDbConnected
      ? await Order.find({}).sort({ createdAt: -1 }).lean()
      : storeState.orders;
    const menuItems = storeState.isDbConnected
      ? await MenuItem.find({}).sort({ id: 1 }).lean()
      : storeState.menuItems;
    const ratings = storeState.isDbConnected
      ? await Rating.find({}).sort({ createdAt: -1 }).lean()
      : storeState.ratings;
    const outlets = storeState.isDbConnected
      ? await Outlet.find({}).lean()
      : storeState.outlets;

    const nonCancelled = orders.filter((o) => o.statusIndex !== -1 && o.status !== 'Cancelled');
    const totalRevenue = nonCancelled.reduce((sum, o) => sum + (Number(o.grandTotal ?? o.total) || 0), 0);
    const activeOrders = orders.filter((o) => o.statusIndex >= 0 && o.statusIndex < 4).length;
    const deliveredOrdersList = orders.filter((o) => o.statusIndex === 4 || o.status === 'Delivered');
    const cancelledOrders = orders.filter((o) => o.statusIndex === -1 || o.status === 'Cancelled').length;
    const totalUnitsSold = nonCancelled.reduce(
      (sum, o) => sum + (Array.isArray(o.itemsList) ? o.itemsList.reduce((s, it) => s + (Number(it.qty) || 0), 0) : 0),
      0
    );

    const lowStockItems = menuItems.filter(
      (m) => !m.isAvailable || (m.stockQuantity ?? 0) <= (m.lowStockThreshold ?? 10)
    );

    const onTimeDeliveries = deliveredOrdersList.filter((o) => o.deliveryTimeliness !== 'Delayed').length;
    const delayedDeliveries = deliveredOrdersList.filter((o) => o.deliveryTimeliness === 'Delayed').length;

    const combinedRatings = ratings.length > 0
      ? ratings
      : orders
          .filter((o) => typeof o.rating === 'number' && o.rating > 0)
          .map((o) => ({
            orderId: o.id,
            outletId: o.outletId || 'outlet-1',
            customerName: o.customerName || 'Customer',
            items: o.items || '',
            rating: o.rating,
            deliveryRating: o.deliveryRating || o.rating,
            feedback: o.feedback || '',
            tags: o.ratingTags || [],
            createdAt: o.ratedAt || o.updatedAt || new Date()
          }));

    const averageRating = combinedRatings.length > 0
      ? Number((combinedRatings.reduce((s, r) => s + Number(r.rating || 0), 0) / combinedRatings.length).toFixed(2))
      : 5.0;

    return res.json({
      success: true,
      orders,
      outlets,
      lowStockItems,
      ratings: combinedRatings,
      summary: {
        totalRevenue,
        totalOrders: orders.length,
        activeOrders,
        deliveredOrders: deliveredOrdersList.length,
        cancelledOrders,
        totalUnitsSold,
        lowStockCount: lowStockItems.length,
        onTimeDeliveries,
        delayedDeliveries,
        averageRating,
        totalRatings: combinedRatings.length
      }
    });
  } catch (err) {
    console.error('[Admin Sales Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load sales report.' });
  }
}

async function getAllRatings(req, res) {
  try {
    const ratings = storeState.isDbConnected
      ? await Rating.find({}).sort({ createdAt: -1 }).lean()
      : storeState.ratings;
    const averageRating = ratings.length > 0
      ? Number((ratings.reduce((s, r) => s + Number(r.rating || 0), 0) / ratings.length).toFixed(2))
      : 5.0;
    return res.json({ success: true, ratings, averageRating, totalRatings: ratings.length });
  } catch (err) {
    console.error('[Admin Ratings Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load ratings.' });
  }
}

module.exports = {
  getSalesAnalytics,
  getAllRatings
};
