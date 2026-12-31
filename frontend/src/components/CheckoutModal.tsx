import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  X, Home, Tag, Percent, Heart, ShieldCheck, CheckCircle2,
  QrCode, Timer, Clock, ArrowRight, Sparkles, AlertCircle,
  Check, RotateCcw, Loader2, Smartphone, ExternalLink, Store, Calendar
} from 'lucide-react';
import VegBadge from './VegBadge';
import { initiatePaymentApi, checkPaymentStatusApi, verifyPaymentApi } from '../services/api';

interface Address {
  id: number;
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  isDefault?: boolean;
}

interface CartItem {
  id?: string;
  name: string;
  price: number;
  qty: number;
  img?: string;
  variants?: any[];
  category?: string;
}

interface OutletInfo {
  id: string;
  name: string;
  address: string;
  phone?: string;
  upiId?: string;
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartData: CartItem[];
  onUpdateQty: (key: string, delta: number) => void;
  onClearCart: () => void;
  addressList: Address[];
  currentAddress: Address;
  onSelectAddress: (addrId: number) => void;
  onAddNewAddressModal: () => void;
  onPlaceOrder?: (order: any) => Promise<{ success: boolean; message?: string; order?: any }>;
  onOrderSuccess: (order: any, updatedMenu?: any[]) => void;
  sahooMoneyBalance?: number;
  rewardPoints?: number;
  onDeductSahooMoney?: (amt: number) => void;
  onEarnRewardPoints?: (pts: number) => void;
  selectedOutlet?: OutletInfo;
}

interface ActivePaymentSession {
  paymentId: string;
  method: string;
  channel: string;
  amount: number;
  merchantUpiId: string;
  qrPayload: string;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED';
  expiresAt: number;
}

