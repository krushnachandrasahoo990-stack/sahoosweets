const MenuItem = require('../models/MenuItem');
const OrderManager = require('../services/OrderManager');
const { storeState } = require('../config/db');
const { fuzzyFilter } = require('../utils/fuzzySearch');
const { inferUnitFromLabel, PRIMARY_OUTLET } = require('../utils/seedData');

async function getMenu(req, res) {
  try {
    const { q = '', outletId = '' } = req.query;
    let items = storeState.isDbConnected
      ? await MenuItem.find().sort({ id: 1 }).lean()
      : [...storeState.menuItems];

    if (outletId) {
      const outletScoped = items.filter((it) => !it.outletId || it.outletId === outletId);
      if (outletScoped.length > 0) items = outletScoped;
    }

    if (q && String(q).trim()) {
      items = fuzzyFilter(items, q, (m) => [
        m.name,
        m.category,
        m.badge,
        m.desc,
        ...(Array.isArray(m.tags) ? m.tags : [])
      ]);
    }

    return res.json({ success: true, menu: items });
  } catch (err) {
    console.error('[Menu API Error]:', err);
    return res.json({ success: true, menu: storeState.menuItems });
  }
}

async function getRecommendations(req, res) {
  try {
    const { userIdentifier = '', outletId = PRIMARY_OUTLET.id } = req.query;
    const recommendations = await OrderManager.getRecommendations(userIdentifier, outletId);
    return res.json({ success: true, recommendations });
  } catch (err) {
    console.error('[Recommendations Error]:', err);
    return res.json({ success: true, recommendations: storeState.menuItems.slice(0, 6) });
  }
}

async function createMenuItem(req, res) {
  try {
    const { name, category, badge, desc, img, price, variantLabel, variants, stockQuantity, unit, lowStockThreshold, outletId, tags } = req.body || {};
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Item name is required.' });
    }
    const validCat = category === 'breakfast' ? 'breakfast' : 'sweets';
    const itemId = `${validCat === 'sweets' ? 'sw' : 'bf'}-${Date.now().toString().slice(-5)}`;
    const qty = Number.isFinite(Number(stockQuantity)) ? Math.max(0, Number(stockQuantity)) : 50;
    const itemUnit = (unit || 'pcs').trim();
    const parsedVariants = Array.isArray(variants) && variants.length > 0
      ? variants.map((v) => ({
          label: v.label || 'Standard',
          price: Number(v.price) || 10,
          stockQuantity: Number.isFinite(Number(v.stockQuantity)) ? Math.max(0, Number(v.stockQuantity)) : qty,
          unit: v.unit || inferUnitFromLabel(v.label || itemUnit)
        }))
      : [{
          label: variantLabel || (itemUnit === 'kg' ? '1 Kg' : itemUnit === 'plate' ? '1 Plate' : '1 Pc'),
          price: Math.max(1, Number(price) || 20),
          stockQuantity: qty,
          unit: itemUnit
        }];

    const itemPayload = {
      id: itemId,
      outletId: outletId || PRIMARY_OUTLET.id,
      name: name.trim(),
      category: validCat,
      badge: (badge || 'FRESH').trim(),
      rating: 4.9,
      reviewsCount: 1,
      reviews: 'New',
      desc: (desc || 'Freshly prepared at Sahoo Sweets, Nagapur, Gop, Puri.').trim(),
      tags: Array.isArray(tags) ? tags : [name.trim().toLowerCase(), validCat],
      img: (img || 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&auto=format&fit=crop&q=80').trim(),
      variants: parsedVariants,
      stockQuantity: qty,
      unit: itemUnit,
      lowStockThreshold: Number.isFinite(Number(lowStockThreshold)) ? Math.max(0, Number(lowStockThreshold)) : 10,
      orderedQuantity: 0,
      totalSold: 0,
      isAvailable: qty > 0
    };

    if (storeState.isDbConnected) {
      const created = await MenuItem.create(itemPayload);
      return res.status(201).json({ success: true, item: created, message: `${created.name} added to inventory.` });
    }

    storeState.menuItems.push(itemPayload);
    return res.status(201).json({ success: true, item: itemPayload, message: `${itemPayload.name} added to inventory.` });
  } catch (err) {
    console.error('[Create Menu Item Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to add menu item.' });
  }
}

async function updateStock(req, res) {
  try {
    const { id } = req.params;
    const { stockQuantity, unit, lowStockThreshold, isAvailable, variants } = req.body || {};

    const applyUpdate = (item) => {
      if (stockQuantity !== undefined) {
        item.stockQuantity = Math.max(0, Number(stockQuantity) || 0);
        if (item.stockQuantity === 0 && isAvailable === undefined) item.isAvailable = false;
        if (item.stockQuantity > 0 && isAvailable === undefined) item.isAvailable = true;
      }
      if (unit !== undefined && String(unit).trim()) item.unit = String(unit).trim();
      if (lowStockThreshold !== undefined) item.lowStockThreshold = Math.max(0, Number(lowStockThreshold) || 0);
      if (typeof isAvailable === 'boolean') item.isAvailable = isAvailable;
      if (Array.isArray(variants)) item.variants = variants;
      return item;
    };

    if (storeState.isDbConnected) {
      const item = await MenuItem.findOne({ id });
      if (!item) return res.status(404).json({ success: false, message: 'Menu item not found.' });
      applyUpdate(item);
      await item.save();
      return res.json({ success: true, item, message: `Updated stock for ${item.name}.` });
    }

    const item = storeState.menuItems.find((i) => i.id === id);
    if (!item) return res.status(404).json({ success: false, message: 'Menu item not found.' });
    applyUpdate(item);
    return res.json({ success: true, item, message: `Updated stock for ${item.name}.` });
  } catch (err) {
    console.error('[Update Stock Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update stock details.' });
  }
}

async function toggleStock(req, res) {
  try {
    const { id } = req.params;
    if (storeState.isDbConnected) {
      const item = await MenuItem.findOne({ id });
      if (!item) return res.status(404).json({ success: false, message: 'Item not found.' });
      item.isAvailable = !item.isAvailable;
      if (item.isAvailable && (item.stockQuantity === undefined || item.stockQuantity <= 0)) item.stockQuantity = 25;
      await item.save();
      return res.json({ success: true, id, isAvailable: item.isAvailable, item });
    }

    const item = storeState.menuItems.find((i) => i.id === id);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found.' });
    item.isAvailable = !item.isAvailable;
    if (item.isAvailable && (item.stockQuantity === undefined || item.stockQuantity <= 0)) item.stockQuantity = 25;
    return res.json({ success: true, id, isAvailable: item.isAvailable, item });
  } catch (err) {
    console.error('[Toggle Stock Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update item availability' });
  }
}

module.exports = {
  getMenu,
  getRecommendations,
  createMenuItem,
  updateStock,
  toggleStock
};
