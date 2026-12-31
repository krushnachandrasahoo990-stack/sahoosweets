const crypto = require('crypto');
const User = require('../models/User');
const OtpSession = require('../models/OtpSession');
const AuthSession = require('../models/AuthSession');
const NotificationService = require('../services/NotificationService');
const { storeState } = require('../config/db');
const {
  ADMIN_ACCESS_PIN,
  hashPassword,
  verifyPassword,
  signAuthToken,
  verifyAuthToken,
  parseAndValidateIdentifier,
  normalizeUserKey,
  isRateLimited
} = require('../utils/authUtils');

async function createPersistentSession(user, role) {
  const token = signAuthToken({
    userId: user._id ? String(user._id) : undefined,
    identifier: user.identifier,
    role
  });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (storeState.isDbConnected) {
    try {
      await AuthSession.create({
        token,
        userId: user._id || undefined,
        identifier: user.identifier,
        role,
        expiresAt
      });
    } catch (err) {
      console.warn('[AuthSession Warning]:', err.message);
    }
  } else {
    storeState.sessions.set(token, {
      identifier: user.identifier,
      role,
      expiresAt: expiresAt.getTime()
    });
  }
  return token;
}

async function requireAdmin(req, res, next) {
  try {
    const adminPinHeader = req.headers['x-admin-pin'] || req.headers['admin-pin'];
    if (adminPinHeader && String(adminPinHeader).trim() === ADMIN_ACCESS_PIN) {
      req.auth = { role: 'admin', identifier: 'admin-pin' };
      return next();
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_AUTH_REQUIRED',
        message: 'Admin authorization required for this action.'
      });
    }

    const decoded = verifyAuthToken(token);
    if (!decoded || decoded.role !== 'admin') {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_FORBIDDEN',
        message: 'Access denied. Only authorized Admin accounts can perform this operation.'
      });
    }

    req.auth = decoded;
    return next();
  } catch {
    return res.status(403).json({ success: false, message: 'Admin authorization failed.' });
  }
}

async function findUserByIdentifier(normalized) {
  if (storeState.isDbConnected) {
    return await User.findOne({ identifier: normalized });
  }
  return storeState.users.get(normalized) || null;
}

async function sendOtp(req, res) {
  try {
    const { identifier, type, role, adminPin, name, password, email, phone } = req.body || {};

    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid Email Address or 10-digit Indian Mobile Number!'
      });
    }

    const parsed = parseAndValidateIdentifier(identifier);
    if (!parsed) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input. Please enter a valid 10-digit Indian Mobile Number (+91) or Email Address.'
      });
    }

    const { type: identifierType, normalized, display } = parsed;
    const requestedRole = role === 'admin' ? 'admin' : 'customer';

    if (type === 'Registration') {
      const existingUser = await findUserByIdentifier(normalized);
      if (existingUser) {
        return res.status(409).json({
          success: false,
          code: 'ACCOUNT_ALREADY_EXISTS',
          message: 'An account with this email/phone already exists. Please sign in instead.'
        });
      }
    } else if (password && String(password).trim()) {
      // Optional password verification if user provided a password during OTP Login
      const existingUser = await findUserByIdentifier(normalized);
      if (existingUser && existingUser.password && !verifyPassword(String(password), existingUser.password)) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_CREDENTIALS',
          message: 'Incorrect password for this account. Clear the password box to log in via Email OTP, or enter the correct password.'
        });
      }
    }

    if (requestedRole === 'admin') {
      if (!adminPin || String(adminPin).trim() !== ADMIN_ACCESS_PIN) {
        return res.status(403).json({
          success: false,
          message: 'Invalid Admin Access PIN! Authorized owner PIN required (Default PIN: 9900).'
        });
      }
    }

    if (isRateLimited(normalized)) {
      return res.status(429).json({
        success: false,
        message: 'Rate limit exceeded. Too many OTP requests. Please try again after 10 minutes.'
      });
    }

    const now = Date.now();
    const existingSession = storeState.isDbConnected
      ? await OtpSession.findOne({ identifier: normalized }).sort({ createdAt: -1 })
      : storeState.otps.get(normalized);

    if (existingSession && existingSession.lastSentAt) {
      const lastSentTime = new Date(existingSession.lastSentAt).getTime();
      if (now - lastSentTime < 60000 && now < new Date(existingSession.expiresAt).getTime()) {
        const remainingSecs = Math.ceil((60000 - (now - lastSentTime)) / 1000);
        return res.status(429).json({
          success: false,
          message: `Please wait ${remainingSecs}s before requesting a new OTP code.`,
          cooldown: remainingSecs
        });
      }
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(now + 5 * 60 * 1000);

    const deliveryResult = identifierType === 'email'
      ? await NotificationService.sendEmailOtp(normalized, otp, type || 'Login')
      : await NotificationService.sendSmsOtp(normalized, otp);

    if (!deliveryResult || !deliveryResult.success) {
      return res.status(400).json({
        success: false,
        code: deliveryResult?.code || 'DELIVERY_FAILED',
        canSwitchToEmail: deliveryResult?.canSwitchToEmail || identifierType === 'phone',
        message: deliveryResult?.message || 'Failed to dispatch OTP. Please switch to Email OTP.'
      });
    }

    const sessionPayload = {
      identifier: normalized,
      otp,
      expiresAt,
      attempts: 0,
      role: requestedRole,
      type: type || 'Login',
      name: name || '',
      phone: phone || '',
      email: email || '',
      password: password || '',
      lastSentAt: new Date(now),
      createdAt: new Date(now)
    };

    if (storeState.isDbConnected) {
      await OtpSession.deleteMany({ identifier: normalized });
      await OtpSession.create(sessionPayload);
    } else {
      storeState.otps.set(normalized, { ...sessionPayload, expiresAt: expiresAt.getTime() });
    }

    // ZERO EXPOSURE: OTP is NEVER returned in JSON
    return res.status(200).json({
      success: true,
      message: deliveryResult.message,
      target: display,
      identifierType,
      expiresIn: 300,
      cooldown: 60,
      provider: deliveryResult.provider || 'default'
    });
  } catch (error) {
    console.error('[Send OTP Server Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to dispatch OTP. Please check your network and try again.'
    });
  }
}