const DEFAULT_OUTLET: OutletInfo = {
  id: 'outlet-1',
  name: 'Sahoo Sweets',
  address: 'Nagapur, Near Punjab National Bank, Gop, Puri',
  phone: '+91 8763332962',
  upiId: 'paytmqr5o31tt@ptys'
};

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  cartData,
  onUpdateQty,
  onClearCart,
  addressList,
  currentAddress,
  onSelectAddress,
  onAddNewAddressModal,
  onPlaceOrder,
  onOrderSuccess,
  sahooMoneyBalance = 250,
  onDeductSahooMoney,
  onEarnRewardPoints,
  selectedOutlet = DEFAULT_OUTLET
}) => {
  // ALL HOOKS MUST REMAIN ABOVE ANY EARLY RETURN
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'payment'>('cart');
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [showAddressPicker, setShowAddressPicker] = useState<boolean>(false);
  const [useSahooMoney, setUseSahooMoney] = useState<boolean>(false);

  // Order Factory options: Delivery vs Pickup, Now vs Scheduled
  const [orderFulfillmentType, setOrderFulfillmentType] = useState<'Delivery' | 'Pickup'>('Delivery');
  const [orderTimingType, setOrderTimingType] = useState<'Now' | 'Scheduled'>('Now');
  const [scheduledForInput, setScheduledForInput] = useState<string>(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });

  // Delivery & cooking instructions
  const [selectedInstructions, setSelectedInstructions] = useState<string[]>([]);
  const [customDeliveryNote, setCustomDeliveryNote] = useState<string>('');
  const [cookingInstruction, setCookingInstruction] = useState<string>('');

  // Tip to delivery partner
  const [selectedTip, setSelectedTip] = useState<number>(0);
  const [customTipInput, setCustomTipInput] = useState<string>('');
  const [showCustomTip, setShowCustomTip] = useState<boolean>(false);

  // Coupons
  const [couponCode, setCouponCode] = useState<string>('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number; label: string } | null>(null);
  const [couponError, setCouponError] = useState<string>('');
  const [couponSuccessMsg, setCouponSuccessMsg] = useState<string>('');

  // Payment Strategy UI: ONLY 'QR_CODE' | 'UPI' | 'COD' (No Card option)
  const [paymentMethod, setPaymentMethod] = useState<'QR_CODE' | 'UPI' | 'COD'>('QR_CODE');
  const [selectedUpiApp, setSelectedUpiApp] = useState<string>('PhonePe');
  const [customUpiId, setCustomUpiId] = useState<string>('');
  const [isUpiVerified, setIsUpiVerified] = useState<boolean>(false);
  const [qrTimer, setQrTimer] = useState<number>(300); // 5 mins = 300s
  const [paymentSession, setPaymentSession] = useState<ActivePaymentSession | null>(null);
  const [isInitiatingPayment, setIsInitiatingPayment] = useState<boolean>(false);
  const [utrInput, setUtrInput] = useState<string>('');

  // Clean square QR rendering: try /sahoo-qr.png first, fallback to clean local SVG/PNG QR via `qrcode`
  const [customQrFailed, setCustomQrFailed] = useState<boolean>(false);
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string>('');

  // Order processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isSuccessScreen, setIsSuccessScreen] = useState<boolean>(false);

  // Pricing derivations (unconditional)
  const safeCartData = Array.isArray(cartData) ? cartData : [];
  const itemTotal = safeCartData.reduce((sum, item) => sum + item.price * item.qty, 0);
  const totalCount = safeCartData.reduce((sum, item) => sum + item.qty, 0);

  const isFreeDelivery = orderFulfillmentType === 'Pickup' || itemTotal >= 399;
  const deliveryFee = isFreeDelivery ? 0 : 35;
  const platformFee = 5;
  const packagingFee = 0;
  const effectiveTip = orderFulfillmentType === 'Pickup' ? 0 : selectedTip;

  const couponDiscount = appliedCoupon ? appliedCoupon.discount : 0;
  const autoDiscount = !appliedCoupon && itemTotal >= 500 ? 50 : 0;
  const totalDiscount = couponDiscount || autoDiscount;

  const earnableRewardPoints = Math.max(1, Math.floor(itemTotal / 10));
  const subtotalBeforeWallet = Math.max(
    0,
    itemTotal + deliveryFee + platformFee + packagingFee + effectiveTip - totalDiscount
  );
  const sahooMoneyApplied =
    useSahooMoney && sahooMoneyBalance > 0 ? Math.min(sahooMoneyBalance, subtotalBeforeWallet) : 0;
  const finalPayable = Math.max(0, subtotalBeforeWallet - sahooMoneyApplied);
  const totalSavings = totalDiscount + (itemTotal >= 399 && orderFulfillmentType === 'Delivery' ? 35 : 0) + 10 + sahooMoneyApplied;

  // Reset transient checkout state cleanly whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      setCheckoutStep('cart');
      setPaymentSession(null);
      setUtrInput('');
      setQrTimer(300);
      setCheckoutError('');
      setIsProcessing(false);
      setCustomQrFailed(false);
    }
  }, [isOpen]);

  // Generate local scannable clean square QR data URL whenever QR payload changes
  useEffect(() => {
    if (!paymentSession?.qrPayload) {
      setGeneratedQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(paymentSession.qrPayload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#ffffff' }
    })
      .then((url) => {
        if (active) setGeneratedQrDataUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [paymentSession?.qrPayload]);

  const buildOrderDraft = useCallback(
    (effectiveMethod: string, channelLabel: string, txRef = '') => {
      const orderId = `SS-${Math.floor(100000 + Math.random() * 900000)}`;
      const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const outlet = selectedOutlet || DEFAULT_OUTLET;
      const customerAddress = currentAddress?.address
        ? `${currentAddress.address}, ${currentAddress.city || 'Gop, Puri'} - ${currentAddress.pin || '752110'}`
        : outlet.address;
      const effectiveAddress = orderFulfillmentType === 'Pickup' ? outlet.address : customerAddress;
      const deliveryNote = selectedInstructions.join(', ') + (customDeliveryNote ? ` (${customDeliveryNote})` : '');

      let userIdentifier = '8763332962';
      try {
        userIdentifier = localStorage.getItem('userPhone') || '8763332962';
      } catch {}

      const scheduledDate = orderTimingType === 'Scheduled' && scheduledForInput ? new Date(scheduledForInput) : null;
      const scheduledSlotLabel = scheduledDate && !Number.isNaN(scheduledDate.getTime())
        ? scheduledDate.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '';

      const paymentLabel =
        sahooMoneyApplied > 0 && finalPayable === 0
          ? `Sahoo Money Wallet (₹${sahooMoneyApplied})`
          : sahooMoneyApplied > 0
            ? `Sahoo Money (₹${sahooMoneyApplied}) + ${channelLabel}`
            : effectiveMethod === 'COD'
              ? 'Cash on Delivery (COD)'
              : channelLabel;

      return {
        id: orderId,
        outletId: outlet.id,
        outletName: outlet.name,
        outletAddress: outlet.address,
        orderFulfillmentType,
        orderTimingType,
        scheduledFor: scheduledDate ? scheduledDate.toISOString() : null,
        scheduledSlotLabel,
        userIdentifier,
        date: `Today, ${currentTime}`,
        rawDate: new Date().toISOString(),
        customerName: currentAddress?.name || 'Customer',
        customerPhone: currentAddress?.phone || '8763332962',
        itemsList: safeCartData.map((c) => {
          const variantMatch = String(c.name || '').match(/\(([^)]+)\)\s*$/);
          const variant = variantMatch ? variantMatch[1] : '';
          const unit = variant.toLowerCase().includes('kg')
            ? 'kg'
            : variant.toLowerCase().includes('g')
              ? 'g'
              : variant.toLowerCase().includes('plate')
                ? 'plate'
                : 'pcs';
          return {
            productId: c.id || '',
            name: c.name,
            variant,
            unit,
            qty: c.qty,
            unitPrice: c.price,
            price: c.price,
            lineTotal: c.price * c.qty,
            img: c.img
          };
        }),
        items: safeCartData.map((c) => `${c.name} (x${c.qty})`).join(', '),
        subtotal: itemTotal,
        itemTotal,
        deliveryFee,
        tip: effectiveTip,
        platformFee,
        discount: totalDiscount,
        grandTotal: finalPayable,
        total: finalPayable,
        sahooMoneyUsed: sahooMoneyApplied,
        pointsEarned: earnableRewardPoints,
        statusIndex: 0,
        steps:
          orderFulfillmentType === 'Pickup'
            ? ['Order Confirmed', 'Placed', 'Preparing', 'Ready for Pickup', 'Delivered']
            : ['Order Confirmed', 'Placed', 'Preparing', 'Out for Delivery', 'Delivered'],
        payment: paymentLabel,
        paymentMethod: effectiveMethod,
        paymentDetails: {
          paymentMethod: effectiveMethod,
          paymentStatus: effectiveMethod === 'COD' && finalPayable > 0 ? 'Pending' : 'Paid',
          transactionRef: txRef || (effectiveMethod === 'COD' ? 'COD' : ''),
          amount: finalPayable,
          walletAmountUsed: sahooMoneyApplied
        },
        address: effectiveAddress,
        deliveryDetails: {
          recipientName: currentAddress?.name || 'Customer',
          contactPhone: currentAddress?.phone || '8763332962',
          address: effectiveAddress,
          landmark: '',
          deliveryInstructions: deliveryNote,
          deliveryStatus: 'Confirmed'
        },
        deliveryInstructions: deliveryNote,
        cookingInstruction: cookingInstruction || 'Pack securely in traditional sweet box',
        partner: {
          name: orderFulfillmentType === 'Pickup' ? 'Store Counter Desk' : 'Ramesh Kumar',
          phone: outlet.phone || '+91 8763332962',
          rating: 4.9,
          deliveries: '1,420+',
          avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
          badge: orderFulfillmentType === 'Pickup' ? 'Express Counter Pickup' : 'Vaccinated • Mask & Sanitizer Checked'
        },
        estimatedMinutes: orderFulfillmentType === 'Pickup' ? 15 : 25
      };
    },
    [
      safeCartData,
      cookingInstruction,
      currentAddress,
      customDeliveryNote,
      deliveryFee,
      earnableRewardPoints,
      effectiveTip,
      finalPayable,
      itemTotal,
      orderFulfillmentType,
      orderTimingType,
      platformFee,
      sahooMoneyApplied,
      scheduledForInput,
      selectedInstructions,
      selectedOutlet,
      totalDiscount
    ]
  );

  const finalizeConfirmedOrder = useCallback(
    (savedOrder: any, updatedMenu?: any[]) => {
      if (isSuccessScreen) return;
      setPaymentSession((prev) => (prev ? { ...prev, status: 'PAID' } : null));

      if (sahooMoneyApplied > 0 && onDeductSahooMoney) {
        onDeductSahooMoney(sahooMoneyApplied);
      }
      if (onEarnRewardPoints) {
        onEarnRewardPoints(earnableRewardPoints);
      }

      setIsProcessing(false);
      setIsSuccessScreen(true);

      setTimeout(() => {
        onOrderSuccess(savedOrder, updatedMenu);
        onClearCart();
        setIsSuccessScreen(false);
        setCheckoutStep('cart');
        setPaymentSession(null);
        setUtrInput('');
        onClose();
      }, 1400);
    },
    [
      earnableRewardPoints,
      isSuccessScreen,
      onClearCart,
      onClose,
      onDeductSahooMoney,
      onEarnRewardPoints,
      onOrderSuccess,
      sahooMoneyApplied
    ]
  );

  const startOnlinePaymentSession = useCallback(
    async (method: string, channel: string, customVpa = '') => {
      if (safeCartData.length === 0 || isInitiatingPayment || finalPayable <= 0) return;

      setCheckoutError('');
      setIsInitiatingPayment(true);
      setCustomQrFailed(false);
      setUtrInput('');

      const draft = buildOrderDraft(method, channel);
      const res = await initiatePaymentApi({
        paymentMethod: method,
        paymentChannel: channel,
        upiId: customVpa,
        amount: finalPayable,
        orderDraft: draft
      });

      setIsInitiatingPayment(false);

      if (!res?.success) {
        setCheckoutError(res?.message || 'Unable to start payment session. Please check stock or retry.');
        return;
      }

      const expMs = res.expiresAt ? new Date(res.expiresAt).getTime() : Date.now() + 5 * 60 * 1000;
      setQrTimer(300);
      setPaymentSession({
        paymentId: res.paymentId,
        method,
        channel,
        amount: res.amount ?? finalPayable,
        merchantUpiId: res.merchantUpiId || selectedOutlet?.upiId || 'paytmqr5o31tt@ptys',
        qrPayload: res.qrPayload || `upi://pay?pa=paytmqr5o31tt@ptys&pn=Sahoo%20Sweets&am=${finalPayable.toFixed(2)}&cu=INR`,
        status: 'PENDING',
        expiresAt: expMs
      });
    },
    [buildOrderDraft, safeCartData.length, finalPayable, isInitiatingPayment, selectedOutlet?.upiId]
  );

  // Auto-generate 5-minute QR Code when entering QR_CODE option
  useEffect(() => {
    if (
      isOpen &&
      checkoutStep === 'payment' &&
      paymentMethod === 'QR_CODE' &&
      finalPayable > 0 &&
      !paymentSession &&
      !isInitiatingPayment &&
      !isSuccessScreen
    ) {
      startOnlinePaymentSession('QR_CODE', 'QR Code (UPI Scan)');
    }
  }, [
    isOpen,
    checkoutStep,
    paymentMethod,
    finalPayable,
    paymentSession,
    isInitiatingPayment,
    isSuccessScreen,
    startOnlinePaymentSession
  ]);

  // Live 5-minute countdown + 3-second polling for payment confirmation
  useEffect(() => {
    if (!isOpen || !paymentSession || paymentSession.status !== 'PENDING' || isSuccessScreen) return;

    const tickId = setInterval(() => {
      const secs = Math.max(0, Math.ceil((paymentSession.expiresAt - Date.now()) / 1000));
      setQrTimer(secs);
      if (secs <= 0) {
        setPaymentSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : null));
      }
    }, 1000);

    const pollId = setInterval(async () => {
      const statusRes = await checkPaymentStatusApi(paymentSession.paymentId);
      if (statusRes?.status === 'PAID' && statusRes?.order) {
        finalizeConfirmedOrder(statusRes.order, statusRes.updatedMenu);
      } else if (statusRes?.status === 'EXPIRED') {
        setQrTimer(0);
        setPaymentSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : null));
      }
    }, 3000);

    return () => {
      clearInterval(tickId);
      clearInterval(pollId);
    };
  }, [isOpen, paymentSession, isSuccessScreen, finalizeConfirmedOrder]);

  if (!isOpen) return null;

  const deliveryTags = [
    { id: 'door', label: 'Leave at the door', icon: '🚪' },
    { id: 'nocall', label: 'Avoid calling', icon: '🔕' },
    { id: 'security', label: 'Leave with security', icon: '🛡️' },
    { id: 'bell', label: 'Ring the bell', icon: '🔔' },
    { id: 'pet', label: 'Beware of pets', icon: '🐕' }
  ];

  const toggleDeliveryTag = (tagLabel: string) => {
    setSelectedInstructions((prev) =>
      prev.includes(tagLabel) ? prev.filter((t) => t !== tagLabel) : [...prev, tagLabel]
    );
  };

  const applyCoupon = (code: string) => {
    const cleanCode = code.trim().toUpperCase();
    setCouponError('');
    setCouponSuccessMsg('');

    if (cleanCode === 'SAHOO50' || cleanCode === 'SAHOO') {
      if (itemTotal < 250) {
        setCouponError('Minimum order amount for SAHOO50 is ₹250');
        return;
      }
      setAppliedCoupon({ code: 'SAHOO50', discount: 50, label: 'Flat ₹50 OFF with Sahoo Welcome' });
      setCouponSuccessMsg('🎉 "SAHOO50" applied! You saved ₹50');
    } else if (cleanCode === 'SWEET100' || cleanCode === 'FESTIVE100') {
      if (itemTotal < 599) {
        setCouponError('Minimum order amount for SWEET100 is ₹599');
        return;
      }
      setAppliedCoupon({ code: 'SWEET100', discount: 100, label: 'Festive ₹100 OFF on Sweets' });
      setCouponSuccessMsg('🎉 "SWEET100" applied! You saved ₹100');
    } else if (cleanCode === 'FREEDEL') {
      setAppliedCoupon({ code: 'FREEDEL', discount: 35, label: 'Free Delivery on your order' });
      setCouponSuccessMsg('🎉 "FREEDEL" applied! ₹35 delivery fee waived');
    } else {
      setCouponError('Invalid coupon code. Try SAHOO50 or FREEDEL');
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponSuccessMsg('');
    setCouponError('');
  };

  const handleSelectTip = (amount: number) => {
    if (selectedTip === amount) {
      setSelectedTip(0);
    } else {
      setSelectedTip(amount);
      setShowCustomTip(false);
    }
  };

  const handleCustomTipApply = () => {
    const val = parseInt(customTipInput, 10);
    if (!isNaN(val) && val > 0) {
      setSelectedTip(val);
      setShowCustomTip(false);
    }
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleProceedToPayment = () => {
    if (safeCartData.length === 0) return;
    setCheckoutError('');
    if (orderTimingType === 'Scheduled') {
      const dt = new Date(scheduledForInput);
      if (!scheduledForInput || Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now() + 5 * 60 * 1000) {
        setCheckoutError('Please pick a future date & time slot (at least 10 minutes ahead) for a Scheduled order.');
        return;
      }
    }
    if (orderFulfillmentType === 'Delivery' && !currentAddress?.address) {
      setCheckoutError('Please select or add a delivery address.');
      return;
    }
    setCheckoutStep('payment');
  };

  const handleConfirmImmediateOrder = async () => {
    if (safeCartData.length === 0 || isProcessing) return;

    const isZeroWallet = sahooMoneyApplied > 0 && finalPayable === 0;
    const effectiveMethod = isZeroWallet ? 'WALLET_INTERNAL' : 'COD';
    const channelLabel = isZeroWallet ? `Sahoo Money Wallet (₹${sahooMoneyApplied})` : 'Cash on Delivery (COD)';

    setCheckoutError('');
    setIsProcessing(true);

    const orderDraft = buildOrderDraft(effectiveMethod, channelLabel, isZeroWallet ? 'SAHOO-WALLET' : 'COD');
    let savedOrder = orderDraft;

    if (onPlaceOrder) {
      const result = await onPlaceOrder(orderDraft);
      if (!result || !result.success) {
        setIsProcessing(false);
        setCheckoutError(result?.message || 'Unable to confirm order. Please check stock or connection.');
        return;
      }
      if (result.order) savedOrder = result.order;
    }

    finalizeConfirmedOrder(savedOrder);
  };

  const handleVerifyOnlinePayment = async () => {
    if (!paymentSession || isProcessing) return;
    if (paymentSession.status === 'EXPIRED' || qrTimer <= 0) {
      setCheckoutError('This 5-minute payment session has expired. Please regenerate a fresh QR/UPI session.');
      return;
    }

    const cleanUtr = utrInput.trim();
    if (cleanUtr.length < 6) {
      setCheckoutError('Please enter your UPI Transaction ID / UTR Reference (min. 6 characters) after paying to verify.');
      return;
    }

    setCheckoutError('');
    setIsProcessing(true);

    const verifyRes = await verifyPaymentApi(paymentSession.paymentId, cleanUtr);
    setIsProcessing(false);

    if (!verifyRes?.success || verifyRes.status !== 'PAID' || !verifyRes.order) {
      if (verifyRes?.code === 'PAYMENT_EXPIRED') {
        setQrTimer(0);
        setPaymentSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : null));
      }
      setCheckoutError(verifyRes?.message || 'Payment not verified yet. Please check your UTR/Transaction ID and retry.');
      return;
    }

    finalizeConfirmedOrder(verifyRes.order, verifyRes.updatedMenu);
  };

  const handleBottomPaymentAction = () => {
    if (sahooMoneyApplied > 0 && finalPayable === 0) {
      handleConfirmImmediateOrder();
      return;
    }
    if (paymentMethod === 'COD') {
      handleConfirmImmediateOrder();
      return;
    }
    if (paymentSession && paymentSession.status === 'PENDING') {
      handleVerifyOnlinePayment();
      return;
    }
    if (paymentSession && paymentSession.status === 'EXPIRED') {
      startOnlinePaymentSession(
        paymentMethod,
        paymentMethod === 'QR_CODE' ? 'QR Code (UPI Scan)' : `UPI (${customUpiId && isUpiVerified ? customUpiId : selectedUpiApp})`,
        customUpiId
      );
      return;
    }
    const channelLabel =
      paymentMethod === 'QR_CODE'
        ? 'QR Code (UPI Scan)'
        : `UPI (${customUpiId && isUpiVerified ? customUpiId : selectedUpiApp})`;
    startOnlinePaymentSession(paymentMethod, channelLabel, customUpiId);
  };

  const applyQuickSlot = (minutesFromNow: number, tomorrowHour?: number) => {
    let target = new Date(Date.now() + minutesFromNow * 60 * 1000);
    if (tomorrowHour !== undefined) {
      target = new Date();
      target.setDate(target.getDate() + 1);
      target.setHours(tomorrowHour, 0, 0, 0);
    }
    const formatted = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setScheduledForInput(formatted);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-end sm:justify-center p-0 sm:p-4 transition-all">
      <div className="bg-white w-full sm:max-w-xl h-full sm:h-auto sm:max-h-[92vh] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden relative">
        {/* SUCCESS OVERLAY */}
        {isSuccessScreen && (
          <div className="absolute inset-0 z-50 bg-white flex flex-col items-center justify-center p-6 text-center space-y-4">
            <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center animate-bounce shadow-lg">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-orange-600 bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
                {selectedOutlet?.name || 'SAHOO SWEETS'} ORDER CONFIRMED
              </span>
              <h3 className="text-2xl font-black text-gray-900 pt-2">Order Placed Successfully!</h3>
              <p className="text-xs text-gray-500 max-w-xs mx-auto">
                {orderFulfillmentType === 'Pickup'
                  ? `Kitchen is preparing your pickup order at ${selectedOutlet?.address || DEFAULT_OUTLET.address}.`
                  : 'Kitchen has accepted your order. Launching live delivery tracking...'}
              </p>
            </div>
            <div className="w-48 bg-gray-100 rounded-full h-1.5 overflow-hidden">
              <div className="bg-orange-500 h-full animate-pulse w-full"></div>
            </div>
          </div>
        )}

        {/* TOP HEADER */}
        <div className="bg-white border-b px-5 py-4 flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center font-black shadow-md shadow-orange-500/30">
              {orderFulfillmentType === 'Pickup' ? '🏪' : '🛵'}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-black text-gray-900">{selectedOutlet?.name || 'SAHOO SWEETS'}</h2>
                <span className="bg-orange-50 text-orange-600 border border-orange-200 font-extrabold text-[10px] px-2 py-0.5 rounded-full flex items-center">
                  <Clock className="w-3 h-3 mr-1 text-orange-500" /> {orderFulfillmentType === 'Pickup' ? '15 MINS PICKUP' : '25 MINS'}
                </span>
              </div>
              <p className="text-[11px] text-gray-500 font-medium truncate max-w-[230px] sm:max-w-xs">
                {selectedOutlet?.address || DEFAULT_OUTLET.address}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STEP TABS: 1. CART & ORDER FACTORY | 2. PAYMENT */}
        <div className="bg-gray-50 border-b flex px-5 py-2.5 space-x-3 text-xs font-black shrink-0">
          <button
            onClick={() => setCheckoutStep('cart')}
            className={`flex-1 py-2 rounded-xl text-center transition cursor-pointer flex items-center justify-center space-x-1.5 ${
              checkoutStep === 'cart'
                ? 'bg-white text-orange-600 shadow-sm border border-orange-200'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>1. Review & Order Type</span>
            <span className="bg-orange-100 text-orange-800 text-[10px] px-1.5 py-0.2 rounded-full">
              {totalCount}
            </span>
          </button>

          <button
            onClick={handleProceedToPayment}
            disabled={safeCartData.length === 0}
            className={`flex-1 py-2 rounded-xl text-center transition cursor-pointer flex items-center justify-center space-x-1.5 ${
              checkoutStep === 'payment'
                ? 'bg-white text-orange-600 shadow-sm border border-orange-200'
                : 'text-gray-500 hover:text-gray-800 disabled:opacity-40'
            }`}
          >
            <span>2. Payment Options</span>
            <span className="text-[10px] text-emerald-600 font-extrabold">₹{finalPayable}</span>
          </button>
        </div>

        {/* SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#f6f7f9]">
          {/* STEP 1 */}
          {checkoutStep === 'cart' && (
            <>
              {/* ORDER FACTORY SELECTOR: DELIVERY vs PICKUP & NOW vs SCHEDULED */}
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderFulfillmentType('Delivery')}
                    className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                      orderFulfillmentType === 'Delivery'
                        ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <span>🛵</span>
                    <span>Home Delivery</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFulfillmentType('Pickup')}
                    className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                      orderFulfillmentType === 'Pickup'
                        ? 'bg-black text-amber-400 border-black shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Store Pickup (Free)</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderTimingType('Now')}
                    className={`p-2 rounded-xl border text-[11px] font-black flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                      orderTimingType === 'Now'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Order Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderTimingType('Scheduled')}
                    className={`p-2 rounded-xl border text-[11px] font-black flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                      orderTimingType === 'Scheduled'
                        ? 'bg-amber-500 text-black border-amber-500 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Schedule Slot</span>
                  </button>
                </div>

                {orderTimingType === 'Scheduled' && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                    <label className="block text-[10px] font-black uppercase text-amber-950">
                      Select Scheduled Date & Time:
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduledForInput}
                      onChange={(e) => setScheduledForInput(e.target.value)}
                      className="w-full text-xs font-bold px-3 py-2 bg-white border border-amber-300 rounded-xl focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyQuickSlot(120)}
                        className="text-[10px] font-bold px-2 py-1 bg-white border border-amber-300 rounded-lg cursor-pointer hover:bg-amber-100"
                      >
                        In 2 Hours
                      </button>
                      <button
                        type="button"
                        onClick={() => applyQuickSlot(0, 9)}
                        className="text-[10px] font-bold px-2 py-1 bg-white border border-amber-300 rounded-lg cursor-pointer hover:bg-amber-100"
                      >
                        Tomorrow 9 AM
                      </button>
                      <button
                        type="button"
                        onClick={() => applyQuickSlot(0, 18)}
                        className="text-[10px] font-bold px-2 py-1 bg-white border border-amber-300 rounded-lg cursor-pointer hover:bg-amber-100"
                      >
                        Tomorrow 6 PM
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* ADDRESS CARD (Delivery Address vs Store Pickup Counter) */}
              {orderFulfillmentType === 'Pickup' ? (
                <div className="bg-white rounded-2xl p-4 shadow-xs border border-amber-300 space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <Store className="w-4 h-4 text-orange-600" />
                    <h4 className="text-xs font-black uppercase text-gray-900 tracking-wider">
                      Store Pickup Counter ({selectedOutlet?.name || 'Sahoo Sweets'})
                    </h4>
                  </div>
                  <p className="text-xs font-semibold text-gray-700">
                    {selectedOutlet?.address || DEFAULT_OUTLET.address}
                  </p>
                  <p className="text-[11px] font-bold text-emerald-700">
                    ✓ Zero delivery fee • Helpline: {selectedOutlet?.phone || '+91 8763332962'}
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-3">
                      <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 mt-0.5">
                        <Home className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h4 className="text-xs font-black uppercase text-gray-900 tracking-wider">
                            Deliver To: {currentAddress?.name || 'Customer'}
                          </h4>
                          <span className="bg-gray-100 text-gray-600 text-[9px] font-bold px-1.5 py-0.5 rounded">
                            Home
                          </span>
                        </div>
                        <p className="text-xs font-medium text-gray-600 mt-1 leading-snug">
                          {currentAddress?.address}, {currentAddress?.city} - {currentAddress?.pin}
                        </p>
                        <p className="text-[11px] font-bold text-gray-500 mt-0.5">
                          📞 {currentAddress?.phone || '+91 8763332962'}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowAddressPicker(!showAddressPicker)}
                      className="text-xs font-black text-orange-600 hover:text-orange-700 uppercase tracking-wider px-2 py-1 rounded-lg hover:bg-orange-50 transition cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  {showAddressPicker && (
                    <div className="border-t pt-3 space-y-2 mt-2">
                      <p className="text-[10px] font-black uppercase text-gray-400">Select Saved Address:</p>
                      {(addressList || []).map((addr) => (
                        <div
                          key={addr.id}
                          onClick={() => {
                            onSelectAddress(addr.id);
                            setShowAddressPicker(false);
                          }}
                          className={`p-2.5 rounded-xl border text-xs cursor-pointer transition flex items-center justify-between ${
                            addr.id === currentAddress?.id
                              ? 'bg-orange-50/60 border-orange-400 text-orange-900 font-bold'
                              : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          <div>
                            <p className="font-extrabold">
                              {addr.name} ({addr.city})
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {addr.address} - {addr.pin}
                            </p>
                          </div>
                          {addr.id === currentAddress?.id && (
                            <span className="text-[9px] font-black bg-orange-600 text-white px-2 py-0.5 rounded-full">
                              SELECTED
                            </span>
                          )}
                        </div>
                      ))}
                      <button
                        onClick={() => {
                          setShowAddressPicker(false);
                          onAddNewAddressModal();
                        }}
                        className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition cursor-pointer"
                      >
                        + Add New Delivery Address
                      </button>
                    </div>
                  )}

                  <div className="border-t pt-3 space-y-2">
                    <p className="text-[11px] font-extrabold text-gray-700 flex items-center">
                      <span>Delivery Instructions</span>
                      <span className="text-[10px] text-gray-400 ml-1.5 font-normal">(Optional)</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {deliveryTags.map((tag) => {
                        const isSelected = selectedInstructions.includes(tag.label);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleDeliveryTag(tag.label)}
                            className={`text-xs px-2.5 py-1.5 rounded-xl border flex items-center space-x-1.5 transition cursor-pointer ${
                              isSelected
                                ? 'bg-orange-500 border-orange-500 text-white font-bold shadow-xs'
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            <span>{tag.icon}</span>
                            <span>{tag.label}</span>
                            {isSelected && <Check className="w-3 h-3 ml-0.5" />}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={customDeliveryNote}
                      onChange={(e) => setCustomDeliveryNote(e.target.value)}
                      placeholder="e.g. Near PNB Gop, call before reaching..."
                      className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-orange-500 bg-gray-50/50"
                    />
                  </div>
                </div>
              )}

              {/* CART ITEMS */}
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-3">
                <div className="flex items-center justify-between border-b pb-2.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-gray-800">
                    Order Items ({totalCount})
                  </h4>
                  <span className="text-[11px] text-emerald-700 font-extrabold bg-emerald-50 px-2 py-0.5 rounded-md flex items-center space-x-1">
                    <VegBadge size="sm" />
                    <span>100% Pure Desi Ghee & Fresh</span>
                  </span>
                </div>

                {safeCartData.length === 0 ? (
                  <div className="py-8 text-center text-gray-400 space-y-2">
                    <p className="text-xs font-bold">Your cart is empty.</p>
                    <p className="text-[11px]">Add delicious sweets or snacks from the menu</p>
                  </div>
                ) : (
                  <div className="space-y-3 divide-y divide-gray-100">
                    {safeCartData.map((item, idx) => (
                      <div key={idx} className="pt-2.5 first:pt-0 flex items-center justify-between gap-3">
                        <div className="flex items-center space-x-2.5 overflow-hidden">
                          <VegBadge size="md" />
                          <div className="overflow-hidden">
                            <h5 className="text-xs font-black text-gray-900 truncate">{item.name}</h5>
                            <p className="text-xs font-extrabold text-orange-600 mt-0.5">
                              ₹{item.price * item.qty}
                              <span className="text-[10px] text-gray-400 font-normal ml-1.5">(₹{item.price} each)</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 bg-white px-2.5 py-1 rounded-xl border border-gray-200 shadow-xs shrink-0">
                          <button
                            onClick={() => onUpdateQty(item.name, -1)}
                            className="w-5 h-5 flex items-center justify-center font-black text-gray-600 hover:text-orange-600 hover:bg-orange-50 rounded cursor-pointer transition"
                          >
                            -
                          </button>
                          <span className="text-xs font-black text-orange-600 min-w-[16px] text-center">{item.qty}</span>
                          <button
                            onClick={() => onUpdateQty(item.name, 1)}
                            className="w-5 h-5 flex items-center justify-center font-black text-gray-600 hover:text-orange-600 hover:bg-orange-50 rounded cursor-pointer transition"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border-t pt-2.5">
                  <input
                    type="text"
                    value={cookingInstruction}
                    onChange={(e) => setCookingInstruction(e.target.value)}
                    placeholder="📝 Any packaging note? (e.g. Extra sweet box packing, spoons...)"
                    className="w-full text-xs p-2.5 border border-dashed border-gray-300 rounded-xl focus:outline-none focus:border-orange-500 bg-white"
                  />
                </div>
              </div>

              {/* COUPONS */}
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-6 h-6 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center">
                      <Percent className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-black uppercase text-gray-800 tracking-wider">Apply Coupon / Offer</span>
                  </div>
                  {appliedCoupon && (
                    <button onClick={removeCoupon} className="text-xs font-extrabold text-rose-600 hover:underline cursor-pointer">
                      Remove
                    </button>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <p className="text-xs font-black text-emerald-800">{appliedCoupon.code} APPLIED</p>
                        <p className="text-[10px] text-emerald-600">{couponSuccessMsg || appliedCoupon.label}</p>
                      </div>
                    </div>
                    <span className="text-xs font-black text-emerald-700">-₹{appliedCoupon.discount}</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex space-x-2">
                      <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                        placeholder="Enter coupon code (e.g. SAHOO50)"
                        className="flex-1 text-xs px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-orange-500 uppercase font-bold"
                      />
                      <button
                        onClick={() => applyCoupon(couponCode)}
                        className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl shadow-xs transition cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {couponError && (
                      <p className="text-[11px] font-bold text-rose-600 flex items-center">
                        <AlertCircle className="w-3.5 h-3.5 mr-1 shrink-0" /> {couponError}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button onClick={() => applyCoupon('SAHOO50')} className="text-[10px] font-bold px-2 py-1 bg-amber-50 text-amber-900 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer">
                        <Tag className="w-2.5 h-2.5 inline mr-1" />SAHOO50 (₹50 OFF on ₹250+)
                      </button>
                      <button onClick={() => applyCoupon('FREEDEL')} className="text-[10px] font-bold px-2 py-1 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer">
                        FREEDEL (Free Delivery)
                      </button>
                      <button onClick={() => applyCoupon('SWEET100')} className="text-[10px] font-bold px-2 py-1 bg-orange-50 text-orange-900 border border-orange-200 rounded-lg hover:bg-orange-100 cursor-pointer">
                        SWEET100 (₹100 OFF on ₹599+)
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* TIP PARTNER (Only for Delivery) */}
              {orderFulfillmentType === 'Delivery' && (
                <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-2.5">
                  <div className="flex items-center space-x-2">
                    <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                    <h4 className="text-xs font-black uppercase text-gray-800 tracking-wider">Tip Your Delivery Partner</h4>
                  </div>
                  <div className="flex items-center space-x-2">
                    {[10, 20, 30, 50].map((amt) => (
                      <button
                        key={amt}
                        onClick={() => handleSelectTip(amt)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                          selectedTip === amt ? 'bg-orange-500 border-orange-500 text-white shadow-xs' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        ₹{amt}
                      </button>
                    ))}
                    <button
                      onClick={() => setShowCustomTip(!showCustomTip)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        showCustomTip ? 'bg-orange-50 border-orange-400 text-orange-600' : 'bg-white border-gray-200 text-gray-700'
                      }`}
                    >
                      Custom
                    </button>
                  </div>
                  {showCustomTip && (
                    <div className="flex space-x-2 pt-1">
                      <input
                        type="number"
                        value={customTipInput}
                        onChange={(e) => setCustomTipInput(e.target.value)}
                        placeholder="Enter tip amount (₹)"
                        className="flex-1 text-xs px-3 py-1.5 border border-gray-200 rounded-xl focus:outline-none focus:border-orange-500"
                      />
                      <button onClick={handleCustomTipApply} className="px-3 py-1.5 bg-orange-500 text-white font-bold text-xs rounded-xl cursor-pointer">
                        Set Tip
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* SAHOO MONEY WALLET TOGGLE */}
              <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-2xl p-4 shadow-xs border border-orange-200 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center font-black text-lg shadow-sm">
                    👛
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="text-xs font-black uppercase text-gray-900 tracking-wider">Use Sahoo Money</h4>
                      <span className="text-[9px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        ₹{sahooMoneyBalance} Available
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 mt-0.5">
                      {sahooMoneyBalance > 0
                        ? `Apply up to ₹${Math.min(sahooMoneyBalance, subtotalBeforeWallet)} instant wallet cash`
                        : 'Recharge wallet or convert partner rewards'}
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={useSahooMoney && sahooMoneyBalance > 0}
                  disabled={sahooMoneyBalance <= 0}
                  onChange={(e) => setUseSahooMoney(e.target.checked)}
                  className="w-5 h-5 accent-orange-500 cursor-pointer"
                />
              </div>

              {/* BILL DETAILS */}
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-2.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-gray-800 border-b pb-2">Bill Details</h4>
                <div className="space-y-1.5 text-xs text-gray-600">
                  <div className="flex justify-between font-semibold">
                    <span>Item Total ({totalCount} items)</span>
                    <span className="font-extrabold text-gray-900">₹{itemTotal}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>{orderFulfillmentType === 'Pickup' ? 'Store Pickup Fee' : 'Delivery Fee'}</span>
                    {isFreeDelivery ? (
                      <span className="text-emerald-600 font-extrabold">FREE</span>
                    ) : (
                      <span className="font-bold text-gray-900">₹{deliveryFee}</span>
                    )}
                  </div>
                  {effectiveTip > 0 && (
                    <div className="flex justify-between font-semibold text-orange-600">
                      <span>Delivery Partner Tip</span>
                      <span className="font-extrabold">₹{effectiveTip}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold">
                    <span>Platform Fee</span>
                    <span className="font-extrabold text-gray-900">₹{platformFee}</span>
                  </div>
                  {totalDiscount > 0 && (
                    <div className="flex justify-between font-bold text-emerald-600">
                      <span>Discount Savings</span>
                      <span>-₹{totalDiscount}</span>
                    </div>
                  )}
                  {sahooMoneyApplied > 0 && (
                    <div className="flex justify-between font-extrabold text-orange-600">
                      <span>Sahoo Money Applied</span>
                      <span>-₹{sahooMoneyApplied}</span>
                    </div>
                  )}
                  <div className="border-t border-dashed pt-2.5 flex justify-between items-center text-sm font-black text-gray-900">
                    <span className="text-base">TO PAY</span>
                    <span className="text-lg font-black text-orange-600">₹{finalPayable}</span>
                  </div>
                </div>

                {totalSavings > 0 && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-black p-2.5 rounded-xl flex items-center justify-between">
                    <span className="flex items-center">
                      <Sparkles className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Total Savings on this order
                    </span>
                    <span>₹{totalSavings}</span>
                  </div>
                )}

                <div className="pt-1 flex items-start space-x-1.5 text-[10px] text-gray-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Cancellation Policy:</strong> 100% refund available if cancelled before kitchen prepares your sweets.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* STEP 2: MODULAR PAYMENT STRATEGY (QR_CODE, UPI, COD — CARD REMOVED) */}
          {checkoutStep === 'payment' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase text-gray-400">
                    {orderFulfillmentType} • {orderTimingType}
                  </p>
                  <h3 className="text-2xl font-black text-orange-600">₹{finalPayable}</h3>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-extrabold bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full">
                    🛡️ Secure Checkout
                  </span>
                  <p className="text-[10px] text-gray-400 mt-1">
                    {totalCount} items • {orderFulfillmentType === 'Pickup' ? 'Store Counter' : currentAddress?.city || 'Puri'}
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 space-y-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-gray-800">
                  Choose Payment Method
                </h4>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'QR_CODE' as const, label: 'QR Code (5-Min)', icon: '📷' },
                    { id: 'UPI' as const, label: 'UPI App / ID', icon: '⚡' },
                    { id: 'COD' as const, label: 'Cash on Delivery', icon: '💵' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(m.id);
                        setPaymentSession(null);
                        setCheckoutError('');
                        setUtrInput('');
                      }}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                        paymentMethod === m.id
                          ? 'border-orange-500 bg-orange-50/50 shadow-xs'
                          : 'border-gray-200 bg-white hover:bg-gray-50'
                      }`}
                    >
                      <span className="text-lg">{m.icon}</span>
                      <p className={`text-xs font-black mt-1 ${paymentMethod === m.id ? 'text-orange-600' : 'text-gray-800'}`}>
                        {m.label}
                      </p>
                    </button>
                  ))}
                </div>

                {/* 1. CLEAN SQUARE QR CODE ONLY (5-MIN TIMER + AUTO-POLLING) */}
                {paymentMethod === 'QR_CODE' && (
                  <div className="border-t pt-4 space-y-3">
                    {finalPayable === 0 ? (
                      <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-2">
                        <p className="text-xs font-black text-emerald-900">✓ Fully covered by Sahoo Money Wallet (₹0 payable)</p>
                        <button
                          type="button"
                          onClick={handleConfirmImmediateOrder}
                          disabled={isProcessing}
                          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl cursor-pointer"
                        >
                          Confirm Order Instantly
                        </button>
                      </div>
                    ) : isInitiatingPayment ? (
                      <div className="p-8 bg-gray-50 border border-gray-200 rounded-2xl flex flex-col items-center justify-center space-y-2">
                        <Loader2 className="w-7 h-7 animate-spin text-orange-600" />
                        <p className="text-xs font-black text-gray-800">Generating 5-Minute Square QR Code...</p>
                      </div>
                    ) : paymentSession?.status === 'EXPIRED' ? (
                      <div className="p-5 bg-rose-50 border-2 border-rose-200 rounded-2xl text-center space-y-3">
                        <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                          <Clock className="w-6 h-6" />
                        </div>
                        <div>
                          <h5 className="text-sm font-black text-rose-900">QR Code Expired (05:00 Elapsed)</h5>
                          <p className="text-[11px] text-rose-700 mt-1">
                            No order was placed. Regenerate a fresh 5-minute QR or switch to UPI / Cash on Delivery.
                          </p>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <button
                            type="button"
                            onClick={() => startOnlinePaymentSession('QR_CODE', 'QR Code (UPI Scan)')}
                            className="flex-1 py-2.5 px-3 bg-orange-500 hover:bg-orange-600 text-white text-xs font-black rounded-xl cursor-pointer flex items-center justify-center space-x-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Regenerate 5-Min QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod('COD');
                              setPaymentSession(null);
                              setCheckoutError('');
                            }}
                            className="flex-1 py-2.5 px-3 bg-black hover:bg-gray-800 text-amber-400 text-xs font-black rounded-xl cursor-pointer"
                          >
                            Switch to COD
                          </button>
                        </div>
                      </div>
                    ) : paymentSession ? (
                      <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/70 text-center space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center space-x-1.5 bg-amber-100 text-amber-950 px-3 py-1 rounded-full text-xs font-black">
                            <Timer className="w-3.5 h-3.5 text-orange-600" />
                            <span>{formatTimer(qrTimer)}</span>
                          </span>
                          <span className="inline-flex items-center space-x-1 text-[10px] font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Awaiting Payment</span>
                          </span>
                        </div>

                        {/* CLEAN SQUARE QR ONLY — No poster, no cashback banner, no extra framing */}
                        <div className="w-48 h-48 bg-white p-2 mx-auto rounded-xl border border-gray-200 flex items-center justify-center">
                          {!customQrFailed ? (
                            <img
                              src="/sahoo-qr.png"
                              alt="UPI QR"
                              onError={() => setCustomQrFailed(true)}
                              className="w-44 h-44 object-contain"
                            />
                          ) : generatedQrDataUrl ? (
                            <img
                              src={generatedQrDataUrl}
                              alt="UPI QR"
                              className="w-44 h-44 object-contain"
                            />
                          ) : (
                            <QrCode className="w-36 h-36 text-gray-900" />
                          )}
                        </div>

                        <div className="space-y-0.5">
                          <p className="text-xs font-black text-gray-900">
                            Pay ₹{paymentSession.amount} to{' '}
                            <span className="font-mono text-orange-600">{paymentSession.merchantUpiId}</span>
                          </p>
                          {paymentSession.qrPayload && (
                            <a
                              href={paymentSession.qrPayload}
                              className="inline-flex items-center space-x-1 text-[11px] font-black text-orange-600 hover:underline pt-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open in Installed UPI App</span>
                            </a>
                          )}
                        </div>

                        <div className="pt-2 border-t border-gray-200 space-y-2 text-left">
                          <label className="block text-[10px] font-black uppercase text-gray-700">
                            Enter 12-Digit UPI Ref / UTR Number after paying:
                          </label>
                          <div className="flex space-x-2">
                            <input
                              type="text"
                              value={utrInput}
                              onChange={(e) => {
                                setUtrInput(e.target.value);
                                if (checkoutError) setCheckoutError('');
                              }}
                              placeholder="e.g. 432198765432"
                              className="flex-1 text-xs px-3 py-2.5 bg-white border border-gray-300 rounded-xl focus:outline-none focus:border-orange-500 font-mono font-bold"
                            />
                            <button
                              type="button"
                              onClick={handleVerifyOnlinePayment}
                              disabled={isProcessing}
                              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow cursor-pointer disabled:opacity-50"
                            >
                              {isProcessing ? 'Verifying...' : 'Verify & Confirm'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startOnlinePaymentSession('QR_CODE', 'QR Code (UPI Scan)')}
                        className="w-full py-3 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl cursor-pointer"
                      >
                        Generate 5-Minute QR Code (₹{finalPayable})
                      </button>
                    )}
                  </div>
                )}

                {/* 2. UPI APPS & UPI ID */}
                {paymentMethod === 'UPI' && (
                  <div className="border-t pt-4 space-y-4">
                    {paymentSession && paymentSession.method === 'UPI' ? (
                      paymentSession.status === 'EXPIRED' ? (
                        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-2.5">
                          <p className="text-xs font-black text-rose-900">UPI Session Expired (05:00 elapsed)</p>
                          <button
                            type="button"
                            onClick={() =>
                              startOnlinePaymentSession(
                                'UPI',
                                `UPI (${customUpiId && isUpiVerified ? customUpiId : selectedUpiApp})`,
                                customUpiId
                              )
                            }
                            className="w-full py-2.5 bg-orange-500 text-white text-xs font-black rounded-xl cursor-pointer"
                          >
                            Retry UPI Payment
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 bg-orange-50/50 border-2 border-orange-300 rounded-2xl space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                              <Smartphone className="w-4 h-4 text-orange-600" />
                              <span className="text-xs font-black text-gray-900">Complete Payment on {paymentSession.channel}</span>
                            </div>
                            <span className="text-xs font-black bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full">
                              ⏱ {formatTimer(qrTimer)}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-600">
                            Pay <strong>₹{paymentSession.amount}</strong> to{' '}
                            <strong className="font-mono text-gray-900">{paymentSession.merchantUpiId}</strong>. Order confirms only after payment verification.
                          </p>
                          {paymentSession.qrPayload && (
                            <a
                              href={paymentSession.qrPayload}
                              className="w-full py-2.5 px-4 bg-black hover:bg-gray-800 text-amber-400 font-black text-xs rounded-xl flex items-center justify-center space-x-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Launch {paymentSession.channel} App to Pay ₹{paymentSession.amount}</span>
                            </a>
                          )}
                          <div className="space-y-1.5">
                            <label className="block text-[10px] font-black uppercase text-gray-700">
                              Enter UPI Transaction ID / UTR after payment:
                            </label>
                            <div className="flex space-x-2">
                              <input
                                type="text"
                                value={utrInput}
                                onChange={(e) => {
                                  setUtrInput(e.target.value);
                                  if (checkoutError) setCheckoutError('');
                                }}
                                placeholder="Enter 12-digit UTR / Ref ID"
                                className="flex-1 text-xs px-3 py-2 bg-white border border-gray-300 rounded-xl font-mono font-bold focus:outline-none focus:border-orange-500"
                              />
                              <button
                                type="button"
                                onClick={handleVerifyOnlinePayment}
                                disabled={isProcessing}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl cursor-pointer disabled:opacity-50"
                              >
                                {isProcessing ? 'Verifying...' : 'Verify & Confirm'}
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPaymentSession(null)}
                            className="text-[11px] font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
                          >
                            ← Change UPI App / Method
                          </button>
                        </div>
                      )
                    ) : (
                      <>
                        <div>
                          <p className="text-xs font-extrabold text-gray-700 mb-2">Select Preferred UPI App:</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {['PhonePe', 'Google Pay (GPay)', 'Paytm', 'BHIM UPI'].map((app) => (
                              <button
                                key={app}
                                type="button"
                                onClick={() => setSelectedUpiApp(app)}
                                className={`p-2.5 rounded-xl border text-xs font-black text-center transition cursor-pointer ${
                                  selectedUpiApp === app
                                    ? 'bg-orange-500 border-orange-500 text-white shadow-xs'
                                    : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                                }`}
                              >
                                {app}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-gray-600 uppercase">Or Enter UPI ID (VPA):</label>
                          <div className="flex space-x-2">
                            <input
                              type="text"
                              value={customUpiId}
                              onChange={(e) => {
                                setCustomUpiId(e.target.value);
                                setIsUpiVerified(false);
                              }}
                              placeholder="e.g. mobile@ybl, user@paytm"
                              className="flex-1 text-xs px-3 py-2 border border-gray-200 rounded-xl focus:outline-none focus:border-orange-500 font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (customUpiId.includes('@')) {
                                  setIsUpiVerified(true);
                                } else {
                                  setCheckoutError('Please enter a valid UPI ID (e.g. yourname@ybl)');
                                }
                              }}
                              className={`px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                                isUpiVerified ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                              }`}
                            >
                              {isUpiVerified ? 'Valid VPA ✓' : 'Check'}
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            startOnlinePaymentSession(
                              'UPI',
                              `UPI (${customUpiId && isUpiVerified ? customUpiId : selectedUpiApp})`,
                              customUpiId
                            )
                          }
                          disabled={isInitiatingPayment}
                          className="w-full py-3 px-4 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center space-x-2 transition cursor-pointer disabled:opacity-50"
                        >
                          <Smartphone className="w-4 h-4" />
                          <span>
                            {isInitiatingPayment
                              ? 'Initiating UPI Request...'
                              : `Proceed to Pay ₹${finalPayable} via ${customUpiId && isUpiVerified ? customUpiId : selectedUpiApp}`}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* 3. CASH ON DELIVERY */}
                {paymentMethod === 'COD' && (
                  <div className="border-t pt-4 space-y-3">
                    <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 space-y-2">
                      <p className="text-xs font-black text-amber-900">
                        💵 {orderFulfillmentType === 'Pickup' ? 'Pay at Store Counter' : 'Cash on Delivery (COD)'}
                      </p>
                      <p className="text-[11px] text-amber-800 leading-snug">
                        Pay ₹{finalPayable} via cash or UPI QR upon {orderFulfillmentType === 'Pickup' ? 'counter pickup' : 'delivery'}. Confirmed instantly!
                      </p>
                      <button
                        type="button"
                        onClick={handleConfirmImmediateOrder}
                        disabled={isProcessing}
                        className="w-full mt-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center space-x-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isProcessing ? 'Confirming Order...' : 'Confirm Order Instantly (COD)'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ERROR BANNER */}
        {checkoutError && (
          <div className="mx-5 mb-2 p-3 bg-rose-50 border border-rose-300 rounded-2xl flex items-start space-x-2 shrink-0">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="text-xs font-bold text-rose-800 leading-snug flex-1">{checkoutError}</p>
            <button type="button" onClick={() => setCheckoutError('')} className="text-rose-500 hover:text-rose-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STICKY FOOTER BAR */}
        <div className="bg-white border-t px-5 py-3.5 shrink-0 shadow-lg flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              {checkoutStep === 'cart' ? 'Total Payable' : `Paying via ${paymentMethod}`}
            </span>
            <div className="flex items-center space-x-2">
              <span className="text-xl font-black text-gray-900">₹{finalPayable}</span>
              {totalSavings > 0 && (
                <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                  Saved ₹{totalSavings}
                </span>
              )}
            </div>
          </div>

          {checkoutStep === 'cart' ? (
            <button
              onClick={handleProceedToPayment}
              disabled={safeCartData.length === 0}
              className="px-6 py-3.5 bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-orange-500/25 transition cursor-pointer flex items-center space-x-2 disabled:opacity-40"
            >
              <span>PROCEED TO PAY</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleBottomPaymentAction}
              disabled={isProcessing || isInitiatingPayment}
              className="px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-emerald-600/25 transition cursor-pointer flex items-center space-x-2 disabled:opacity-50"
            >
              {isProcessing ? (
                <span className="flex items-center space-x-2">
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Verifying...</span>
                </span>
              ) : (sahooMoneyApplied > 0 && finalPayable === 0) || paymentMethod === 'COD' ? (
                <span className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>CONFIRM COD ORDER (₹{finalPayable})</span>
                </span>
              ) : paymentSession && paymentSession.status === 'PENDING' ? (
                <span className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>VERIFY PAYMENT ({formatTimer(qrTimer)})</span>
                </span>
              ) : paymentSession && paymentSession.status === 'EXPIRED' ? (
                <span className="flex items-center space-x-2">
                  <RotateCcw className="w-4 h-4" />
                  <span>REGENERATE QR / RETRY</span>
                </span>
              ) : (
                <span className="flex items-center space-x-2">
                  <ArrowRight className="w-4 h-4" />
                  <span>PROCEED TO PAY ₹{finalPayable}</span>
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default CheckoutModal;
