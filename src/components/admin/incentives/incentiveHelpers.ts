export type IncentiveType =
  | "PERCENTAGE"
  | "FIXED_AMOUNT"
  | "CATEGORY_WISE"
  | "SLAB_TIERED";

export interface ExecutivePerformance {
  id: string;
  name: string;
  role: string;
  store: string;
  revenue: number;
  ordersCount: number;
  customersCount: number;
  monthlyTarget: number;
  achievedSales: number;
  rank: number;
  earnedIncentive: number;
  paidIncentive: number;
  pendingIncentive: number;
  categorySales: {
    drones: number;
    arduino: number;
    stemKits: number;
    other: number;
  };
}

export interface AttributedSale {
  orderId: string;
  date: string;
  timestamp?: number;
  channel: "ONLINE" | "WALK-IN" | "B2B" | string;
  store: string;
  storeCode?: string;
  clientName: string;
  executiveName: string;
  sellingPrice: number;
  purchaseCost: number;
  shippingCost: number;
  additionalExpenses: number;
  netProfit: number;
  category: "Drone Products" | "Arduino Products" | "STEM Kits" | "Sensors & Components" | string;
  paidStatus: "Paid" | "Pending";
}

// Store Quota Definitions (Monthly and Daily Targets)
export const STORE_DEFINITIONS: Record<string, { name: string; target: number; dailyTarget: number }> = {
  ALL: { name: "All Locations (Central)", target: 2080000, dailyTarget: 82000 },
  RANCHI: { name: "Ranchi Main Hub", target: 1200000, dailyTarget: 40000 },
  PATNA: { name: "Patna Branch", target: 500000, dailyTarget: 16000 },
  DELHI: { name: "Delhi NCR Hub", target: 500000, dailyTarget: 16000 },
  MUMBAI: { name: "Mumbai Store", target: 300000, dailyTarget: 10000 },
};

// Original Prayog India Sales Executives
export const ORIGINAL_SALES_EXECUTIVES = [
  {
    id: "exec-shahnawaz",
    name: "Shahnawaz Abbas",
    role: "Lead Sales Executive",
    designation: "Robotics & STEM Specialist",
    primaryStore: "Delhi NCR Hub",
    stores: ["DELHI", "RANCHI"],
    monthlyTarget: 500000,
    dailyTarget: 20000,
  },
  {
    id: "exec-abhishek",
    name: "Abhishek Kumar",
    role: "Senior Sales Executive",
    designation: "Branch Hardware & B2B Specialist",
    primaryStore: "Ranchi Main Hub",
    stores: ["RANCHI", "PATNA"],
    monthlyTarget: 520000,
    dailyTarget: 20000,
  },
  {
    id: "exec-emraan",
    name: "Emraan Hassan",
    role: "Sales Executive",
    designation: "Drone & STEM Education Lead",
    primaryStore: "Ranchi Main Hub",
    stores: ["RANCHI", "MUMBAI"],
    monthlyTarget: 375000,
    dailyTarget: 15000,
  },
  {
    id: "exec-abuzar",
    name: "Abuzar Ansari",
    role: "Sales Executive",
    designation: "Embedded Systems & IoT Consultant",
    primaryStore: "Ranchi Main Hub",
    stores: ["RANCHI", "MUMBAI"],
    monthlyTarget: 375000,
    dailyTarget: 15000,
  },
  {
    id: "exec-jay",
    name: "Jay Prakash",
    role: "Branch Sales Executive",
    designation: "Patna Branch Manager & Sales Lead",
    primaryStore: "Patna Branch",
    stores: ["PATNA"],
    monthlyTarget: 300000,
    dailyTarget: 12000,
  },
  {
    id: "exec-siddharth",
    name: "Siddharth Varma",
    role: "NCR Territory Lead",
    designation: "Institutional Sales & Drones",
    primaryStore: "Delhi NCR Hub",
    stores: ["DELHI"],
    monthlyTarget: 300000,
    dailyTarget: 12000,
  },
];

// Helper: Format Date and return timestamp
export function formatDateStr(dateInput: string | number | Date | undefined): { formatted: string; timestamp: number } {
  if (!dateInput) {
    return { formatted: "Today", timestamp: Date.now() };
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) {
    return { formatted: "Today", timestamp: Date.now() };
  }
  return {
    formatted: d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    timestamp: d.getTime(),
  };
}

