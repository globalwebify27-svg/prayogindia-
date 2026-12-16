import { getOrderTimestamp } from "@/data/accountData";
import { PRODUCTS } from "@/data/mockData";

export type CatalogProduct = (typeof PRODUCTS)[number] & { hsn?: string };

export interface AdminOrderItemRecord {
  id?: string;
  productId?: string;
  slug?: string;
  name?: string;
  productName?: string;
  sku?: string;
  productSku?: string;
  variant?: string;
  image?: string;
  qty?: number;
  quantity?: number;
  price?: number;
  unitPrice?: number;
  weightGrams?: number;
  hsn?: string;
  isRestricted?: boolean;
  orderNumber?: string;
}

export interface AdminOrderRecord {
  id?: string;
  orderNumber?: string;
  date?: string;
  createdAt?: string | number | Date | null;
  timestamp?: number | null;
  updatedAt?: string;
  status?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  totalAmount?: number | string;
  shippingCost?: number | string | null;
  discountAmount?: number | string;
  taxAmount?: number | string;
  couponCode?: string;
  couponDiscount?: number | string;
  coupon?: string;
  coinsUsed?: number;
  pointsUsed?: number;
  rewardPointsUsed?: number;
  rewardDiscount?: number | string;
  shippingAddress?: string;
  storeCode?: string | null;
  storeName?: string | null;
  salesExecutive?: string | null;
  orderSource?: string;
  source?: string;
  channel?: string;
  channelName?: string;
  customerType?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  companyName?: string;
  isLiveWalkIn?: boolean;
  awbNumber?: string;
  trackingNumber?: string;
  courierName?: string;
  courierCode?: string;
  courierProvider?: string;
  freightMode?: string;
  hasRestrictedItem?: boolean;
  weightGm?: number;
  quotationId?: string;
  user?: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    customerType?: string | null;
    companyName?: string | null;
  } | null;
  shipment?: {
    trackingNumber?: string | null;
    courierName?: string | null;
  } | null;
  invoice?: {
    invoiceNumber?: string | null;
  } | null;
  quotation?: {
    quoteNumber?: string | null;
  } | null;
  items?: AdminOrderItemRecord[];
}

export interface AdminProductSpecsSelection extends AdminOrderItemRecord {
  matchedProduct?: CatalogProduct;
  itemImage: string;
  itemSku: string;
  itemVariant: string;
  itemSlug: string;
  itemWeight: string;
  itemTitle: string;
  itemQty: number;
  itemPrice: number;
}

export type OrderDateFilterType =
  | "all"
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "custom";

/**
 * Universal date matching helper for orders.
 * Works seamlessly across ISO strings, numeric timestamps, embedded timestamps, and human-readable dates.
 */
export function matchesDateFilter(
  order: AdminOrderRecord,
  dateFilter: OrderDateFilterType,
  customStart?: string,
  customEnd?: string
): boolean {
  if (dateFilter === "all") return true;

  const ts = getOrderTimestamp(order);
  if (!ts) return false;

  const orderDate = new Date(ts);
  const now = new Date();

  // Normalize to start of day (midnight) in local time
  const orderStartOfDay = new Date(
    orderDate.getFullYear(),
    orderDate.getMonth(),
    orderDate.getDate()
  ).getTime();

  const todayStartOfDay = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  switch (dateFilter) {
    case "today":
      return orderStartOfDay === todayStartOfDay;

    case "yesterday":
      return orderStartOfDay === todayStartOfDay - ONE_DAY_MS;

    case "last_7_days":
      return (
        orderStartOfDay >= todayStartOfDay - 6 * ONE_DAY_MS &&
        orderStartOfDay <= todayStartOfDay + ONE_DAY_MS
      );

    case "last_30_days":
      return (
        orderStartOfDay >= todayStartOfDay - 29 * ONE_DAY_MS &&
        orderStartOfDay <= todayStartOfDay + ONE_DAY_MS
      );

    case "this_month":
      return (
        orderDate.getFullYear() === now.getFullYear() &&
        orderDate.getMonth() === now.getMonth()
      );

    case "custom": {
      if (!customStart && !customEnd) return true;
      if (customStart) {
        const [sYear, sMonth, sDay] = customStart.split("-").map(Number);
        const startTime = new Date(sYear, sMonth - 1, sDay, 0, 0, 0, 0).getTime();
        if (!isNaN(startTime) && ts < startTime) return false;
      }
      if (customEnd) {
        const [eYear, eMonth, eDay] = customEnd.split("-").map(Number);
        const endTime = new Date(eYear, eMonth - 1, eDay, 23, 59, 59, 999).getTime();
        if (!isNaN(endTime) && ts > endTime) return false;
      }
      return true;
    }

    default:
      return true;
  }
}

export const ORDER_STATUSES = [
  "ORDER_PLACED",
  "PAYMENT_CONFIRMED",
  "PROCESSING",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
];

