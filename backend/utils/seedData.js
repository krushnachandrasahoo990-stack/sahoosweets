function inferUnitFromLabel(label = '') {
  const l = String(label).toLowerCase();
  if (l.includes('kg')) return 'kg';
  if (l.includes('g')) return 'g';
  if (l.includes('plate')) return 'plate';
  return 'pcs';
}

const PRIMARY_OUTLET = {
  id: 'outlet-1',
  name: 'Sahoo Sweets',
  area: 'Nagapur, Gop',
  address: 'Nagapur, Near Punjab National Bank, Gop, Puri',
  city: 'Puri',
  state: 'Odisha',
  pin: '752110',
  phone: '+91 8763332962',
  email: 'noreply@sahoosweets.in',
  upiId: process.env.MERCHANT_UPI_ID || 'paytmqr5o31tt@ptys',
  isOpen: true,
  isPrimary: true,
  openTime: '06:30 AM',
  closeTime: '10:30 PM',
  deliveryRadiusKm: 12,
  tags: ['nagapur', 'gop', 'puri', 'pnb', 'punjab national bank', 'odisha', 'main store']
};

const rawSeedMenuItems = [
  { id: 'sw1', name: 'Pahala Style Rosgola', category: 'sweets', badge: 'BESTSELLER', rating: 4.9, reviewsCount: 260, reviews: '260+', tags: ['rasgulla', 'rosogolla', 'chhena', 'syrup', 'pahala'], desc: 'Super spongy, melt-in-mouth cottage cheese balls soaked in authentic warm sugar syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQtwZakNUCDCTGm30bOrOk45IbALQwlXluQBXtq3uCQ-w&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw2', name: 'Shahi Gulab Jamun', category: 'sweets', badge: 'HOT SWEET', rating: 4.8, reviewsCount: 190, reviews: '190+', tags: ['gulab jamun', 'khoya', 'cardamom'], desc: 'Deep-fried golden khoya dumplings simmered in fragrant cardamom sugar syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRZI8sJv8_Go96Hn3rFD6JiVIElf8mCd1i2bg2uu2E2CA&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw3', name: 'Authentic Cheese Cake', category: 'sweets', badge: 'NAYAGARH PRIDE', rating: 5.0, reviewsCount: 340, reviews: '340+', tags: ['chhena poda', 'chhena podo', 'cheese cake', 'odisha'], desc: 'Traditional Chhena Podo slow-baked with caramelized crust, cashews & raisins.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ3N0k9IvzdjBRP3o_1KtoEo8HXx-LZkLdxDxy5Nauvng&s=10', variants: [{ label: '100g', price: 40 }, { label: '250g', price: 100 }, { label: '500g', price: 200 }, { label: '1 Kg', price: 400 }], isAvailable: true },
  { id: 'sw4', name: 'Nimapada Famous Jhili', category: 'sweets', badge: 'NIMAPADA SPECIAL', rating: 4.8, reviewsCount: 150, reviews: '150+', tags: ['jhili', 'nimapada', 'chhena jhili'], desc: 'Crispy yet juicy chhena spirals fried in pure desi ghee and glazed with cardamom syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRET8Sh2_Dmr3osEYtZa58tQmjstHy_D5NrH9BCSCoK_A&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw5', name: 'Crispy Chhena Gaja', category: 'sweets', badge: 'AUTHENTIC', rating: 4.7, reviewsCount: 130, reviews: '130+', tags: ['chhena gaja', 'gaja', 'chhena'], desc: 'Pure cottage cheese rectangles deep-fried to crunchy brown perfection and glazed with syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSwAgCTQFNTmRQcUlFzArMkJBB9v6rbkjfDCOGFnO5xOg&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw6', name: 'Traditional Tadia', category: 'sweets', badge: 'HERITAGE', rating: 4.6, reviewsCount: 110, reviews: '110+', tags: ['tadia', 'odia sweet'], desc: 'Rich traditional crunchy fried sweet snack prepared with cottage cheese dough and sugar.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRdzjvg3HnAeOP2CKXvUQ7fIDLSpKBL8MCxNzwqQtrIkw&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw7', name: 'Pheni Gaja', category: 'sweets', badge: 'PURI SPECIAL', rating: 4.9, reviewsCount: 210, reviews: '210+', tags: ['pheni', 'khaja', 'gaja', 'puri'], desc: 'Crispy layered Odia flaky sweet gaja coated with light cardamom sugar glaze.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcStyf-JcWV1_8L48vANR9Hqto2ZA1zTKeJ_7NTOI1pKPg&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw8', name: 'Khira Gaja', category: 'sweets', badge: 'SWEET DELIGHT', rating: 4.8, reviewsCount: 175, reviews: '175+', tags: ['khira gaja', 'milk', 'gaja'], desc: 'Authentic milk cream and chhena infused soft layered gaja soaked in delicious chasni.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSAz4v8xFgf9OpZrUPjlCA9YOGBJQLKIuJ3gZfMhtOFFg&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw9', name: 'Crispy Jilapi', category: 'sweets', badge: 'HOT CRISPY', rating: 4.9, reviewsCount: 280, reviews: '280+', tags: ['jalebi', 'jilapi', 'saffron'], desc: 'Freshly fried hot spiral jilapis dipped in fragrant saffron and cardamom sugar syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT6ErlGVeIRBOe_cE7cXsHjBlwwc06Sdx-PMlxQoDs6GQ&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw10', name: 'Traditional Malpua', category: 'sweets', badge: 'TEMPLE TASTE', rating: 4.9, reviewsCount: 190, reviews: '190+', tags: ['malpua', 'temple', 'fennel'], desc: 'Mouth-watering soft and juicy fried sweet pancakes soaked in rich fennel seed scented syrup.', img: 'https://cdn.indiaphile.info/wp-content/uploads/2023/08/stp-malpua-4458.jpg?width=1200&format=webp', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw11', name: 'Besan Bundi Ladu', category: 'sweets', badge: 'DESI GHEE', rating: 4.8, reviewsCount: 160, reviews: '160+', tags: ['laddu', 'ladoo', 'ladu', 'boondi', 'besan'], desc: 'Traditional desi ghee bundi laddus flavored with crushed green cardamom, cloves and melon seeds.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR1tv0iWsCoAbcPSnCxw565K2Z2ngQYPiJGC-N8i954RA&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'sw12', name: 'Sweet Bundi', category: 'sweets', badge: 'FRESH', rating: 4.7, reviewsCount: 140, reviews: '140+', tags: ['boondi', 'bundi', 'prasad'], desc: 'Golden crispy sweet tiny gram flour pearls soaked in aromatic cardamom sugar syrup.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRb6FAkJVxg_lkdhxbz4nNbVL7lBLXxD5fQuomNazLusg&s=10', variants: [{ label: '100g', price: 25 }, { label: '250g', price: 50 }, { label: '500g', price: 100 }, { label: '1 Kg', price: 200 }], isAvailable: true },
  { id: 'sw13', name: 'Labang Lata', category: 'sweets', badge: 'ROYAL SWEET', rating: 4.9, reviewsCount: 170, reviews: '170+', tags: ['labangalata', 'lavang', 'clove', 'khoya'], desc: 'Crispy pastry stuffed with sweet khoya and coconut filling, sealed with a fragrant clove.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcStaehqGYkhc6PC82iQ-TIuK-626uM58VQMj5QabE0BRw&s=10', variants: [{ label: '1 Pc', price: 10 }, { label: '250g', price: 90 }, { label: '500g', price: 175 }, { label: '1 Kg', price: 350 }], isAvailable: true },
  { id: 'bf1', name: 'Bara', category: 'breakfast', badge: 'HOT CRISPY', rating: 4.9, reviewsCount: 410, reviews: '410+', tags: ['vada', 'bara', 'tiffin', 'snacks'], desc: 'Crispy fried fermented urad dal vada tempered with curry leaves and green chilies.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT5LxB18dY-XyKVABOKnU3sTHww-zcUEj5QS9n3ZSZ6KA&s=10', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true },
  { id: 'bf2', name: 'Singada/Samosa', category: 'breakfast', badge: 'CRUNCHY', rating: 4.8, reviewsCount: 320, reviews: '320+', tags: ['samosa', 'singada', 'singara', 'snacks'], desc: 'Golden flaky pastry filled with spiced potato cubes, roasted peanuts and cumin masala.', img: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&auto=format&fit=crop&q=80', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true },
  { id: 'bf3', name: 'Crispy Alu Chop', category: 'breakfast', badge: 'STREET SPECIAL', rating: 4.7, reviewsCount: 210, reviews: '210+', tags: ['aloo chop', 'alu chop', 'potato'], desc: 'Spiced mashed potato patty dipped in seasoned gram flour batter and fried crisp.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR7x_hf9PxJ01aj0vwdEw0FyvezBE6xu2tY_-ZVeAe6Ow&s=10', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true },
  { id: 'bf4', name: 'Mottor Curry (Ghuguni)', category: 'breakfast', badge: 'POPULAR', rating: 4.8, reviewsCount: 290, reviews: '290+', tags: ['ghugni', 'ghuguni', 'motor curry', 'breakfast'], desc: 'Slow-cooked yellow peas curry simmered with onion, ginger, garlic, tomatoes and garam masala.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRLYKYa3vJcWok1_1ItfryFdk7DdRpEWInZ65jz4OZk3A&s=10', variants: [{ label: '1 Plate', price: 20 }, { label: '2 Plates', price: 40 }], isAvailable: true },
  { id: 'bf5', name: 'Garam Puri & Aloo Kasa', category: 'breakfast', badge: 'MORNING SPECIAL', rating: 4.9, reviewsCount: 350, reviews: '350+', tags: ['puri', 'aloo', 'morning'], desc: '4 golden fluffy wheat puris served with homestyle spicy potato kasa and tangy pickle.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS85hPuRAlOGjBTX_4pRLG1qUUezjwbDz1s5-Fede0x7w&s=10', variants: [{ label: '4 Puris (1 Plate)', price: 20 }, { label: '8 Puris (2 Plates)', price: 40 }], isAvailable: true },
  { id: 'bf6', name: 'Suji Kakara Pitha', category: 'breakfast', badge: 'ODIA PITHA', rating: 4.9, reviewsCount: 180, reviews: '180+', tags: ['kakara', 'pitha', 'suji'], desc: 'Crispy golden semolina pitha stuffed with freshly grated coconut, jaggery and black pepper.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSouqPkKoh6-I5ZczUc24FFPrzZ_JlpgeYbC9JcT0NX2Q&s=10', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true },
  { id: 'bf7', name: 'Steamed Soft Idli', category: 'breakfast', badge: 'HEALTHY', rating: 4.8, reviewsCount: 220, reviews: '220+', tags: ['idli', 'idly', 'steamed'], desc: 'Cloud-soft steamed rice & lentil cake served with coconut chutney and hot curry.', img: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&auto=format&fit=crop&q=80', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true },
  { id: 'bf8', name: 'Masala Suji Upma', category: 'breakfast', badge: 'HOMESTYLE', rating: 4.7, reviewsCount: 160, reviews: '160+', tags: ['upma', 'suji'], desc: 'Roasted semolina tempered with mustard seeds, curry leaves, peanuts and served with curry.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTUjcEV6zo1hjEGCgADJRudflhZF3eX4uYk9bvnhU1pdg&s=10', variants: [{ label: '1 Plate', price: 20 }, { label: '2 Plates', price: 40 }], isAvailable: true },
  { id: 'bf9', name: 'Garam Piaji / Pakodi', category: 'breakfast', badge: 'CRUNCHY', rating: 4.8, reviewsCount: 240, reviews: '240+', tags: ['piaji', 'pakodi', 'pakora', 'onion'], desc: 'Crunchy onion and gram flour fritters tossed with green chilies, served with chutney.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRbBwZHxR9t9l3i2DxMkiwGoMNMMGArxa3LuSP1C2j41A&s=10', variants: [{ label: '1 Pc', price: 5 }, { label: '4 Pcs', price: 20 }, { label: '10 Pcs', price: 50 }], isAvailable: true },
  { id: 'bf10', name: 'Special Mitha Khata Dahi Bara', category: 'breakfast', badge: 'ODISHA SPECIAL', rating: 5.0, reviewsCount: 510, reviews: '510+', tags: ['dahibara', 'dahi bara', 'alu dum'], desc: 'Soft urad dal baras soaked in sweet-tangy dahi pani, topped with roasted cumin & tamarind.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRT7OMQeUOAImoCzZA1OBdQ7Eluwd1nUBF2U0XD3HmgjA&s=10', variants: [{ label: '1 Pc', price: 15 }, { label: '2 Pcs', price: 30 }, { label: '4 Pcs', price: 60 }], isAvailable: true },
  { id: 'bf11', name: 'Authentic Odia Dalma', category: 'breakfast', badge: 'PURI PRIDE', rating: 4.9, reviewsCount: 320, reviews: '320+', tags: ['dalma', 'odia'], desc: 'Nutritious toor dal cooked with raw papaya, pumpkin, brinjal, tempered with pure ghee & roasted cumin.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQUKmTSG3K7RgZQuGVNi3fjnhC8GiA84PsYpyNFKNKHfyEWN_t8QbTDTeqK&s=10', variants: [{ label: '1 Plate', price: 20 }, { label: '2 Plates', price: 40 }], isAvailable: true },
  { id: 'bf12', name: 'Odia Special Gulugula', category: 'breakfast', badge: 'HOT MORNING', rating: 4.8, reviewsCount: 190, reviews: '190+', tags: ['gulugula', 'gulgula', 'sweet'], desc: 'Fluffy and sweet deep-fried whole wheat fritters infused with fennel seeds and jaggery.', img: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQFVq7GcPq4_03kCtWyfe3vMla8ffXunRs1PJKmNSruEQ&s=10', variants: [{ label: '1 Pc', price: 5 }, { label: '2 Pcs', price: 10 }, { label: '4 Pcs', price: 20 }], isAvailable: true }
];

const initialMenuItems = rawSeedMenuItems.map((item) => ({
  ...item,
  outletId: PRIMARY_OUTLET.id,
  stockQuantity: item.category === 'sweets' ? 120 : 100,
  unit: item.variants?.[0]?.label?.toLowerCase().includes('plate') ? 'plate' : 'pcs',
  lowStockThreshold: 10,
  orderedQuantity: 0,
  totalSold: 0,
  variants: (item.variants || []).map((v) => ({
    ...v,
    stockQuantity: 40,
    unit: inferUnitFromLabel(v.label)
  }))
}));

const initialDefaultUser = {
  identifier: '8763332962',
  name: 'Krushna Chandra Sahoo',
  phone: '8763332962',
  email: 'noreply@sahoosweets.in',
  role: 'customer',
  isVerified: true,
  walletBalance: 250,
  rewardPoints: 350,
  addresses: [
    { id: 1, name: 'Krushna Chandra Sahoo', phone: '8763332962', address: 'Nagapur, Near Punjab National Bank', city: 'Gop, Puri', state: 'Odisha', pin: '752110', isDefault: true },
    { id: 2, name: 'Sahoo Sweets Counter', phone: '8763332962', address: 'Nagapur, Near Punjab National Bank, Gop, Puri', city: 'Puri', state: 'Odisha', pin: '752110', isDefault: false }
  ],
  walletHistory: [
    { id: 1, type: 'credit', title: 'Welcome Cashback Reward', amount: 250, date: 'Nov 12, 2026' },
    { id: 2, type: 'credit', title: 'Converted from Partner Rewards', amount: 100, date: 'Nov 15, 2026' }
  ],
  rewardsHistory: [
    { id: 1, type: 'earned', title: 'Order #SS-1084 Purchase Points', points: 37, date: 'Nov 18, 2026' },
    { id: 2, type: 'converted', title: 'Converted to Sahoo Money', points: -100, date: 'Nov 15, 2026' },
    { id: 3, type: 'earned', title: 'Signup Bonus Points', points: 413, date: 'Nov 12, 2026' }
  ],
  refunds: []
};

const initialSampleOrders = [
  {
    id: 'SS-1084',
    outletId: PRIMARY_OUTLET.id,
    outletName: PRIMARY_OUTLET.name,
    outletAddress: PRIMARY_OUTLET.address,
    orderFulfillmentType: 'Delivery',
    orderTimingType: 'Now',
    scheduledFor: null,
    scheduledSlotLabel: '',
    userIdentifier: '8763332962',
    customerName: 'Krushna Chandra Sahoo',
    customerPhone: '8763332962',
    date: 'Nov 18, 2026, 02:40 PM',
    items: 'Pahala Style Rosgola (1 Kg), Bara (4 Pcs)',
    itemsList: [
      { productId: 'sw1', name: 'Pahala Style Rosgola (1 Kg)', variant: '1 Kg', unit: 'kg', qty: 1, unitPrice: 350, price: 350, lineTotal: 350 },
      { productId: 'bf1', name: 'Bara (4 Pcs)', variant: '4 Pcs', unit: 'pcs', qty: 1, unitPrice: 20, price: 20, lineTotal: 20 }
    ],
    subtotal: 370,
    itemTotal: 370,
    deliveryFee: 0,
    platformFee: 0,
    discount: 0,
    grandTotal: 370,
    total: 370,
    statusIndex: 3,
    status: 'Out for Delivery',
    steps: ['Order Confirmed', 'Placed', 'Preparing', 'Out for Delivery', 'Delivered'],
    payment: 'Cash on Delivery (COD)',
    paymentMethod: 'COD',
    paymentDetails: { paymentMethod: 'COD', paymentStatus: 'Pending', amount: 370, walletAmountUsed: 0 },
    address: 'Nagapur, Near Punjab National Bank, Gop, Puri',
    deliveryDetails: {
      recipientName: 'Krushna Chandra Sahoo',
      contactPhone: '8763332962',
      address: 'Nagapur, Near Punjab National Bank, Gop, Puri',
      deliveryStatus: 'Out for Delivery'
    },
    estimatedMinutes: 25,
    estimatedDeliveryTime: new Date(Date.now() + 25 * 60 * 1000),
    deliveredAt: null,
    deliveryTimeliness: 'Pending',
    delayMinutes: 0
  }
];

module.exports = {
  inferUnitFromLabel,
  PRIMARY_OUTLET,
  initialMenuItems,
  initialDefaultUser,
  initialSampleOrders
};