async function register(req, res) {
  try {
    const { name, email, phone, identifier, password, role, adminPin } = req.body || {};

    if (!name || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Full Name is required (minimum 2 characters).' });
    }

    const rawTarget = (identifier || email || phone || '').trim();
    if (!rawTarget) {
      return res.status(400).json({ success: false, message: 'Please provide a valid Email Address or 10-digit Indian Mobile (+91).' });
    }

    const parsed = parseAndValidateIdentifier(rawTarget);
    if (!parsed) {
      return res.status(400).json({ success: false, message: 'Invalid contact format. Please enter a valid Email Address or 10-digit Indian Mobile (+91).' });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
    }

    const assignedRole = role === 'admin' ? 'admin' : 'customer';
    if (assignedRole === 'admin') {
      if (!adminPin || String(adminPin).trim() !== ADMIN_ACCESS_PIN) {
        return res.status(403).json({ success: false, message: 'Invalid Admin Access PIN! Authorized owner PIN required (Default PIN: 9900).' });
      }
    }

    const { normalized, display, type: identifierType } = parsed;

    let existingUser = null;
    if (storeState.isDbConnected) {
      const orConditions = [{ identifier: normalized }];
      if (email && email.trim()) orConditions.push({ email: email.trim().toLowerCase() });
      if (phone && phone.trim()) {
        const cleanPh = phone.trim().replace(/\D/g, '').slice(-10);
        if (cleanPh.length === 10) orConditions.push({ phone: cleanPh });
      }
      existingUser = await User.findOne({ $or: orConditions });
    } else {
      existingUser = storeState.users.get(normalized);
      if (!existingUser && email) {
        for (const u of storeState.users.values()) {
          if (u.email && u.email.toLowerCase() === email.trim().toLowerCase()) {
            existingUser = u;
            break;
          }
        }
      }
      if (!existingUser && phone) {
        const cleanPh = phone.trim().replace(/\D/g, '').slice(-10);
        for (const u of storeState.users.values()) {
          if (u.phone && u.phone.replace(/\D/g, '').slice(-10) === cleanPh) {
            existingUser = u;
            break;
          }
        }
      }
    }

    if (existingUser) {
      return res.status(409).json({
        success: false,
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'An account with this email or mobile number already exists. Please sign in instead.'
      });
    }

    if (isRateLimited(normalized)) {
      return res.status(429).json({ success: false, message: 'Rate limit exceeded. Too many requests. Please try again after 10 minutes.' });
    }

    const now = Date.now();
    const existingSession = storeState.isDbConnected
      ? await OtpSession.findOne({ identifier: normalized }).sort({ createdAt: -1 })
      : storeState.otps.get(normalized);

    if (existingSession && existingSession.lastSentAt) {
      const lastSentTime = new Date(existingSession.lastSentAt).getTime();
      if (now - lastSentTime < 60000 && now < new Date(existingSession.expiresAt).getTime()) {
        const remainingSecs = Math.ceil((60000 - (now - lastSentTime)) / 1000);
        return res.status(429).json({
          success: false,
          message: `Please wait ${remainingSecs}s before requesting a new OTP verification code.`,
          cooldown: remainingSecs
        });
      }
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(now + 5 * 60 * 1000);

    const pendingData = {
      identifier: normalized,
      otp,
      expiresAt,
      role: assignedRole,
      type: 'Registration',
      name: name.trim(),
      email: email ? email.trim().toLowerCase() : (normalized.includes('@') ? normalized : ''),
      phone: phone ? phone.trim().replace(/\D/g, '').slice(-10) : (!normalized.includes('@') ? normalized : ''),
      password,
      attempts: 0,
      lastSentAt: new Date(now),
      createdAt: new Date(now)
    };

    const deliveryResult = identifierType === 'email'
      ? await NotificationService.sendEmailOtp(normalized, otp, 'Registration')
      : await NotificationService.sendSmsOtp(normalized, otp);

    if (!deliveryResult || !deliveryResult.success) {
      return res.status(400).json({
        success: false,
        code: deliveryResult?.code || (identifierType === 'email' ? 'EMAIL_DELIVERY_FAILED' : 'SMS_GATEWAY_NOT_CONFIGURED'),
        canSwitchToEmail: identifierType !== 'email',
        message: deliveryResult?.message || 'Unable to deliver verification OTP.'
      });
    }

    if (storeState.isDbConnected) {
      await OtpSession.deleteMany({ identifier: normalized });
      await OtpSession.create(pendingData);
    } else {
      storeState.otps.set(normalized, { ...pendingData, expiresAt: expiresAt.getTime() });
    }

    return res.status(200).json({
      success: true,
      message: `Account details verified! Verification code dispatched under "Sahoo Sweets" to ${display}.`,
      target: display,
      identifierType,
      expiresIn: 300,
      cooldown: 60,
      provider: deliveryResult.provider || 'default'
    });
  } catch (error) {
    console.error('[Registration Server Error]:', error);
    return res.status(500).json({ success: false, message: 'Registration failed due to a server error. Please try again.' });
  }
}

async function loginWithPassword(req, res) {
  try {
    const { identifier, password, role, adminPin } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ success: false, message: 'Email/phone and password are required.' });
    }

    const parsed = parseAndValidateIdentifier(identifier);
    if (!parsed) {
      return res.status(400).json({ success: false, message: 'Invalid Email Address or 10-digit Indian Mobile Number.' });
    }

    const requestedRole = role === 'admin' ? 'admin' : 'customer';
    if (requestedRole === 'admin') {
      if (!adminPin || String(adminPin).trim() !== ADMIN_ACCESS_PIN) {
        return res.status(403).json({ success: false, message: 'Invalid Admin Access PIN! Authorized owner PIN required.' });
      }
    }

    const user = await findUserByIdentifier(parsed.normalized);
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account found for this email/phone. Please Register or sign in with Email OTP.'
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Your email/account is not verified yet. Please verify via OTP first.'
      });
    }

    if (!user.password || !verifyPassword(String(password), user.password)) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid password. Please check your password or sign in using Email OTP.'
      });
    }

    // Strict role separation
    if (requestedRole === 'admin' && user.role !== 'admin') {
      if (String(adminPin).trim() !== ADMIN_ACCESS_PIN) {
        return res.status(403).json({ success: false, message: 'This account does not have Admin access.' });
      }
      user.role = 'admin';
    }

    const effectiveRole = requestedRole === 'admin' ? 'admin' : 'customer';
    user.lastLoginAt = new Date();
    if (storeState.isDbConnected && user.save) await user.save();

    const token = await createPersistentSession(user, effectiveRole);

    return res.json({
      success: true,
      message: 'Signed in successfully!',
      token,
      user: {
        id: user._id ? String(user._id) : undefined,
        identifier: parsed.display,
        normalizedIdentifier: parsed.normalized,
        role: effectiveRole,
        name: user.name || 'Sahoo Customer',
        phone: user.phone || '',
        email: user.email || '',
        walletBalance: user.walletBalance ?? 250,
        rewardPoints: user.rewardPoints ?? 350
      }
    });
  } catch (err) {
    console.error('[Password Login Error]:', err);
    return res.status(500).json({ success: false, message: 'Login failed due to server error.' });
  }
}