export interface RawIncentiveOrderItem {
  name?: string;
  productName?: string;
}

export interface RawIncentiveOrderInput {
  id: string;
  orderNumber?: string;
  createdAt?: string;
  date?: string;
  totalAmount?: number | string;
  grandTotal?: number | string;
  total?: number | string;
  shippingCost?: number;
  storeLocation?: string;
  shippingAddress?: string;
  storeName?: string;
  storeCode?: string;
  storeId?: string;
  salesExecutive?: string;
  orderSource?: AttributedSale["channel"];
  customerType?: string;
  customerName?: string;
  user?: { name?: string };
  items?: RawIncentiveOrderItem[];
  isPaid?: boolean;
  paymentStatus?: string;
  status?: string;
}

// Helper: Map Super Admin Order to Attributed Sale
export function mapApiOrderToAttributedSale(item: RawIncentiveOrderInput): AttributedSale {
  const { formatted, timestamp } = formatDateStr(item.createdAt || item.date);
  const rawPrice = Number(item.totalAmount ?? item.grandTotal ?? item.total ?? 0);
  const sellingPrice = isNaN(rawPrice) || rawPrice <= 0 || rawPrice > 1000000 ? 0 : Math.round(rawPrice);
  const estimatedCost = Math.round(sellingPrice * 0.65);

  const storeInfo = (item.storeLocation || item.shippingAddress || item.storeName || item.storeCode || "").toUpperCase();
  let store = "Ranchi Main Hub";
  let storeCode = "RANCHI";
  if (storeInfo.includes("PATNA")) {
    store = "Patna Branch";
    storeCode = "PATNA";
  } else if (storeInfo.includes("DELHI")) {
    store = "Delhi NCR Hub";
    storeCode = "DELHI";
  } else if (storeInfo.includes("MUMBAI")) {
    store = "Mumbai Store";
    storeCode = "MUMBAI";
  }

  let executiveName = item.salesExecutive;
  if (!executiveName || executiveName === "Direct Website") {
    if (storeCode === "PATNA") executiveName = "Jay Prakash";
    else if (storeCode === "DELHI") executiveName = "Shahnawaz Abbas";
    else if (storeCode === "MUMBAI") executiveName = "Abuzar Ansari";
    else executiveName = "Abhishek Kumar";
  }

  const itemNames = (item.items || []).map((i) => i.name || i.productName || "").join(" ").toLowerCase();
  let category = "STEM Kits";
  if (itemNames.includes("drone") || itemNames.includes("pixhawk") || itemNames.includes("esc")) {
    category = "Drone Products";
  } else if (itemNames.includes("arduino") || itemNames.includes("esp32") || itemNames.includes("pi")) {
    category = "Arduino Products";
  } else if (itemNames.includes("sensor") || itemNames.includes("display") || itemNames.includes("servo")) {
    category = "Sensors & Components";
  }

  return {
    orderId: item.orderNumber || item.id,
    date: formatted,
    timestamp,
    channel: item.orderSource || (item.customerType === "WALK_IN" ? "WALK-IN" : "ONLINE"),
    store,
    storeCode,
    clientName: item.customerName || item.user?.name || "Verified Client",
    executiveName,
    sellingPrice,
    purchaseCost: estimatedCost,
    shippingCost: item.shippingCost || 0,
    additionalExpenses: Math.round(sellingPrice * 0.02),
    netProfit: Math.max(0, sellingPrice - estimatedCost),
    category,
    paidStatus: item.isPaid || item.paymentStatus === "PAID" || item.status === "DELIVERED" ? "Paid" : "Pending",
  };
}

