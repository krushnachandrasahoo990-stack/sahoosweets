// =============================================================================
// SAHOO SWEETS - FRONTEND API CLIENT & OFFLINE SAFETY GATEWAY
// =============================================================================

/**
 * Resolves the backend API base URL cleanly:
 * 1. Checks explicit environment variables: VITE_API_URL, VITE_BACKEND_URL, or VITE_API_BASE_URL
 * 2. In browser on non-localhost (Vercel production/preview): defaults to https://sahoosweets.onrender.com
 * 3. In Vite production build: NEVER points to localhost
 * 4. In local development on localhost/127.0.0.1: defaults to http://localhost:5000
 * 5. Sanitizes and normalizes to guarantee clean /api prefix without double-slashes (//)
 */
export const getApiBaseUrl = () => {
  let envUrl = 
    import.meta.env.VITE_API_URL || 
    import.meta.env.VITE_BACKEND_URL || 
    import.meta.env.VITE_API_BASE_URL;

  let base = '';
  if (envUrl && typeof envUrl === 'string' && envUrl.trim()) {
    base = envUrl.trim().replace(/\/+$/, '');
  } else if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.local');
    if (!isLocalhost) {
      base = 'https://sahoosweets.onrender.com';
    }
  }

  // Production build safety fallback
  if (!base && import.meta.env.PROD) {
    base = 'https://sahoosweets.onrender.com';
  }

  // Local development fallback
  if (!base) {
    base = 'http://localhost:5000';
  }

  // Normalize: remove any trailing slashes and ensure exactly one /api suffix
  base = base.replace(/\/+$/, '');
  return base.endsWith('/api') ? base : `${base}/api`;
};

export const API_URL = getApiBaseUrl();

/**
 * Builds an absolute API URL with guaranteed clean path formatting (no double-slashes, proper /api prefix)
 */