async function verifyOtp(req, res) {
  try {
    const { identifier, otp } = req.body || {};

    if (!identifier || !otp) {
      return res.status(400).json({ success: false, message: 'Identifier and 6-digit OTP code are required!' });
    }

    const parsed = parseAndValidateIdentifier(identifier);
    if (!parsed) {
      return res.status(400).json({ success: false, message: 'Invalid phone number or email address format.' });
    }

    const { normalized, display } = parsed;
    const cleanOtp = String(otp).trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit numeric OTP code.' });
    }

    const record = storeState.isDbConnected
      ? await OtpSession.findOne({ identifier: normalized }).sort({ createdAt: -1 })
      : storeState.otps.get(normalized);

    if (!record) {
      return res.status(400).json({
        success: false,
        code: 'OTP_EXPIRED_OR_MISSING',
        message: 'OTP expired or not requested for this contact. Please click "Resend OTP".'
      });
    }

    const expiresAtTime = new Date(record.expiresAt).getTime();
    if (Date.now() > expiresAtTime) {
      if (storeState.isDbConnected) await OtpSession.deleteMany({ identifier: normalized });
      else storeState.otps.delete(normalized);
      return res.status(400).json({
        success: false,
        code: 'OTP_EXPIRED',
        message: 'OTP has expired after 5 minutes! Please request a new OTP.'
      });
    }

    if (record.otp !== cleanOtp) {
      const attempts = (record.attempts || 0) + 1;
      record.attempts = attempts;
      if (storeState.isDbConnected) await record.save();

      if (attempts >= 3) {
        if (storeState.isDbConnected) await OtpSession.deleteMany({ identifier: normalized });
        else storeState.otps.delete(normalized);
        return res.status(400).json({
          success: false,
          code: 'OTP_LOCKED',
          message: 'Too many incorrect attempts (3/3). This OTP has been invalidated. Please request a new OTP.'
        });
      }

      const attemptsLeft = 3 - attempts;
      return res.status(400).json({
        success: false,
        code: 'INVALID_OTP',
        message: `Incorrect 6-digit OTP. You have ${attemptsLeft} attempt${attemptsLeft > 1 ? 's' : ''} remaining.`
      });
    }

    // Verified cleanly!
    const verifiedRole = record.role === 'admin' ? 'admin' : 'customer';
    const regName = record.name || (verifiedRole === 'admin' ? 'Sahoo Sweets Admin' : (normalized.includes('@') ? normalized.split('@')[0] : 'Sahoo Customer'));
    const regPhone = record.phone || (!normalized.includes('@') ? normalized : '');
    const regEmail = record.email || (normalized.includes('@') ? normalized : '');
    const regPassword = record.password || '';

    if (storeState.isDbConnected) await OtpSession.deleteMany({ identifier: normalized });
    else storeState.otps.delete(normalized);

    const hashedRegPassword = regPassword ? hashPassword(regPassword) : '';
    let user = null;

    if (storeState.isDbConnected) {
      user = await User.findOne({ identifier: normalized });
      if (!user) {
        user = await User.create({
          identifier: normalized,
          name: regName,
          phone: regPhone,
          email: regEmail,
          password: hashedRegPassword,
          role: verifiedRole,
          isVerified: true,
          lastLoginAt: new Date(),
          walletBalance: 250,
          rewardPoints: 350
        });
      } else {
        if (regName && regName !== 'Sahoo Customer') user.name = regName;
        if (hashedRegPassword) user.password = hashedRegPassword;
        if (regPhone) user.phone = regPhone;
        if (regEmail) user.email = regEmail;
        if (verifiedRole === 'admin') user.role = 'admin';
        user.isVerified = true;
        user.lastLoginAt = new Date();
        await user.save();
      }
    } else {
      if (!storeState.users.has(normalized)) {
        storeState.users.set(normalized, {
          identifier: normalized,
          name: regName,
          phone: regPhone,
          email: regEmail,
          password: hashedRegPassword,
          role: verifiedRole,
          isVerified: true,
          lastLoginAt: new Date(),
          walletBalance: 250,
          rewardPoints: 350,
          addresses: [
            { id: 1, name: regName, phone: regPhone || '8763332962', address: 'Nagapur, Near Punjab National Bank', city: 'Gop, Puri', state: 'Odisha', pin: '752110', isDefault: true }
          ],
          walletHistory: [{ id: 1, type: 'credit', title: 'Welcome Cashback Reward', amount: 250, date: new Date().toLocaleDateString() }],
          rewardsHistory: [{ id: 1, type: 'earned', title: 'Signup Bonus Points', points: 350, date: new Date().toLocaleDateString() }],
          refunds: []
        });
      } else {
        const u = storeState.users.get(normalized);
        if (regName && regName !== 'Sahoo Customer') u.name = regName;
        if (hashedRegPassword) u.password = hashedRegPassword;
        if (regPhone) u.phone = regPhone;
        if (regEmail) u.email = regEmail;
        if (verifiedRole === 'admin') u.role = 'admin';
        u.isVerified = true;
        u.lastLoginAt = new Date();
      }
      user = storeState.users.get(normalized);
    }

    const token = await createPersistentSession(user, verifiedRole);

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully!',
      token,
      user: {
        id: user._id ? String(user._id) : undefined,
        identifier: display,
        normalizedIdentifier: normalized,
        role: verifiedRole,
        name: user.name || (verifiedRole === 'admin' ? 'Sahoo Sweets Admin' : 'Sahoo Customer'),
        phone: user.phone || '',
        email: user.email || '',
        walletBalance: user.walletBalance ?? 250,
        rewardPoints: user.rewardPoints ?? 350
      }
    });
  } catch (error) {
    console.error('[Verify OTP Server Error]:', error);
    return res.status(500).json({ success: false, message: 'Verification failed due to a server error. Please try again.' });
  }
}

