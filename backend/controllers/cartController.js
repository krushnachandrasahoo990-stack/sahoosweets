const CartService = require('../services/CartService');

async function getCart(req, res) {
  try {
    const userIdentifier = req.query.userIdentifier || req.body?.userIdentifier || '8763332962';
    const cart = await CartService.getCart(userIdentifier);
    return res.json({ success: true, cart });
  } catch (err) {
    console.error('[Get Cart Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch cart.' });
  }
}

async function addItem(req, res) {
  try {
    const { userIdentifier = '8763332962', outletId, item } = req.body || {};
    const result = await CartService.addItem(userIdentifier, outletId, item);
    if (!result.ok) return res.status(400).json({ success: false, message: result.message });
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Add Cart Item Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to add item to cart.' });
  }
}

async function removeItem(req, res) {
  try {
    const { userIdentifier = '8763332962', itemName, delta = -1 } = req.body || {};
    const result = await CartService.removeItem(userIdentifier, itemName, delta);
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Remove Cart Item Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update cart.' });
  }
}

async function clearCart(req, res) {
  try {
    const { userIdentifier = '8763332962' } = req.body || {};
    const result = await CartService.clearCart(userIdentifier);
    return res.json({ success: true, cart: result });
  } catch (err) {
    console.error('[Clear Cart Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to clear cart.' });
  }
}

module.exports = {
  getCart,
  addItem,
  removeItem,
  clearCart
};