export const buildApiUrl = (endpoint = '') => {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  if (!endpoint) return base;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${base}${cleanEndpoint}`;
};

/**
 * Fetch wrapper with at least 65-second timeout to handle Render free-tier cold starts
 */
export const fetchWithTimeout = async (url, options = {}, timeoutMs = 65000) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      const timeoutError = new Error(
        'The Sahoo Sweets backend server is waking up from sleep mode (Render free-tier cold start, ~30-60s). Please wait a few seconds and retry.'
      );
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    const netError = new Error(
      error.message || 'Unable to connect to the Sahoo Sweets backend server. The server may be waking up (up to ~60 seconds on free hosting). Please check your connection and retry.'
    );
    netError.isNetworkError = true;
    netError.originalError = error;
    throw netError;
  }
};

// In-memory auth header helper
export const getAuthHeaders = (extra = {}) => {
  const headers = { 'Content-Type': 'application/json', ...extra };
  try {
    const token = localStorage.getItem('authToken');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {}
  return headers;
};

// Helper to normalize input identifier
export const normalizeIdentifier = (input) => {
  if (!input) return '';
  const trimmed = input.trim();
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }
  // Strip non-digits
  let clean = trimmed.replace(/[\s\-\(\)]/g, '');
  if (clean.startsWith('+91')) clean = clean.slice(3);
  else if (clean.startsWith('91') && clean.length === 12) clean = clean.slice(2);
  else if (clean.startsWith('0') && clean.length === 11) clean = clean.slice(1);
  return clean;
};

// Auto-detection helper
export const detectIdentifierType = (input) => {
  if (!input) return 'unknown';
  const trimmed = input.trim();
  if (trimmed.includes('@')) return 'email';
  const clean = trimmed.replace(/[\s\-\(\)]/g, '');
  if (/^\+?91?[6-9]\d{0,9}$/.test(clean) || /^[6-9]\d{0,9}$/.test(clean)) {
    return 'phone';
  }
  return 'unknown';
};

// =============================================================================
// AUTH & REAL OTP APIS
// ZERO-EXPOSURE: OTP is NEVER returned in response JSON or stored in client DOM
// =============================================================================

/**
 * Request 6-digit OTP delivery to entered Email or Phone
 */
export const sendOtpApi = async (identifier, type = 'Login', role = 'customer', adminPin = '', extra = {}) => {
  const cleanId = (identifier || '').trim();

  try {
    const response = await fetchWithTimeout(buildApiUrl('/auth/send-otp'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        identifier: cleanId, 
        type, 
        role, 
        adminPin,
        name: extra?.name || '',
        email: extra?.email || '',
        phone: extra?.phone || '',
        password: extra?.password || ''
      }),
    }, 65000);

    const data = await response.json();
    return data;
  } catch (error) {
    console.warn('[API Client] Backend connection issue:', error);

    const isProd = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
    const isTimeout = !!error.isTimeout;

    const errorMessage = isTimeout
      ? 'The Sahoo Sweets backend server is waking up from sleep mode (Render free-tier cold start, ~30-60s). Please wait a moment and click Retry.'
      : isProd
        ? 'Unable to connect to the Sahoo Sweets backend server (sahoosweets.onrender.com). The server may be waking up (up to ~60s on free hosting). Please retry.'
        : 'Unable to connect to the backend server on port 5000. Please ensure the backend server is running and retry.';

    return {
      success: false,
      isNetworkError: true,
      isTimeout,
      canRetry: true,
      message: errorMessage
    };
  }
};

/**
 * Register a new user account with Name, Email, Phone, Password, and Role
 */
export const registerAccountApi = async (data = {}) => {
  const { name = '', email = '', phone = '', identifier = '', password = '', role = 'customer', adminPin = '' } = data;
  const rawTarget = (identifier || email || phone || '').trim();
  const cleanId = normalizeIdentifier(rawTarget);

  try {
    const response = await fetchWithTimeout(buildApiUrl('/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        identifier: cleanId,
        password,
        role,
        adminPin
      })
    }, 65000);

    const result = await response.json();
    return result;
  } catch (error) {
    console.warn('[API Client] Registration network issue:', error);

    const isProd = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
    const isTimeout = !!error.isTimeout;

    const errorMessage = isTimeout
      ? 'The Sahoo Sweets backend server is waking up from sleep mode (Render free-tier cold start, ~30-60s). Please wait a moment and retry registration.'
      : isProd
        ? 'Unable to connect to the Sahoo Sweets backend server (sahoosweets.onrender.com). The server may be waking up (up to ~60s). Please retry.'
        : 'Unable to connect to the backend server on port 5000. Please ensure the backend server is running and retry.';

    return {
      success: false,
      isNetworkError: true,
      isTimeout,
      canRetry: true,
      message: errorMessage
    };
  }
};

/**
 * Verify 6-digit OTP code
 */
export const verifyOtpApi = async (identifier, otp) => {
  const cleanId = (identifier || '').trim();
  const cleanOtp = (otp || '').trim();

  try {
    const response = await fetchWithTimeout(buildApiUrl('/auth/verify-otp'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: cleanId, otp: cleanOtp }),
    }, 35000);

    const data = await response.json();
    return data;
  } catch (error) {
    console.warn('[API Client] Verification network issue:', error);
    return {
      success: false,
      isNetworkError: true,
      message: error.isTimeout
        ? 'Backend server is waking up. Please retry OTP verification in a few seconds.'
        : 'Unable to reach the Sahoo Sweets backend server to verify OTP. Please retry.'
    };
  }
};

export const verifyAdminPinApi = async (pin, identifier = '') => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/auth/verify-admin-pin'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin, identifier })
    }, 30000);
    return await response.json();
  } catch (error) {
    return {
      success: false,
      message: 'Unable to reach backend server to authorize Admin PIN.'
    };
  }
};

// =============================================================================
// MENU & INVENTORY APIS
// =============================================================================
export const getSweetsMenu = async () => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/menu'), {}, 30000);
    const result = await response.json();
    return result.menu || [];
  } catch (error) {
    console.warn('[API Client] Menu fetch fallback (using cached/local menu):', error);
    return [];
  }
};

export const createMenuItemApi = async (itemPayload) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/menu'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(itemPayload)
    }, 25000);
    return await response.json();
  } catch (error) {
    return { success: false, message: 'Unable to add menu item. Server unreachable.' };
  }
};

export const updateMenuItemStockApi = async (id, stockPayload) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/menu/${id}/stock`), {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(stockPayload)
    }, 25000);
    return await response.json();
  } catch (error) {
    return { success: false, message: 'Unable to update stock. Server unreachable.' };
  }
};