async function verifyAdminPin(req, res) {
  const { pin, identifier } = req.body || {};
  if (pin && String(pin).trim() === ADMIN_ACCESS_PIN) {
    const adminId = normalizeUserKey(identifier) || 'admin@sahoosweets.in';
    let adminUser = { identifier: adminId, name: 'Sahoo Sweets Admin', role: 'admin' };
    if (storeState.isDbConnected) {
      adminUser = await User.findOneAndUpdate(
        { identifier: adminId },
        { $setOnInsert: { identifier: adminId, name: 'Sahoo Sweets Admin', email: adminId.includes('@') ? adminId : '', role: 'admin', isVerified: true } },
        { new: true, upsert: true }
      );
    }
    const token = await createPersistentSession(adminUser, 'admin');
    return res.json({ success: true, token, role: 'admin', message: 'Admin PIN authorized!' });
  }
  return res.status(403).json({ success: false, message: 'Invalid Admin Access PIN! Default is 9900.' });
}

async function getMe(req, res) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const decoded = verifyAuthToken(token);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
    }
    if (storeState.isDbConnected) {
      const user = await User.findOne({ identifier: decoded.identifier }).select('-password');
      if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
      return res.json({ success: true, user, sessionRole: decoded.role });
    }
    const memUser = storeState.users.get(decoded.identifier);
    if (!memUser) return res.status(404).json({ success: false, message: 'User not found.' });
    const { password, ...safeUser } = memUser;
    return res.json({ success: true, user: safeUser, sessionRole: decoded.role });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to verify session.' });
  }
}

module.exports = {
  requireAdmin,
  sendOtp,
  register,
  loginWithPassword,
  verifyOtp,
  verifyAdminPin,
  getMe
};
