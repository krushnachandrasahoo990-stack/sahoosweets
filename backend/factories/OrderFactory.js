const OutletManager = require('../services/OutletManager');
const { PRIMARY_OUTLET } = require('../utils/seedData');

/**
 * Zomato LLD Order Factory:
 * Builds orders across Fulfillment Type (Delivery vs Pickup) & Timing Type (Now vs Scheduled).
 */
class OrderFactory {
  async buildOrder(orderData = {}, resolvedItems = [], userDoc = null, normalizedUser = '8763332962') {
    const orderId = orderData.id || `SS-${Math.floor(100000 + Math.random() * 900000)}`;
    const outlet = await OutletManager.getOutletById(orderData.outletId);
    const outletId = outlet?.id || PRIMARY_OUTLET.id;
    const outletName = outlet?.name || PRIMARY_OUTLET.name;
    const outletAddress = outlet?.address || PRIMARY_OUTLET.address;

    const rawFulfillment = String(orderData.orderFulfillmentType || 'Delivery').trim().toLowerCase();
    const orderFulfillmentType = rawFulfillment === 'pickup' ? 'Pickup' : 'Delivery';

    const rawTiming = String(orderData.orderTimingType || 'Now').trim().toLowerCase();
    const orderTimingType = rawTiming === 'scheduled' ? 'Scheduled' : 'Now';

    // Timing & Estimated Delivery Time
    const baseEstimatedMinutes = orderFulfillmentType === 'Pickup' ? 15 : 25;
    let scheduledFor = null;
    let scheduledSlotLabel = '';
    let estimatedDeliveryTime = new Date(Date.now() + baseEstimatedMinutes * 60 * 1000);

    if (orderTimingType === 'Scheduled') {
      const parsedDate = orderData.scheduledFor ? new Date(orderData.scheduledFor) : null;
      if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() + 5 * 60 * 1000) {
        return {
          ok: false,
          statusCode: 400,
          code: 'INVALID_SCHEDULE_TIME',
          message: 'Please select a valid future date and time slot (at least 10 minutes from now) for a scheduled order.'
        };
      }
      scheduledFor = parsedDate;
      scheduledSlotLabel = String(orderData.scheduledSlotLabel || parsedDate.toLocaleString()).trim();
      estimatedDeliveryTime = parsedDate;
    }

    // Address validation & resolution
    const recipientName = orderData.deliveryDetails?.recipientName || orderData.customerName || userDoc?.name || 'Customer';
    const contactPhone = orderData.deliveryDetails?.contactPhone || orderData.customerPhone || userDoc?.phone || '8763332962';
    const customerAddress = String(orderData.deliveryDetails?.address || orderData.address || '').trim();

    if (orderFulfillmentType === 'Delivery' && !customerAddress) {
      return {
        ok: false,
        statusCode: 400,
        code: 'ADDRESS_REQUIRED',
        message: 'Customer delivery address is required for Delivery orders.'
      };
    }

    const effectiveAddress = orderFulfillmentType === 'Pickup' ? outletAddress : customerAddress;

    // Pricing
    const subtotal = Number(orderData.subtotal ?? orderData.itemTotal) ||
      resolvedItems.reduce((sum, it) => sum + it.lineTotal, 0);
    const deliveryFee = orderFulfillmentType === 'Pickup'
      ? 0
      : (orderData.deliveryFee !== undefined ? Number(orderData.deliveryFee) : (subtotal >= 399 ? 0 : 35));
    const platformFee = Number(orderData.platformFee ?? 5);
    const discount = Number(orderData.discount ?? 0);
    const tip = orderFulfillmentType === 'Pickup' ? 0 : Number(orderData.tip ?? 0);
    const sahooMoneyUsed = Number(orderData.paymentDetails?.walletAmountUsed ?? orderData.sahooMoneyUsed ?? 0);
    const grandTotal = orderData.grandTotal !== undefined
      ? Math.max(0, Number(orderData.grandTotal))
      : Math.max(0, subtotal + deliveryFee + platformFee + tip - discount - sahooMoneyUsed);

    const payMethod = String(orderData.paymentDetails?.paymentMethod || orderData.paymentMethod || 'COD').toUpperCase();
    const defaultPayStatus = (payMethod === 'COD' && grandTotal > 0) ? 'Pending' : 'Paid';
    const payStatus = orderData.paymentDetails?.paymentStatus || defaultPayStatus;
    const txRef = orderData.paymentDetails?.transactionRef || orderData.transactionRef || '';

    const steps = orderFulfillmentType === 'Pickup'
      ? ['Order Confirmed', 'Placed', 'Preparing', 'Ready for Pickup', 'Delivered']
      : ['Order Confirmed', 'Placed', 'Preparing', 'Out for Delivery', 'Delivered'];

    const orderDoc = {
      id: orderId,
      outletId,
      outletName,
      outletAddress,
      orderFulfillmentType,
      orderTimingType,
      scheduledFor,
      scheduledSlotLabel,
      userId: userDoc?._id || undefined,
      userIdentifier: normalizedUser,
      customerName: recipientName,
      customerPhone: contactPhone,
      customerEmail: orderData.customerEmail || userDoc?.email || (normalizedUser.includes('@') ? normalizedUser : ''),
      date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      items: orderData.items || resolvedItems.map((i) => `${i.name} (x${i.qty})`).join(', ') || 'Sahoo Sweets Assorted Pack',
      itemsList: resolvedItems,
      subtotal,
      itemTotal: subtotal,
      deliveryFee,
      platformFee,
      discount,
      tip,
      grandTotal,
      total: grandTotal,
      status: 'Confirmed',
      statusIndex: 0,
      steps,
      payment: orderData.payment || (payMethod === 'COD' ? 'Cash on Delivery (COD)' : payMethod),
      paymentMethod: payMethod,
      paymentDetails: {
        paymentMethod: payMethod,
        paymentStatus: payStatus,
        transactionRef: txRef,
        amount: grandTotal,
        walletAmountUsed: sahooMoneyUsed
      },
      address: effectiveAddress,
      deliveryDetails: {
        recipientName,
        contactPhone,
        address: effectiveAddress,
        landmark: orderData.deliveryDetails?.landmark || orderData.landmark || '',
        deliveryInstructions: orderData.deliveryDetails?.deliveryInstructions || orderData.deliveryInstructions || '',
        deliveryStatus: 'Confirmed'
      },
      deliveryInstructions: orderData.deliveryInstructions || '',
      cookingInstruction: orderData.cookingInstruction || '',
      estimatedMinutes: baseEstimatedMinutes,
      estimatedDeliveryTime,
      deliveredAt: null,
      deliveryTimeliness: 'Pending',
      delayMinutes: 0,
      partner: {
        name: orderFulfillmentType === 'Pickup' ? 'Store Counter Desk' : 'Ramesh Kumar',
        phone: outlet?.phone || '+91 8763332962',
        rating: 4.9,
        deliveries: '1,420+',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        badge: orderFulfillmentType === 'Pickup' ? 'Counter Ready Express' : 'Top Rated Valet'
      }
    };

    return { ok: true, order: orderDoc };
  }
}

module.exports = new OrderFactory();