export const toggleMenuItemStockApi = async (id) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/menu/${id}/toggle-stock`), {
      method: 'PATCH',
      headers: getAuthHeaders()
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Stock toggle API offline');
    return { success: false, id, message: 'Server unreachable.' };
  }
};

// =============================================================================
// ORDERS & SALES APIS
// =============================================================================
export const fetchOrdersApi = async (userIdentifier, role = 'customer') => {
  try {
    const response = await fetchWithTimeout(
      buildApiUrl(`/orders?userIdentifier=${encodeURIComponent(userIdentifier || '')}&role=${role}`),
      { headers: getAuthHeaders() },
      30000
    );
    const data = await response.json();
    return data.orders || [];
  } catch (error) {
    console.warn('[API Client] Orders fetch offline');
    return null;
  }
};

export const fetchAdminSalesApi = async () => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/admin/sales'), {
      headers: getAuthHeaders()
    }, 30000);
    return await response.json();
  } catch (error) {
    return { success: false, message: 'Unable to load sales analytics.' };
  }
};

export const createOrderApi = async (orderData) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/orders'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(orderData)
    }, 35000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Create order connection issue:', error);
    return {
      success: false,
      isNetworkError: true,
      message: error.isTimeout
        ? 'The Sahoo Sweets server is waking up. Please click Pay & Place Order again.'
        : 'Unable to connect to server to save your order. Please check your internet and retry.'
    };
  }
};

export const initiatePaymentApi = async (payload) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/payments/initiate'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    }, 35000);
    return await response.json();
  } catch (error) {
    return {
      success: false,
      isNetworkError: true,
      message: error.isTimeout
        ? 'Backend server is waking up. Please wait a moment and retry initiating payment.'
        : 'Unable to initiate payment session. Please check your connection and retry.'
    };
  }
};

export const checkPaymentStatusApi = async (paymentId) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/payments/${encodeURIComponent(paymentId)}/status`), {
      headers: getAuthHeaders()
    }, 20000);
    return await response.json();
  } catch {
    return { success: false, status: 'UNKNOWN' };
  }
};

export const verifyPaymentApi = async (paymentId, transactionRef) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/payments/${encodeURIComponent(paymentId)}/verify`), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ transactionRef })
    }, 35000);
    return await response.json();
  } catch (error) {
    return {
      success: false,
      message: error.isTimeout
        ? 'Server is waking up. Please click Verify Payment again.'
        : 'Unable to reach backend to verify payment. Please retry.'
    };
  }
};

export const updateOrderStatusApi = async (orderId, statusIndex, status) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/orders/${orderId}/status`), {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ statusIndex, status })
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Update order status offline');
    return { success: false, message: 'Failed to update order status on server.' };
  }
};

export const cancelOrderApi = async (orderId, reason) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/orders/${orderId}/cancel`), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ reason })
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Cancel order offline');
    return { success: false, message: 'Failed to cancel order on server.' };
  }
};

export const rateOrderApi = async (orderId, rating, feedback) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl(`/orders/${orderId}/rate`), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ rating, feedback })
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Rate order offline');
    return { success: false };
  }
};

// =============================================================================
// USER PROFILE & WALLET APIS
// =============================================================================
export const fetchUserProfileApi = async (identifier) => {
  try {
    const response = await fetchWithTimeout(
      buildApiUrl(`/users/profile?identifier=${encodeURIComponent(identifier || '')}`),
      { headers: getAuthHeaders() },
      30000
    );
    const data = await response.json();
    return data.profile || null;
  } catch (error) {
    console.warn('[API Client] Profile fetch offline');
    return null;
  }
};

export const updateUserProfileApi = async (profileData) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/users/profile'), {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(profileData)
    }, 30000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Profile update offline');
    return { success: false, message: 'Unable to save profile to server.' };
  }
};

export const convertRewardsApi = async (identifier, points) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/wallet/convert-rewards'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ identifier, points })
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Convert rewards offline');
    return { success: false };
  }
};

export const rechargeWalletApi = async (identifier, amount) => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/wallet/recharge'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ identifier, amount })
    }, 25000);
    return await response.json();
  } catch (error) {
    console.warn('[API Client] Recharge wallet offline');
    return { success: false };
  }
};

export const checkHealthApi = async () => {
  try {
    const response = await fetchWithTimeout(buildApiUrl('/health'), {}, 20000);
    return await response.json();
  } catch {
    return { status: 'offline' };
  }
};
