const User = require('../models/User');
const NotificationService = require('../services/NotificationService');
const { storeState } = require('../config/db');
const { normalizeUserKey } = require('../utils/authUtils');

async function getProfile(req, res) {
  try {
    const { identifier } = req.query;
    if (!identifier) return res.status(400).json({ success: false, message: 'Identifier required' });

    const norm = normalizeUserKey(identifier);
    let user = null;

    if (storeState.isDbConnected) {
      user = await User.findOne({ identifier: norm }).select('-password');
      if (!user) {
        const created = await User.create({
          identifier: norm,
          name: norm.includes('@') ? norm.split('@')[0] : 'Sahoo Customer',
          phone: norm.includes('@') ? '' : norm,
          email: norm.includes('@') ? norm : ''
        });
        user = await User.findById(created._id).select('-password');
      }
    } else {
      const memUser = storeState.users.get(norm);
      if (!memUser) {
        user = {
          identifier: norm,
          name: 'Sahoo Customer',
          phone: norm.includes('@') ? '' : norm,
          email: norm.includes('@') ? norm : '',
          role: 'customer',
          walletBalance: 250,
          rewardPoints: 350,
          addresses: [
            { id: 1, name: 'Krushna Chandra Sahoo', phone: '8763332962', address: 'Nagapur, Near Punjab National Bank', city: 'Gop, Puri', state: 'Odisha', pin: '752110', isDefault: true }
          ],
          walletHistory: [],
          rewardsHistory: [],
          refunds: []
        };
        storeState.users.set(norm, user);
      } else {
        const { password, ...safe } = memUser;
        user = safe;
      }
    }

    return res.json({ success: true, profile: user });
  } catch (err) {
    console.error('[Profile API Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load profile' });
  }
}

async function updateProfile(req, res) {
  try {
    const { identifier, name, phone, email, addresses } = req.body || {};
    if (!identifier) return res.status(400).json({ success: false, message: 'Identifier required' });
    const norm = normalizeUserKey(identifier);

    if (storeState.isDbConnected) {
      const user = await User.findOne({ identifier: norm });
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      if (name) user.name = name;
      if (phone) user.phone = phone;
      if (email) user.email = email;
      if (addresses) user.addresses = addresses;
      await user.save();
      const safeUser = await User.findById(user._id).select('-password');
      return res.json({ success: true, profile: safeUser });
    }

    const user = storeState.users.get(norm);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (email) user.email = email;
    if (addresses) user.addresses = addresses;
    const { password, ...safe } = user;
    return res.json({ success: true, profile: safe });
  } catch (err) {
    console.error('[Update Profile Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to update profile' });
  }
}

async function convertRewards(req, res) {
  try {
    const { identifier, points } = req.body || {};
    const numPoints = parseInt(points, 10);
    if (!identifier || !numPoints || numPoints <= 0) {
      return res.status(400).json({ success: false, message: 'Valid identifier and points required' });
    }

    const norm = normalizeUserKey(identifier);
    const dateStr = new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

    if (storeState.isDbConnected) {
      const user = await User.findOne({ identifier: norm });
      if (!user || user.rewardPoints < numPoints) {
        return res.status(400).json({ success: false, message: 'Insufficient reward points to convert' });
      }
      user.rewardPoints -= numPoints;
      user.walletBalance = (user.walletBalance || 0) + numPoints;
      user.rewardsHistory.unshift({ id: Date.now(), type: 'converted', title: 'Converted to Sahoo Money', points: -numPoints, date: dateStr });
      user.walletHistory.unshift({ id: Date.now() + 1, type: 'credit', title: 'Converted from Partner Rewards', amount: numPoints, date: dateStr });
      await user.save();
      return res.json({
        success: true,
        message: `Successfully converted ${numPoints} points to ₹${numPoints} Sahoo Money!`,
        walletBalance: user.walletBalance,
        rewardPoints: user.rewardPoints
      });
    }

    const user = storeState.users.get(norm);
    if (!user || user.rewardPoints < numPoints) {
      return res.status(400).json({ success: false, message: 'Insufficient reward points to convert' });
    }
    user.rewardPoints -= numPoints;
    user.walletBalance = (user.walletBalance || 0) + numPoints;
    user.rewardsHistory.unshift({ id: Date.now(), type: 'converted', title: 'Converted to Sahoo Money', points: -numPoints, date: dateStr });
    user.walletHistory.unshift({ id: Date.now() + 1, type: 'credit', title: 'Converted from Partner Rewards', amount: numPoints, date: dateStr });
    return res.json({
      success: true,
      message: `Successfully converted ${numPoints} points to ₹${numPoints} Sahoo Money!`,
      walletBalance: user.walletBalance,
      rewardPoints: user.rewardPoints
    });
  } catch (err) {
    console.error('[Convert Rewards Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to convert reward points' });
  }
}

async function rechargeWallet(req, res) {
  try {
    const { identifier, amount } = req.body || {};
    const numAmount = parseFloat(amount);
    if (!identifier || !numAmount || numAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid identifier and amount required' });
    }
    const norm = normalizeUserKey(identifier);
    const dateStr = new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

    if (storeState.isDbConnected) {
      const user = await User.findOne({ identifier: norm });
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      user.walletBalance = (user.walletBalance || 0) + numAmount;
      user.walletHistory.unshift({ id: Date.now(), type: 'credit', title: 'Recharged via UPI', amount: numAmount, date: dateStr });
      await user.save();
      return res.json({ success: true, walletBalance: user.walletBalance });
    }

    const user = storeState.users.get(norm);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.walletBalance = (user.walletBalance || 0) + numAmount;
    user.walletHistory.unshift({ id: Date.now(), type: 'credit', title: 'Recharged via UPI', amount: numAmount, date: dateStr });
    return res.json({ success: true, walletBalance: user.walletBalance });
  } catch (err) {
    console.error('[Recharge Wallet Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to recharge wallet' });
  }
}

async function getNotifications(req, res) {
  try {
    const identifier = req.query.identifier || '8763332962';
    const notifications = await NotificationService.getNotificationsForUser(identifier);
    return res.json({ success: true, notifications });
  } catch (err) {
    console.error('[Get Notifications Error]:', err);
    return res.json({ success: true, notifications: [] });
  }
}

async function markNotificationRead(req, res) {
  try {
    const updated = await NotificationService.markAsRead(req.params.id);
    return res.json({ success: true, notification: updated });
  } catch (err) {
    console.error('[Read Notification Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to mark notification read.' });
  }
}

module.exports = {
  getProfile,
  updateProfile,
  convertRewards,
  rechargeWallet,
  getNotifications,
  markNotificationRead
};
