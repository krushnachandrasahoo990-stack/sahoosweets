const Cart = require('../models/Cart');
const { storeState } = require('../config/db');
const { normalizeUserKey } = require('../utils/authUtils');
const { PRIMARY_OUTLET } = require('../utils/seedData');

class CartService {
  async getCart(userIdentifier) {
    const key = normalizeUserKey(userIdentifier) || '8763332962';
    if (storeState.isDbConnected) {
      let cart = await Cart.findOne({ userIdentifier: key });
      if (!cart) {
        cart = await Cart.create({ userIdentifier: key, outletId: PRIMARY_OUTLET.id, items: [] });
      }
      return {
        userIdentifier: cart.userIdentifier,
        outletId: cart.outletId,
        items: cart.items || [],
        isEmpty: this.isEmpty(cart.items),
        totalCost: this.getTotalCost(cart.items)
      };
    }

    let memCart = storeState.carts.get(key);
    if (!memCart) {
      memCart = { userIdentifier: key, outletId: PRIMARY_OUTLET.id, items: [] };
      storeState.carts.set(key, memCart);
    }
    return {
      ...memCart,
      isEmpty: this.isEmpty(memCart.items),
      totalCost: this.getTotalCost(memCart.items)
    };
  }

  isEmpty(items = []) {
    return !Array.isArray(items) || items.length === 0;
  }

  getTotalCost(items = []) {
    if (!Array.isArray(items)) return 0;
    return items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 0), 0);
  }

  async addItem(userIdentifier, outletId, itemPayload) {
    const key = normalizeUserKey(userIdentifier) || '8763332962';
    const targetOutletId = outletId || PRIMARY_OUTLET.id;
    const itemName = String(itemPayload?.name || '').trim();
    if (!itemName) {
      return { ok: false, message: 'Cart item name is required.' };
    }

    const qtyDelta = Math.max(1, parseInt(itemPayload.qty, 10) || 1);
    const price = Math.max(0, Number(itemPayload.price) || 0);

    const applyUpdate = (cart) => {
      // Enforce single-outlet cart consistency (Zomato LLD Cart rule)
      let switchedOutlet = false;
      if (cart.outletId && cart.outletId !== targetOutletId && cart.items.length > 0) {
        cart.items = [];
        switchedOutlet = true;
      }
      cart.outletId = targetOutletId;

      const idx = cart.items.findIndex((i) => i.name === itemName);
      if (idx >= 0) {
        cart.items[idx].qty += qtyDelta;
      } else {
        cart.items.push({
          productId: itemPayload.productId || itemPayload.id || '',
          name: itemName,
          variant: itemPayload.variant || '',
          unit: itemPayload.unit || 'pcs',
          price,
          qty: qtyDelta,
          img: itemPayload.img || ''
        });
      }
      return switchedOutlet;
    };

    if (storeState.isDbConnected) {
      let cart = await Cart.findOne({ userIdentifier: key });
      if (!cart) cart = new Cart({ userIdentifier: key, outletId: targetOutletId, items: [] });
      const switchedOutlet = applyUpdate(cart);
      await cart.save();
      return {
        ok: true,
        switchedOutlet,
        cart: {
          userIdentifier: cart.userIdentifier,
          outletId: cart.outletId,
          items: cart.items,
          isEmpty: this.isEmpty(cart.items),
          totalCost: this.getTotalCost(cart.items)
        }
      };
    }

    const memCart = storeState.carts.get(key) || { userIdentifier: key, outletId: targetOutletId, items: [] };
    const switchedOutlet = applyUpdate(memCart);
    storeState.carts.set(key, memCart);
    return {
      ok: true,
      switchedOutlet,
      cart: {
        ...memCart,
        isEmpty: this.isEmpty(memCart.items),
        totalCost: this.getTotalCost(memCart.items)
      }
    };
  }

  async removeItem(userIdentifier, itemName, delta = -1) {
    const key = normalizeUserKey(userIdentifier) || '8763332962';
    const applyRemove = (cart) => {
      if (!delta || delta <= -999) {
        cart.items = cart.items.filter((i) => i.name !== itemName);
        return;
      }
      cart.items = cart.items
        .map((i) => (i.name === itemName ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0);
    };

    if (storeState.isDbConnected) {
      const cart = await Cart.findOne({ userIdentifier: key });
      if (!cart) return { ok: true, cart: { userIdentifier: key, outletId: PRIMARY_OUTLET.id, items: [], isEmpty: true, totalCost: 0 } };
      applyRemove(cart);
      await cart.save();
      return {
        ok: true,
        cart: {
          userIdentifier: cart.userIdentifier,
          outletId: cart.outletId,
          items: cart.items,
          isEmpty: this.isEmpty(cart.items),
          totalCost: this.getTotalCost(cart.items)
        }
      };
    }

    const memCart = storeState.carts.get(key) || { userIdentifier: key, outletId: PRIMARY_OUTLET.id, items: [] };
    applyRemove(memCart);
    storeState.carts.set(key, memCart);
    return {
      ok: true,
      cart: {
        ...memCart,
        isEmpty: this.isEmpty(memCart.items),
        totalCost: this.getTotalCost(memCart.items)
      }
    };
  }

  async clearCart(userIdentifier) {
    const key = normalizeUserKey(userIdentifier) || '8763332962';
    if (storeState.isDbConnected) {
      await Cart.findOneAndUpdate(
        { userIdentifier: key },
        { $set: { items: [] } },
        { upsert: true }
      );
    } else {
      const memCart = storeState.carts.get(key) || { userIdentifier: key, outletId: PRIMARY_OUTLET.id, items: [] };
      memCart.items = [];
      storeState.carts.set(key, memCart);
    }
    return { ok: true, items: [], isEmpty: true, totalCost: 0 };
  }
}

module.exports = new CartService();
