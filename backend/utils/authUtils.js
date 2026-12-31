const crypto = require('crypto');

const ADMIN_ACCESS_PIN = process.env.ADMIN_ACCESS_PIN || '9900';
const JWT_SECRET = process.env.JWT_SECRET || 'sahoo_sweets_dev_secret_key_2026';

const otpRateLimits = new Map();

function hashPassword(password) {
  if (!password) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function signAuthToken(payload) {
  const data = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyAuthToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  try {
    const [data, sig] = token.split('.');
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
    if (sig !== expectedSig) return null;
    const decoded = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (decoded.exp && Date.now() > decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseAndValidateIdentifier(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (emailRegex.test(trimmed)) {
    return {
      type: 'email',
      normalized: trimmed.toLowerCase(),
      display: trimmed.toLowerCase()
    };
  }

  let cleanPhone = trimmed.replace(/[\s\-\(\)]/g, '');
  if (cleanPhone.startsWith('+91')) cleanPhone = cleanPhone.slice(3);
  else if (cleanPhone.startsWith('91') && cleanPhone.length === 12) cleanPhone = cleanPhone.slice(2);
  else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) cleanPhone = cleanPhone.slice(1);

  if (/^[6-9]\d{9}$/.test(cleanPhone)) {
    return {
      type: 'phone',
      normalized: cleanPhone,
      display: `+91 ${cleanPhone}`
    };
  }

  return null;
}

function normalizeUserKey(input) {
  if (!input || typeof input !== 'string') return '';
  const parsed = parseAndValidateIdentifier(input);
  return parsed ? parsed.normalized : input.trim().toLowerCase();
}

function isRateLimited(identifier) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxRequests = 5;

  const timestamps = (otpRateLimits.get(identifier) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) return true;
  timestamps.push(now);
  otpRateLimits.set(identifier, timestamps);
  return false;
}

function hasAdminCredentials(req) {
  const pinHeader = req.headers['x-admin-pin'] || req.headers['admin-pin'];
  if (pinHeader && String(pinHeader).trim() === ADMIN_ACCESS_PIN) return true;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  return Boolean(decoded && decoded.role === 'admin');
}

module.exports = {
  ADMIN_ACCESS_PIN,
  JWT_SECRET,
  hashPassword,
  verifyPassword,
  signAuthToken,
  verifyAuthToken,
  parseAndValidateIdentifier,
  normalizeUserKey,
  isRateLimited,
  hasAdminCredentials
};