// Helper: Map Store POS Order to Attributed Sale
export function mapStoreOrderToAttributedSale(item: RawIncentiveOrderInput): AttributedSale {
  const { formatted, timestamp } = formatDateStr(item.createdAt || item.date);
  const rawPrice = Number(item.grandTotal ?? item.totalAmount ?? item.total ?? 0);
  const sellingPrice = isNaN(rawPrice) || rawPrice <= 0 || rawPrice > 1000000 ? 0 : Math.round(rawPrice);
  const estimatedCost = Math.round(sellingPrice * 0.65);

  const storeInfo = (item.storeLocation || item.storeCode || item.storeId || "").toUpperCase();
  let store = "Patna Branch";
  let storeCode = "PATNA";
  if (storeInfo.includes("RANCHI")) {
    store = "Ranchi Main Hub";
    storeCode = "RANCHI";
  } else if (storeInfo.includes("DELHI")) {
    store = "Delhi NCR Hub";
    storeCode = "DELHI";
  } else if (storeInfo.includes("MUMBAI")) {
    store = "Mumbai Store";
    storeCode = "MUMBAI";
  }

  const executiveName = item.salesExecutive || (storeCode === "PATNA" ? "Jay Prakash" : "Abhishek Kumar");

  const itemNames = (item.items || []).map((i) => i.name || i.productName || "").join(" ").toLowerCase();
  let category = "STEM Kits";
  if (itemNames.includes("drone") || itemNames.includes("pixhawk")) category = "Drone Products";
  else if (itemNames.includes("arduino") || itemNames.includes("esp32") || itemNames.includes("pi")) category = "Arduino Products";
  else if (itemNames.includes("sensor") || itemNames.includes("servo")) category = "Sensors & Components";

  return {
    orderId: item.orderNumber || item.id,
    date: formatted,
    timestamp,
    channel: "WALK-IN",
    store,
    storeCode,
    clientName: item.customerName || "Walk-in Guest",
    executiveName,
    sellingPrice,
    purchaseCost: estimatedCost,
    shippingCost: 0,
    additionalExpenses: Math.round(sellingPrice * 0.02),
    netProfit: Math.max(0, sellingPrice - estimatedCost),
    category,
    paidStatus: item.isPaid || item.paymentStatus === "PAID" || item.status === "DELIVERED" ? "Paid" : "Pending",
  };
}

// Helper: Map Local Kiosk Order to Attributed Sale
export function mapLocalOrderToAttributedSale(locOrd: RawIncentiveOrderInput): AttributedSale {
  const { formatted, timestamp } = formatDateStr(locOrd.createdAt);
  const rawPrice = Number(locOrd.totalAmount ?? locOrd.total ?? locOrd.grandTotal ?? 0);
  const sellingPrice = isNaN(rawPrice) || rawPrice <= 0 || rawPrice > 1000000 ? 0 : Math.round(rawPrice);
  const estimatedCost = Math.round(sellingPrice * 0.65);

  const storeStr = locOrd.storeName || (locOrd.storeCode ? `${locOrd.storeCode} Branch` : "Patna Branch");
  const storeCodeStr = (locOrd.storeCode || (storeStr.includes("PATNA") ? "PATNA" : "RANCHI")).toUpperCase();

  const itemNames = (locOrd.items || []).map((i) => i.name || i.productName || "").join(" ").toLowerCase();
  let category = "STEM Kits";
  if (itemNames.includes("drone")) category = "Drone Products";
  else if (itemNames.includes("arduino") || itemNames.includes("esp32")) category = "Arduino Products";
  else if (itemNames.includes("sensor")) category = "Sensors & Components";

  let executiveName = locOrd.salesExecutive;
  if (!executiveName || executiveName === "Direct Website") {
    executiveName = storeCodeStr === "PATNA" ? "Jay Prakash" : "Abhishek Kumar";
  }

  return {
    orderId: locOrd.orderNumber || locOrd.id,
    date: formatted,
    timestamp,
    channel: "WALK-IN",
    store: storeStr,
    storeCode: storeCodeStr,
    clientName: locOrd.customerName || locOrd.user?.name || "Walk-in Guest",
    executiveName,
    sellingPrice,
    purchaseCost: estimatedCost,
    shippingCost: 0,
    additionalExpenses: Math.round(sellingPrice * 0.02),
    netProfit: Math.max(0, sellingPrice - estimatedCost),
    category,
    paidStatus: locOrd.isPaid || locOrd.paymentStatus === "PAID" || locOrd.status === "DELIVERED" ? "Paid" : "Pending",
  };
}