export function getStatusPillClasses(status: string): string {
  const s = (status || "").toUpperCase();
  if (s.includes("DELIVERED") || s.includes("CONFIRMED")) {
    return "bg-emerald-50/70 text-emerald-700 border-emerald-200/80";
  }
  if (
    s.includes("SHIPPED") ||
    s.includes("PACKED") ||
    s.includes("OUT_FOR_DELIVERY")
  ) {
    return "bg-sky-50/70 text-sky-700 border-sky-200/80";
  }
  if (s.includes("PROCESSING")) {
    return "bg-blue-50/70 text-blue-700 border-blue-200/80";
  }
  if (s.includes("CANCEL")) {
    return "bg-rose-50/70 text-rose-700 border-rose-200/80";
  }
  return "bg-amber-50/70 text-amber-700 border-amber-200/80";
}

export function formatCustomerAddress(rawAddr?: string): string {
  if (!rawAddr) return "";
  const clean = rawAddr
    .replace(/Phone:\s*(\+91\s*)?\d+/gi, "")
    .replace(/Tel:\s*(\+91\s*)?\d+/gi, "")
    .replace(/,\s*,/g, ",")
    .trim()
    .replace(/^,\s*/, "")
    .replace(/,\s*$/, "");
  return clean;
}

export type OrderChannelType = "WEBSITE" | "MOBILE_APP" | "WALK_IN";

/**
 * Universal channel classification for all Prayog sales orders.
 * Accurately routes orders to Website Online, Mobile App, or Store Walk-in POS.
 * (Note: B2B quotation inquiries are handled separately in the dedicated B2B Quotations Desk).
 */
export function getOrderChannel(ord: AdminOrderRecord | null | undefined): OrderChannelType {
  if (!ord) return "WEBSITE";

  const num = (ord.orderNumber || ord.id || "").toUpperCase();
  const src = (ord.orderSource || ord.source || ord.channel || ord.channelName || "").toUpperCase();
  const cType = (ord.customerType || "").toUpperCase();
  const addr = (ord.shippingAddress || "").toUpperCase();

  // 1. Store Walk-in POS Orders (WI- prefixes, store addresses, POS tags, counter walk-ins)
  if (
    num.startsWith("WI-") ||
    num.includes("POS") ||
    num.startsWith("ORD-PATNA") ||
    num.startsWith("ORD-RANCHI") ||
    num.startsWith("ORD-DELHI") ||
    num.startsWith("ORD-MUMBAI") ||
    src.includes("WALK") ||
    src.includes("POS") ||
    cType === "WALK_IN" ||
    addr.includes("WALK-IN") ||
    addr.includes("[POS:") ||
    (addr.includes("STORE") && !addr.includes("STORE PICKUP")) ||
    ord.isLiveWalkIn
  ) {
    return "WALK_IN";
  }

  // 2. Mobile App Orders
  const payMethod = (ord.paymentMethod || "").toUpperCase();
  if (
    num.includes("APP") ||
    src.includes("APP") ||
    payMethod.includes("MOBILE")
  ) {
    return "MOBILE_APP";
  }

  // 3. Default: Website Online Store Orders
  return "WEBSITE";
}

/**
 * Professional multi-field order search matcher.
 * STRICT ORDER NUMBER MATCHING:
 * When the query looks like an order number (e.g. PRG-*, WI-*, QUO-*, 2026-*, or any 4+ digit sequence):
 * It strictly matches against orderNumber and id ONLY.
 * It will NEVER leak unrelated walk-in orders into a website order search or vice versa.
 */
