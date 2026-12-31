const Outlet = require('../models/Outlet');
const { storeState } = require('../config/db');
const { fuzzyFilter } = require('../utils/fuzzySearch');
const { PRIMARY_OUTLET } = require('../utils/seedData');

class OutletManager {
  async getAllOutlets(query = '') {
    const outlets = storeState.isDbConnected
      ? await Outlet.find({}).sort({ isPrimary: -1, createdAt: 1 }).lean()
      : [...storeState.outlets];

    const list = outlets.length > 0 ? outlets : [PRIMARY_OUTLET];
    if (!query || !String(query).trim()) {
      return list;
    }

    return fuzzyFilter(list, query, (o) => [
      o.name,
      o.area,
      o.address,
      o.city,
      o.state,
      o.pin,
      ...(Array.isArray(o.tags) ? o.tags : [])
    ]);
  }

  async getOutletById(outletId) {
    const cleanId = outletId || PRIMARY_OUTLET.id;
    if (storeState.isDbConnected) {
      const found = await Outlet.findOne({ id: cleanId }).lean();
      if (found) return found;
      const primary = await Outlet.findOne({ isPrimary: true }).lean();
      return primary || PRIMARY_OUTLET;
    }
    return (
      storeState.outlets.find((o) => o.id === cleanId) ||
      storeState.outlets.find((o) => o.isPrimary) ||
      PRIMARY_OUTLET
    );
  }

  async getDefaultOutlet() {
    const all = await this.getAllOutlets();
    return all.find((o) => o.isPrimary) || all[0] || PRIMARY_OUTLET;
  }

  async createOutlet(payload = {}) {
    const name = String(payload.name || '').trim();
    const address = String(payload.address || '').trim();
    if (!name || !address) {
      return { ok: false, statusCode: 400, message: 'Outlet name and full address are required.' };
    }

    const id = `outlet-${Date.now().toString().slice(-5)}`;
    const newOutlet = {
      id,
      name,
      area: String(payload.area || payload.city || 'Puri').trim(),
      address,
      city: String(payload.city || 'Puri').trim(),
      state: String(payload.state || 'Odisha').trim(),
      pin: String(payload.pin || '752110').trim(),
      phone: String(payload.phone || '+91 8763332962').trim(),
      email: String(payload.email || 'noreply@sahoosweets.in').trim(),
      upiId: String(payload.upiId || process.env.MERCHANT_UPI_ID || 'paytmqr5o31tt@ptys').trim(),
      isOpen: payload.isOpen !== false,
      isPrimary: false,
      openTime: String(payload.openTime || '06:30 AM'),
      closeTime: String(payload.closeTime || '10:30 PM'),
      deliveryRadiusKm: Number(payload.deliveryRadiusKm) || 12,
      tags: Array.isArray(payload.tags) && payload.tags.length > 0
        ? payload.tags
        : [name.toLowerCase(), String(payload.area || '').toLowerCase(), String(payload.city || 'puri').toLowerCase()].filter(Boolean)
    };

    if (storeState.isDbConnected) {
      const created = await Outlet.create(newOutlet);
      return { ok: true, outlet: created };
    }

    storeState.outlets.push(newOutlet);
    return { ok: true, outlet: newOutlet };
  }
}

module.exports = new OutletManager();