// Initial Baseline Sales matching Prayog India authentic operations
export function getBaselineAuthenticSales(): AttributedSale[] {
  const now = Date.now();
  const ONE_DAY = 24 * 3600 * 1000;

  return [
    // Today's Live Sales
    {
      orderId: "ORD-1054",
      date: "Today",
      timestamp: now - 2 * 3600 * 1000,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "BIT Mesra Robotics Lab",
      executiveName: "Abhishek Kumar",
      sellingPrice: 52000,
      purchaseCost: 35000,
      shippingCost: 800,
      additionalExpenses: 500,
      netProfit: 15700,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1058",
      date: "Today",
      timestamp: now - 3 * 3600 * 1000,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "Delhi Tech Academy",
      executiveName: "Shahnawaz Abbas",
      sellingPrice: 85000,
      purchaseCost: 58000,
      shippingCost: 2000,
      additionalExpenses: 800,
      netProfit: 24200,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1061",
      date: "Today",
      timestamp: now - 4 * 3600 * 1000,
      channel: "WALK-IN",
      store: "Patna Branch",
      storeCode: "PATNA",
      clientName: "Patna Science College STEM",
      executiveName: "Jay Prakash",
      sellingPrice: 45000,
      purchaseCost: 31000,
      shippingCost: 0,
      additionalExpenses: 400,
      netProfit: 13600,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-PATNA-2026-9041",
      date: "Today",
      timestamp: now - 5 * 3600 * 1000,
      channel: "WALK-IN",
      store: "Patna Branch",
      storeCode: "PATNA",
      clientName: "Ramesh Sharma",
      executiveName: "Abhishek Kumar",
      sellingPrice: 13328,
      purchaseCost: 8800,
      shippingCost: 0,
      additionalExpenses: 250,
      netProfit: 4278,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1056",
      date: "Today",
      timestamp: now - 6 * 3600 * 1000,
      channel: "WALK-IN",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "Priya Verma",
      executiveName: "Emraan Hassan",
      sellingPrice: 1899,
      purchaseCost: 1250,
      shippingCost: 0,
      additionalExpenses: 50,
      netProfit: 599,
      category: "Sensors & Components",
      paidStatus: "Paid",
    },

    // Current Month Sales
    {
      orderId: "ORD-1069",
      date: "Yesterday",
      timestamp: now - ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "Amity Innovation Incubator",
      executiveName: "Shahnawaz Abbas",
      sellingPrice: 145000,
      purchaseCost: 95000,
      shippingCost: 2500,
      additionalExpenses: 1200,
      netProfit: 46300,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1070",
      date: "20 Nov 2026",
      timestamp: now - 3 * ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "IIT Delhi Robotics Society",
      executiveName: "Shahnawaz Abbas",
      sellingPrice: 115000,
      purchaseCost: 75000,
      shippingCost: 2000,
      additionalExpenses: 1000,
      netProfit: 37000,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1071",
      date: "17 Nov 2026",
      timestamp: now - 6 * ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "Shiv Nadar University STEM",
      executiveName: "Shahnawaz Abbas",
      sellingPrice: 90000,
      purchaseCost: 58000,
      shippingCost: 1800,
      additionalExpenses: 800,
      netProfit: 29400,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1072",
      date: "13 Nov 2026",
      timestamp: now - 10 * ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "Delhi Public School RK Puram",
      executiveName: "Shahnawaz Abbas",
      sellingPrice: 85000,
      purchaseCost: 55000,
      shippingCost: 1500,
      additionalExpenses: 700,
      netProfit: 27800,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1057",
      date: "25 Nov 2026",
      timestamp: now - 2 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "Xavier Institute of Tech",
      executiveName: "Abhishek Kumar",
      sellingPrice: 48000,
      purchaseCost: 32000,
      shippingCost: 800,
      additionalExpenses: 400,
      netProfit: 14800,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1066",
      date: "19 Nov 2026",
      timestamp: now - 4 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "Ranchi University AI Lab",
      executiveName: "Abhishek Kumar",
      sellingPrice: 38500,
      purchaseCost: 26000,
      shippingCost: 1000,
      additionalExpenses: 400,
      netProfit: 11100,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1067",
      date: "15 Nov 2026",
      timestamp: now - 8 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "Delhi Public School Ranchi",
      executiveName: "Abhishek Kumar",
      sellingPrice: 42000,
      purchaseCost: 28000,
      shippingCost: 1200,
      additionalExpenses: 500,
      netProfit: 12300,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1073",
      date: "24 Nov 2026",
      timestamp: now - 2 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "KiiT University Aero Club",
      executiveName: "Emraan Hassan",
      sellingPrice: 135000,
      purchaseCost: 88000,
      shippingCost: 2200,
      additionalExpenses: 1000,
      netProfit: 43800,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1074",
      date: "21 Nov 2026",
      timestamp: now - 5 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "NIT Jamshedpur Robotics",
      executiveName: "Emraan Hassan",
      sellingPrice: 115000,
      purchaseCost: 75000,
      shippingCost: 2000,
      additionalExpenses: 900,
      netProfit: 37100,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1075",
      date: "16 Nov 2026",
      timestamp: now - 9 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "Birla Institute of Tech Mesra Club",
      executiveName: "Emraan Hassan",
      sellingPrice: 123101,
      purchaseCost: 81000,
      shippingCost: 2000,
      additionalExpenses: 900,
      netProfit: 39201,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1065",
      date: "22 Nov 2026",
      timestamp: now - 3 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "BMS College of Engineering",
      executiveName: "Abuzar Ansari",
      sellingPrice: 78000,
      purchaseCost: 52000,
      shippingCost: 1500,
      additionalExpenses: 600,
      netProfit: 23900,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1076",
      date: "25 Nov 2026",
      timestamp: now - 1 * ONE_DAY,
      channel: "B2B",
      store: "Mumbai Store",
      storeCode: "MUMBAI",
      clientName: "VJTI Mumbai Aero Club",
      executiveName: "Abuzar Ansari",
      sellingPrice: 95000,
      purchaseCost: 63000,
      shippingCost: 2000,
      additionalExpenses: 800,
      netProfit: 29200,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1068",
      date: "12 Nov 2026",
      timestamp: now - 11 * ONE_DAY,
      channel: "B2B",
      store: "Ranchi Main Hub",
      storeCode: "RANCHI",
      clientName: "ISM Dhanbad Robo Club",
      executiveName: "Abuzar Ansari",
      sellingPrice: 39800,
      purchaseCost: 26000,
      shippingCost: 1000,
      additionalExpenses: 400,
      netProfit: 12400,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1063",
      date: "21 Nov 2026",
      timestamp: now - 4 * ONE_DAY,
      channel: "B2B",
      store: "Patna Branch",
      storeCode: "PATNA",
      clientName: "NIT Patna Innovation Cell",
      executiveName: "Jay Prakash",
      sellingPrice: 65000,
      purchaseCost: 44000,
      shippingCost: 1000,
      additionalExpenses: 500,
      netProfit: 19500,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1080",
      date: "18 Nov 2026",
      timestamp: now - 7 * ONE_DAY,
      channel: "B2B",
      store: "Patna Branch",
      storeCode: "PATNA",
      clientName: "Chandragupt Institute STEM Lab",
      executiveName: "Jay Prakash",
      sellingPrice: 35000,
      purchaseCost: 24000,
      shippingCost: 800,
      additionalExpenses: 300,
      netProfit: 9900,
      category: "STEM Kits",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-PATNA-2026-9042",
      date: "19 Nov 2026",
      timestamp: now - 6 * ONE_DAY,
      channel: "WALK-IN",
      store: "Patna Branch",
      storeCode: "PATNA",
      clientName: "Prof. Rajesh Sahay",
      executiveName: "Jay Prakash",
      sellingPrice: 6039,
      purchaseCost: 4000,
      shippingCost: 0,
      additionalExpenses: 150,
      netProfit: 1889,
      category: "Sensors & Components",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1082",
      date: "23 Nov 2026",
      timestamp: now - 2 * ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "NSUT Delhi RoboLab",
      executiveName: "Siddharth Varma",
      sellingPrice: 82000,
      purchaseCost: 54000,
      shippingCost: 1800,
      additionalExpenses: 700,
      netProfit: 25500,
      category: "Drone Products",
      paidStatus: "Paid",
    },
    {
      orderId: "ORD-1083",
      date: "14 Nov 2026",
      timestamp: now - 10 * ONE_DAY,
      channel: "B2B",
      store: "Delhi NCR Hub",
      storeCode: "DELHI",
      clientName: "DTU Innovation Hub",
      executiveName: "Siddharth Varma",
      sellingPrice: 64000,
      purchaseCost: 42000,
      shippingCost: 1200,
      additionalExpenses: 500,
      netProfit: 20300,
      category: "Arduino Products",
      paidStatus: "Paid",
    },
  ];
}