export function matchesOrder(ord: AdminOrderRecord, rawQuery: string): boolean {
  if (!rawQuery || !rawQuery.trim()) return true;
  const q = rawQuery.trim().toLowerCase();
  const cleanQ = q.replace(/^#/, "").trim();
  if (!cleanQ) return true;

  const orderNum = String(ord.orderNumber || "").toLowerCase();
  const orderId = String(ord.id || "").toLowerCase().replace(/^ord-/, "");

  // Direct prefix isolation: PRG searches never match WI orders; WI searches never match PRG orders
  if (cleanQ.startsWith("prg") && (orderNum.startsWith("wi-") || orderId.startsWith("wi-"))) return false;
  if (cleanQ.startsWith("wi") && (orderNum.startsWith("prg-") || orderId.startsWith("prg-"))) return false;

  // 1. Direct Order Number / ID match (exact, partial, or prefix/suffix)
  const isOrderNumMatch =
    orderNum.includes(cleanQ) ||
    orderNum.includes(q) ||
    orderId.includes(cleanQ) ||
    orderId.includes(q);

  // Distinguish an Indian 10-digit mobile number from an order number
  const is10DigitPhone = /^(?:\+?91)?([6-9]\d{9})$/.test(cleanQ.replace(/[\s()-]/g, ""));

  // Detect if query is searching for an order number
  const isOrderNumberSearch =
    !is10DigitPhone && (
      /^(prg|wi|quo|b2b|ord|app|pos|pi)/i.test(cleanQ) ||
      /^[a-z0-9]+-[a-z0-9]+/i.test(cleanQ) ||
      /^\d{4,8}$/.test(cleanQ) ||
      /^wi-|^prg-|^quo-|^pos-|^app-/i.test(cleanQ)
    );

  // When searching by order number, enforce STRICT ISOLATION:
  // ONLY return orders whose order number or id matches.
  if (isOrderNumberSearch) {
    return isOrderNumMatch;
  }

  // If order number matches directly, accept it immediately
  if (isOrderNumMatch) return true;

  // 2. Quotation / Invoice numbers
  if (ord.quotation?.quoteNumber && String(ord.quotation.quoteNumber).toLowerCase().includes(cleanQ)) return true;
  if (ord.quotationId && String(ord.quotationId).toLowerCase().includes(cleanQ)) return true;
  if (ord.invoice?.invoiceNumber && String(ord.invoice.invoiceNumber).toLowerCase().includes(cleanQ)) return true;

  // 3. Customer Info (Name, Email, Company)
  const custName = String(ord.customerName || ord.user?.name || "").toLowerCase();
  if (custName.includes(cleanQ)) return true;

  const custEmail = String(ord.customerEmail || ord.user?.email || "").toLowerCase();
  if (custEmail.includes(cleanQ)) return true;

  const company = String(ord.companyName || ord.user?.companyName || "").toLowerCase();
  if (company.includes(cleanQ)) return true;

  // Customer Type search (e.g. "guest", "walk-in", "b2b")
  const customerType = String(ord.customerType || ord.user?.customerType || "").toLowerCase();
  if (customerType.includes(cleanQ)) return true;

  // 4. Phone matching (ONLY when query contains digits and is phone-like)
  const isNumericPhone = /^[0-9+\s()-]+$/.test(rawQuery.trim());
  const rawPhone = String(ord.customerPhone || ord.user?.phone || "").replace(/\D/g, "");
  const qDigits = cleanQ.replace(/\D/g, "");
  if (isNumericPhone && qDigits.length >= 5 && rawPhone && rawPhone.includes(qDigits)) {
    return true;
  }

  // 5. Shipping Address & Location
  const address = String(ord.shippingAddress || "").toLowerCase();
  if (address.includes(cleanQ)) return true;

  // 6. Courier, AWB & Tracking Number
  const awb = String(ord.awbNumber || ord.trackingNumber || ord.shipment?.trackingNumber || "").toLowerCase();
  if (awb && (awb.includes(cleanQ) || awb.includes(q))) return true;

  const courier = String(ord.courierProvider || ord.courierName || ord.shipment?.courierName || "").toLowerCase();
  if (courier && courier.includes(cleanQ)) return true;

  // 7. Items / Products (Name & SKU)
  if (Array.isArray(ord.items)) {
    for (const item of ord.items) {
      if (!item) continue;
      const itemName = String(item.productName || item.name || "").toLowerCase();
      const itemSku = String(item.productSku || item.sku || "").toLowerCase();
      if (
        itemName.includes(cleanQ) ||
        (itemSku && itemSku.includes(cleanQ))
      ) {
        return true;
      }
    }
  }

  return false;
}

export const STORE_PICKUP_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "ORDER_PLACED", label: "ORDER PLACED" },
  { value: "PAYMENT_CONFIRMED", label: "PAYMENT CONFIRMED" },
  { value: "PROCESSING", label: "PREPARING AT STORE" },
  { value: "PACKED", label: "READY FOR PICKUP" },
  { value: "DELIVERED", label: "PICKED UP" },
  { value: "CANCELLED", label: "CANCELLED" },
];

export const WALK_IN_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "ORDER_PLACED", label: "ORDER PLACED" },
  { value: "PAYMENT_CONFIRMED", label: "PAYMENT CONFIRMED" },
  { value: "PROCESSING", label: "PREPARING" },
  { value: "DELIVERED", label: "COMPLETED" },
  { value: "CANCELLED", label: "CANCELLED" },
];

export function isStorePickupOrder(ord: AdminOrderRecord): boolean {
  const code = (ord.courierCode || "").toUpperCase();
  const provider = (ord.courierProvider || "").toLowerCase();
  const name = (ord.courierName || "").toLowerCase();
  const addr = (ord.shippingAddress || "").toLowerCase();
  const tracking = (ord.trackingNumber || "").toLowerCase();

  return (
    code === "STORE_PICKUP" ||
    provider.includes("in-store pickup") ||
    provider.includes("store pickup") ||
    name.includes("in-store pickup") ||
    name.includes("store pickup") ||
    addr.includes("store pickup") ||
    tracking.includes("counter handover")
  );
}

export function getPageNumbers(currentPage: number, totalPages: number): (number | string)[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, "...", totalPages];
  }
  if (currentPage >= totalPages - 3) {
    return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
}
