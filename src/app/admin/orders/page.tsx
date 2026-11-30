"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { getOrderTimestamp } from "@/data/accountData";
import { PRODUCTS } from "@/data/mockData";
import {
  ShoppingBag,
  Truck,
  CheckCircle2,
  Clock,
  Filter,
  Eye,
  Search,
  X,
  AlertTriangle,
  Plane,
  Package,
  XCircle,
  FileText,
  Printer,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  Quote,
  ArrowRight,
  Calendar,
  Copy,
  Check,
  Phone,
  MessageCircle,
  Mail,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  User,
  MapPin,
  Tag,
  Coins,
  Percent,
  Sparkles,
  Edit,
  Box,
} from "lucide-react";

type OrderDateFilterType =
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
function matchesDateFilter(
  order: any,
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

const ORDER_STATUSES = [
  "ORDER_PLACED",
  "PAYMENT_CONFIRMED",
  "PROCESSING",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
];

function getStatusPillClasses(status: string): string {
  const s = (status || "").toUpperCase();
  if (s.includes("DELIVERED") || s.includes("CONFIRMED")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-300";
  }
  if (
    s.includes("SHIPPED") ||
    s.includes("PACKED") ||
    s.includes("OUT_FOR_DELIVERY")
  ) {
    return "bg-sky-50 text-sky-700 border-sky-300";
  }
  if (s.includes("PROCESSING")) {
    return "bg-blue-50 text-blue-700 border-blue-300";
  }
  if (s.includes("CANCEL")) {
    return "bg-rose-50 text-rose-700 border-rose-300";
  }
  return "bg-amber-50 text-amber-800 border-amber-300";
}

function formatCustomerAddress(rawAddr?: string): string {
  if (!rawAddr) return "";
  let clean = rawAddr
    .replace(/Phone:\s*(\+91\s*)?\d+/gi, "")
    .replace(/Tel:\s*(\+91\s*)?\d+/gi, "")
    .replace(/,\s*,/g, ",")
    .trim()
    .replace(/^,\s*/, "")
    .replace(/,\s*$/, "");
  return clean;
}

type OrderChannelType = "WEBSITE" | "MOBILE_APP" | "WALK_IN";

/**
 * Universal channel classification for all Prayog sales orders.
 * Accurately routes orders to Website Online, Mobile App, or Store Walk-in POS.
 * (Note: B2B quotation inquiries are handled separately in the dedicated B2B Quotations Desk).
 */
function getOrderChannel(ord: any): OrderChannelType {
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
    addr.includes("STORE") ||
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
function matchesOrder(ord: any, rawQuery: string): boolean {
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

function getPageNumbers(currentPage: number, totalPages: number): (number | string)[] {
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

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<OrderDateFilterType>("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const activeSearchRef = useRef(searchQuery);
  activeSearchRef.current = searchQuery;

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Section 31 Shipping Info Modal State
  const [selectedOrderForShipping, setSelectedOrderForShipping] = useState<
    any | null
  >(null);

  // In-place Product Photos & Specs Inspection Modal
  const [selectedProductForSpecs, setSelectedProductForSpecs] = useState<any | null>(null);
  const [activeGalleryImageIndex, setActiveGalleryImageIndex] = useState<number>(0);

  // Copy Order Number Feedback
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Copy Address Feedback
  const [copiedAddress, setCopiedAddress] = useState(false);
  const handleCopyAddress = (addrText: string) => {
    if (!addrText) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(addrText).catch(() => {});
    }
    setCopiedAddress(true);
    setTimeout(() => {
      setCopiedAddress(false);
    }, 2000);
  };

  const handleCopyOrderNumber = (orderNum: string) => {
    if (!orderNum) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(orderNum).catch(() => {});
    }
    setCopiedOrderId(orderNum);
    setTimeout(() => {
      setCopiedOrderId((prev) => (prev === orderNum ? null : prev));
    }, 2000);
  };

  // Printable Thermal Shipping Label Preview Modal State
  const [selectedOrderForLabel, setSelectedOrderForLabel] = useState<any | null>(null);

  const handlePrintShippingLabel = (ord: any) => {
    if (!ord) return;
    const ordAwb =
      ord.awbNumber ||
      ord.trackingNumber ||
      ord.shipment?.trackingNumber ||
      `DEL-${String(ord.orderNumber || "8585").replace(/\D/g, "").slice(-8) || "88221199"}IN`;
    const customerName = ord.user?.name || ord.customerName || "Customer";
    const rawPhone = String(ord.user?.phone || ord.customerPhone || "");
    const customerPhoneDigits = rawPhone.replace(/\D/g, "");
    const customerPhone =
      customerPhoneDigits.length >= 10
        ? `+91 ${customerPhoneDigits.slice(-10)}`
        : rawPhone || "N/A";
    const cleanAddress =
      formatCustomerAddress(ord.shippingAddress) ||
      ord.shippingAddress ||
      "In-Store Counter Pickup";
    const payMethodLower = (ord.paymentMethod || "").toLowerCase();
    const isCod = payMethodLower.includes("cod");
    const totalAmount = Number(ord.totalAmount || 0);
    const weight = ord.weightGm ? `${ord.weightGm}g` : "750g";
    const courier =
      ord.courierProvider ||
      (ord.freightMode === "Air Freight" ? "Bluedart Air" : "Delhivery Surface");
    const orderDate = ord.date || "Recent Order";

    if (typeof window === "undefined") return;

    const printWindow = window.open("", "_blank", "width=600,height=800");
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Shipping Label - #${ord.orderNumber}</title>
          <style>
            @page {
              size: 4in 6in;
              margin: 0;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            }
            body {
              width: 4in;
              height: 6in;
              padding: 12px;
              background: #fff;
              color: #000;
            }
            .label-box {
              border: 2px solid #000;
              height: 100%;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              padding: 10px;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #000;
              padding-bottom: 6px;
            }
            .brand {
              font-size: 15px;
              font-weight: 900;
              letter-spacing: 0.5px;
            }
            .carrier {
              font-size: 11px;
              font-weight: 800;
              text-align: right;
            }
            .barcode-section {
              text-align: center;
              padding: 8px 0;
              border-bottom: 2px solid #000;
            }
            .barcode-svg {
              width: 78%;
              height: 42px;
            }
            .awb-text {
              font-family: monospace;
              font-size: 12px;
              font-weight: 800;
              letter-spacing: 1.5px;
              margin-top: 3px;
            }
            .address-section {
              border-bottom: 2px solid #000;
              padding: 8px 0;
              font-size: 11px;
              line-height: 1.35;
            }
            .section-title {
              font-size: 9px;
              font-weight: 900;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              margin-bottom: 2px;
            }
            .name {
              font-size: 13px;
              font-weight: 800;
            }
            .details-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              border-bottom: 2px solid #000;
              padding: 6px 0;
              font-size: 10px;
            }
            .payment-box {
              border: 2px solid #000;
              padding: 6px;
              text-align: center;
              margin-top: 6px;
              background: #f8f8f8;
            }
            .payment-type {
              font-size: 13px;
              font-weight: 900;
            }
            .collect-amount {
              font-size: 15px;
              font-weight: 900;
              margin-top: 2px;
            }
            .return-address {
              font-size: 8.5px;
              color: #444;
              line-height: 1.3;
              margin-top: 6px;
              border-top: 1px dashed #666;
              padding-top: 4px;
            }
          </style>
        </head>
        <body>
          <div class="label-box">
            <div>
              <div class="header">
                <div>
                  <div class="brand">PRAYOG INDIA</div>
                  <div style="font-size: 8px; font-weight: 600;">HARDWARE & ROBOTICS DISPATCH HUB</div>
                </div>
                <div class="carrier">
                  <div>${courier.toUpperCase()}</div>
                  <div style="font-size: 8.5px; font-weight: 700;">STANDARD DISPATCH</div>
                </div>
              </div>

              <div class="barcode-section">
                <svg class="barcode-svg" viewBox="0 0 200 40">
                  <rect x="5" y="0" width="3" height="40" fill="#000"/>
                  <rect x="11" y="0" width="2" height="40" fill="#000"/>
                  <rect x="16" y="0" width="4" height="40" fill="#000"/>
                  <rect x="23" y="0" width="1" height="40" fill="#000"/>
                  <rect x="27" y="0" width="5" height="40" fill="#000"/>
                  <rect x="35" y="0" width="2" height="40" fill="#000"/>
                  <rect x="40" y="0" width="4" height="40" fill="#000"/>
                  <rect x="47" y="0" width="2" height="40" fill="#000"/>
                  <rect x="52" y="0" width="5" height="40" fill="#000"/>
                  <rect x="60" y="0" width="3" height="40" fill="#000"/>
                  <rect x="66" y="0" width="2" height="40" fill="#000"/>
                  <rect x="71" y="0" width="4" height="40" fill="#000"/>
                  <rect x="78" y="0" width="1" height="40" fill="#000"/>
                  <rect x="82" y="0" width="5" height="40" fill="#000"/>
                  <rect x="90" y="0" width="2" height="40" fill="#000"/>
                  <rect x="95" y="0" width="4" height="40" fill="#000"/>
                  <rect x="102" y="0" width="3" height="40" fill="#000"/>
                  <rect x="108" y="0" width="2" height="40" fill="#000"/>
                  <rect x="113" y="0" width="5" height="40" fill="#000"/>
                  <rect x="121" y="0" width="2" height="40" fill="#000"/>
                  <rect x="126" y="0" width="4" height="40" fill="#000"/>
                  <rect x="133" y="0" width="1" height="40" fill="#000"/>
                  <rect x="137" y="0" width="5" height="40" fill="#000"/>
                  <rect x="145" y="0" width="2" height="40" fill="#000"/>
                  <rect x="150" y="0" width="4" height="40" fill="#000"/>
                  <rect x="157" y="0" width="3" height="40" fill="#000"/>
                  <rect x="163" y="0" width="2" height="40" fill="#000"/>
                  <rect x="168" y="0" width="5" height="40" fill="#000"/>
                  <rect x="176" y="0" width="2" height="40" fill="#000"/>
                  <rect x="181" y="0" width="4" height="40" fill="#000"/>
                  <rect x="188" y="0" width="2" height="40" fill="#000"/>
                  <rect x="193" y="0" width="3" height="40" fill="#000"/>
                </svg>
                <div class="awb-text">AWB: ${ordAwb}</div>
              </div>

              <div class="address-section">
                <div class="section-title">DELIVER TO (RECIPIENT):</div>
                <div class="name">${customerName.toUpperCase()}</div>
                <div>${cleanAddress}</div>
                <div style="font-weight: 700; margin-top: 3px;">TEL: ${customerPhone}</div>
              </div>

              <div class="details-grid">
                <div>
                  <div><strong>Order #:</strong> ${ord.orderNumber}</div>
                  <div><strong>Date:</strong> ${orderDate}</div>
                </div>
                <div style="text-align: right;">
                  <div><strong>Weight:</strong> ${weight}</div>
                  <div><strong>Items:</strong> ${Array.isArray(ord.items) ? ord.items.length : 1} Pcs</div>
                </div>
              </div>

              <div class="payment-box">
                <div class="payment-type">
                  ${isCod ? "CASH ON DELIVERY (COD)" : "PREPAID - DO NOT COLLECT CASH"}
                </div>
                <div class="collect-amount">
                  ${isCod ? `COLLECT: ₹${totalAmount.toLocaleString("en-IN")}` : `VALUE: ₹${totalAmount.toLocaleString("en-IN")}`}
                </div>
              </div>
            </div>

            <div class="return-address">
              <strong>RETURN TO IF UNDELIVERED:</strong><br/>
              Prayog India Logistics Desk, Main Road, Ranchi, Jharkhand - 834001<br/>
              GSTIN: 20AAGCP1234F1Z8 | Contact: +91 87097 89641
            </div>
          </div>
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  /**
   * Fetch orders from the API with strict search and status filtering.
   * Both statusFilter and searchVal are passed explicitly to avoid stale closure bugs.
   * When a search is active, clear existing orders immediately so stale walk-in data
   * never flashes on screen while the new fetch is in-flight.
   */
  const fetchOrders = (searchVal: string, currentStatusFilter: string) => {
    setLoading(true);
    const cleanSearch = searchVal.trim();
    // Immediately clear results when searching by order number so the table
    // never shows stale data from a previous all-orders fetch while loading.
    if (cleanSearch) {
      setOrders([]);
    }
    const queryParams = new URLSearchParams({
      status: currentStatusFilter,
      limit: "200",
    });
    if (cleanSearch) {
      queryParams.set("search", cleanSearch);
    }

    fetch(`/api/admin/orders?${queryParams.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        // Discard responses from older in-flight requests to eliminate race conditions
        if (activeSearchRef.current.trim() !== cleanSearch) {
          return;
        }

        let items: any[] = data.success && data.data?.items ? data.data.items : [];

        // If searching, ensure API items strictly match search query
        if (cleanSearch) {
          items = items.filter((o: any) => matchesOrder(o, cleanSearch));
        }

        // Merge locally stored orders (website + walk-in) for demo/offline fallback.
        try {
          const stored = typeof window !== "undefined" ? localStorage.getItem("prayog_placed_orders") : null;
          const walkinStored = typeof window !== "undefined" ? localStorage.getItem("prayog_walkin_orders") : null;

          let rawLocals: any[] = [];
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) rawLocals.push(...parsed);
          }
          if (walkinStored) {
            const parsedW = JSON.parse(walkinStored);
            if (Array.isArray(parsedW)) rawLocals.push(...parsedW);
          }

          // If searching, ONLY include local orders that strictly match the search query!
          const matchingLocals = cleanSearch
            ? rawLocals.filter((o: any) => matchesOrder(o, cleanSearch))
            : rawLocals;

          if (matchingLocals.length > 0) {
            const existingOrderNums = new Set(items.map((o: any) => o.orderNumber));
            const missingLocals = matchingLocals.filter((o: any) => !existingOrderNums.has(o.orderNumber));
            items = [...items, ...missingLocals];
          }
        } catch {}

        // Sort: newest first
        items.sort(
          (a: any, b: any) =>
            getOrderTimestamp(b) - getOrderTimestamp(a),
        );

        // Final strict verification before updating state
        const strictlyFiltered = cleanSearch
          ? items.filter((o: any) => matchesOrder(o, cleanSearch))
          : items;

        setOrders(strictlyFiltered);
      })
      .catch(() => {
        // Discard errors from older in-flight requests
        if (activeSearchRef.current.trim() !== cleanSearch) {
          return;
        }

        // Offline fallback: load from localStorage only
        try {
          const stored = typeof window !== "undefined" ? localStorage.getItem("prayog_placed_orders") : null;
          const walkinStored = typeof window !== "undefined" ? localStorage.getItem("prayog_walkin_orders") : null;
          let rawLocals: any[] = [];
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) rawLocals.push(...parsed);
          }
          if (walkinStored) {
            const parsedW = JSON.parse(walkinStored);
            if (Array.isArray(parsedW)) rawLocals.push(...parsedW);
          }

          const matchingLocals = cleanSearch
            ? rawLocals.filter((o: any) => matchesOrder(o, cleanSearch))
            : rawLocals;

          matchingLocals.sort(
            (a: any, b: any) =>
              getOrderTimestamp(b) - getOrderTimestamp(a),
          );
          setOrders(matchingLocals);
        } catch {}
      })
      .finally(() => {
        if (activeSearchRef.current.trim() === cleanSearch) {
          setLoading(false);
        }
      });
  };

  // Single unified effect: debounced re-fetch on any search/status change.
  // Using a single effect prevents both effects from firing simultaneously and racing each other.
  // Status filter changes trigger immediately (0ms); search queries debounce at 350ms.
  useEffect(() => {
    const delay = searchQuery.trim() ? 350 : 0;
    const timer = setTimeout(() => {
      fetchOrders(searchQuery, statusFilter);
    }, delay);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, statusFilter]);

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    const cleanId = orderId.replace(/^ord-/, "").trim();

    // 1. Update in-memory state
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ||
        o.id === cleanId ||
        o.orderNumber === orderId ||
        o.orderNumber === cleanId
          ? { ...o, status: newStatus }
          : o,
      ),
    );

    // 2. Synchronize localStorage prayog_placed_orders & prayog_walkin_orders
    try {
      if (typeof window !== "undefined") {
        ["prayog_placed_orders", "prayog_walkin_orders"].forEach((storageKey) => {
          const stored = localStorage.getItem(storageKey);
          if (stored) {
            try {
              const list = JSON.parse(stored);
              if (Array.isArray(list)) {
                let changed = false;
                const updatedList = list.map((item: any) => {
                  const match =
                    item.id === orderId ||
                    item.id === cleanId ||
                    item.orderNumber === orderId ||
                    item.orderNumber === cleanId ||
                    item.orderNumber?.replace(/^ord-/, "") === cleanId;
                  if (match) {
                    changed = true;
                    return { ...item, status: newStatus };
                  }
                  return item;
                });
                if (changed) {
                  localStorage.setItem(storageKey, JSON.stringify(updatedList));
                }
              }
            } catch {}
          }
        });

        // Broadcast cross-tab and in-tab sync events
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(
          new CustomEvent("prayog_orders_updated", {
            detail: { orderId, status: newStatus },
          }),
        );
      }
    } catch (e) {
      console.warn("Could not sync local order status:", e);
    }

    // 3. Persist to API
    try {
      await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    } catch {}
  };

  const isDateActive = dateFilter !== "all";
  const dateFilterLabel = useMemo(() => {
    if (dateFilter === "today") {
      return `Today (${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })})`;
    }
    if (dateFilter === "yesterday") return "Yesterday";
    if (dateFilter === "last_7_days") return "Last 7 Days";
    if (dateFilter === "last_30_days") return "Last 30 Days";
    if (dateFilter === "this_month") {
      return `This Month (${new Date().toLocaleDateString("en-IN", { month: "long" })})`;
    }
    if (dateFilter === "custom") {
      if (customStartDate && customEndDate) return `${customStartDate} → ${customEndDate}`;
      if (customStartDate) return `From ${customStartDate}`;
      if (customEndDate) return `Up to ${customEndDate}`;
      return "Custom Range";
    }
    return "All Dates";
  }, [dateFilter, customStartDate, customEndDate]);

  // Channel selector counts reflect active search query and date filter so counts match current results
  const searchFilteredOrders = useMemo(() => {
    let result = orders;
    if (searchQuery.trim()) {
      result = result.filter((o) => matchesOrder(o, searchQuery));
    }
    if (dateFilter !== "all") {
      result = result.filter((o) =>
        matchesDateFilter(o, dateFilter, customStartDate, customEndDate)
      );
    }
    return result;
  }, [orders, searchQuery, dateFilter, customStartDate, customEndDate]);

  // Safe, instant, client-side order filtering:
  // Strictly renders ONLY orders matching active channel, date filter, and search query.
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim();
    return orders.filter((ord) => {
      const ordChannel = getOrderChannel(ord);
      const matchesChannel =
        channelFilter === "all" || ordChannel === channelFilter;
      if (!matchesChannel) return false;

      if (dateFilter !== "all") {
        if (!matchesDateFilter(ord, dateFilter, customStartDate, customEndDate)) {
          return false;
        }
      }

      if (!q) return true;

      return matchesOrder(ord, q);
    });
  }, [orders, searchQuery, channelFilter, dateFilter, customStartDate, customEndDate]);

  // Automatically reset to page 1 whenever any filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, channelFilter, dateFilter, customStartDate, customEndDate, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredOrders.length);

  const paginatedOrders = useMemo(() => {
    return filteredOrders.slice(startIndex, startIndex + pageSize);
  }, [filteredOrders, startIndex, pageSize]);

  return (
    <div className="w-full space-y-4 sm:space-y-6 animate-in fade-in duration-300">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-slate-200/90 pb-3 sm:pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-[#00AEEF] bg-[#E0F7FC] px-2.5 sm:px-3 py-0.5 rounded-full border border-[#00AEEF]/20">
              Super Admin Operations · Orders &amp; Logistics Control
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Order Fulfillment &amp; Channel Dispatch
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5">
            Real-time fulfillment desk for all orders originating from the{" "}
            <strong>Prayog Website Store</strong>, <strong>Mobile App</strong>,
            and physical store branches.
          </p>
        </div>
      </div>

      {/* Dedicated B2B Inquiries Shortcut Notice */}
      <div className="bg-gradient-to-r from-amber-50 to-orange-50/50 border border-amber-200/90 rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 shadow-2xs">
        <div className="flex items-center gap-2 sm:gap-2.5 text-[11px] sm:text-xs text-amber-950">
          <span className="p-1 sm:p-1.5 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
            <Quote className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
          <span className="font-semibold line-clamp-2 sm:line-clamp-none">
            Institutional quote requests and B2B queries are managed separately in the dedicated <strong>B2B Quotations Desk</strong>.
          </span>
        </div>
        <Link
          href="/admin/quotations"
          className="inline-flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white px-3 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all shadow-2xs w-full sm:w-auto shrink-0"
        >
          <span>Open B2B Quotations Desk</span>
          <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
        </Link>
      </div>

      {/* Channel Selector Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden -mx-3 px-3 sm:mx-0 sm:px-0">
        {[
          {
            id: "all",
            label: "All Channels",
            icon: ShoppingBag,
            count: searchFilteredOrders.length,
          },
          {
            id: "WEBSITE",
            label: "Website Orders",
            count: searchFilteredOrders.filter((o) => getOrderChannel(o) === "WEBSITE").length,
          },
          {
            id: "MOBILE_APP",
            label: "Mobile App",
            count: searchFilteredOrders.filter((o) => getOrderChannel(o) === "MOBILE_APP").length,
          },
          {
            id: "WALK_IN",
            label: "Store Walk-ins",
            count: searchFilteredOrders.filter((o) => getOrderChannel(o) === "WALK_IN").length,
          },
        ].map((tab) => {
          const active = channelFilter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setChannelFilter(tab.id)}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs shrink-0 whitespace-nowrap ${
                active
                  ? "bg-[#00AEEF] text-white shadow-md shadow-[#00AEEF]/20 ring-2 ring-[#00AEEF]/30"
                  : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Channel & Search Context Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 bg-gradient-to-r from-slate-50 via-sky-50/30 to-slate-50 border border-slate-200/90 rounded-xl sm:rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-2xs">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div
            className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 animate-pulse ${
              searchQuery.trim()
                ? "bg-amber-500 ring-4 ring-amber-100"
                : isDateActive
                ? "bg-[#00AEEF] ring-4 ring-sky-100"
                : channelFilter === "WEBSITE"
                ? "bg-blue-500 ring-4 ring-blue-100"
                : channelFilter === "WALK_IN"
                  ? "bg-emerald-500 ring-4 ring-emerald-100"
                  : channelFilter === "MOBILE_APP"
                    ? "bg-purple-500 ring-4 ring-purple-100"
                    : "bg-[#00AEEF] ring-4 ring-sky-100"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="font-extrabold text-[11px] sm:text-xs text-slate-900 truncate">
                {searchQuery.trim()
                  ? "Search Results:"
                  : isDateActive
                  ? `${dateFilterLabel}:`
                  : channelFilter === "all"
                  ? "Multi-Channel Overview:"
                  : channelFilter === "WEBSITE"
                    ? "Website Fulfillment:"
                    : channelFilter === "MOBILE_APP"
                      ? "Mobile App Dispatch:"
                      : "Store Walk-in Desk:"}
              </span>
              {isDateActive && (
                <span className="inline-flex items-center gap-1 bg-[#E0F7FC] text-[#007EA7] border border-[#00AEEF]/30 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold">
                  <Calendar className="w-2.5 h-2.5" />
                  <span>{dateFilterLabel}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilter("all");
                      setCustomStartDate("");
                      setCustomEndDate("");
                    }}
                    className="hover:text-red-600 font-black cursor-pointer ml-0.5"
                    title="Remove date filter"
                  >
                    ✕
                  </button>
                </span>
              )}
            </div>
            <p className="text-[10.5px] sm:text-xs text-slate-600 font-medium line-clamp-2 sm:line-clamp-none mt-0.5">
              {searchQuery.trim()
                ? filteredOrders.length === 0
                  ? `No orders matching "${searchQuery.trim()}".`
                  : `Displaying ${filteredOrders.length} order(s) matching "${searchQuery.trim()}"${isDateActive ? ` (${dateFilterLabel})` : ""}.`
                : channelFilter === "all"
                ? `Displaying ${filteredOrders.length} order(s) across Website, Store POS, and Mobile App${isDateActive ? ` (${dateFilterLabel})` : ""}.`
                : channelFilter === "WEBSITE"
                  ? `Displaying ${filteredOrders.length} online orders placed via Prayog Web Store${isDateActive ? ` (${dateFilterLabel})` : ""}.`
                  : channelFilter === "MOBILE_APP"
                    ? `Displaying ${filteredOrders.length} direct orders received via Prayog Mobile App${isDateActive ? ` (${dateFilterLabel})` : ""}.`
                    : `Displaying ${filteredOrders.length} counter sale receipts fulfilled at physical branches${isDateActive ? ` (${dateFilterLabel})` : ""}.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-[11px] font-black text-rose-600 hover:underline cursor-pointer shrink-0"
            >
              Clear Search ✕
            </button>
          )}
          {isDateActive && (
            <button
              type="button"
              onClick={() => {
                setDateFilter("all");
                setCustomStartDate("");
                setCustomEndDate("");
              }}
              className="text-[11px] font-black text-[#00AEEF] hover:underline cursor-pointer shrink-0"
            >
              All Dates ✕
            </button>
          )}
          {channelFilter !== "all" && !searchQuery.trim() && (
            <button
              onClick={() => setChannelFilter("all")}
              className="text-[11px] font-black text-[#00AEEF] hover:underline cursor-pointer shrink-0"
            >
              All Channels →
            </button>
          )}
        </div>
      </div>

      {/* 2. Search & Filter Bar */}
      <div className="bg-white p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5 sm:space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3">
          {/* Search Input */}
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search orders, customer, phone..."
              className="w-full bg-slate-50 border border-slate-200 pl-10 pr-9 py-2 sm:py-2.5 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[#00AEEF] focus:ring-2 focus:ring-[#00AEEF]/10 transition-all shadow-2xs placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                title="Clear Search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Symmetrical Filter Dropdowns: Date Range & Order Status */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Date Range Selector Dropdown */}
            <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-1.5 sm:gap-2 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 focus-within:border-[#00AEEF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#00AEEF]/10 transition-all shadow-2xs">
              <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#00AEEF] shrink-0" />
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as OrderDateFilterType)}
                className="w-full bg-transparent text-xs text-slate-800 font-bold focus:outline-none cursor-pointer truncate pr-1"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last_7_days">Last 7 Days</option>
                <option value="last_30_days">Last 30 Days</option>
                <option value="this_month">This Month</option>
                <option value="custom">Custom Range...</option>
              </select>
            </div>

            {/* Order Status Selector */}
            <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-1.5 sm:gap-2 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 focus-within:border-[#00AEEF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#00AEEF]/10 transition-all shadow-2xs">
              <Filter className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-transparent text-xs text-slate-800 font-bold focus:outline-none cursor-pointer truncate pr-1"
              >
                <option value="all">All Statuses</option>
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {dateFilter === "custom" && (
          <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-100 animate-in fade-in slide-in-from-top-1 duration-200">
            <span className="text-xs font-black uppercase text-slate-600 tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#00AEEF]" />
              Custom Date Window:
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs">
                <span className="text-[10px] font-black uppercase text-slate-400">From</span>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs"
                />
              </div>
              <span className="text-slate-400 text-xs font-bold">to</span>
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs">
                <span className="text-[10px] font-black uppercase text-slate-400">To</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs"
                />
              </div>
            </div>
            {(customStartDate || customEndDate) && (
              <button
                type="button"
                onClick={() => {
                  setCustomStartDate("");
                  setCustomEndDate("");
                }}
                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
              >
                Clear Dates
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. Orders & Section 31 Shipping Info Table */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-12 text-center text-slate-400 text-xs font-medium">
            Loading customer orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center">
            <div className="max-w-sm mx-auto space-y-3 px-4">
              <Search className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="font-extrabold text-slate-800 text-sm">
                {searchQuery
                  ? `No orders matching "${searchQuery}"`
                  : isDateActive
                  ? `No orders found for ${dateFilter === "today" ? "today" : dateFilter === "yesterday" ? "yesterday" : dateFilterLabel}`
                  : "No orders found"}
              </div>
              <p className="text-xs text-slate-500">
                {searchQuery
                  ? "We couldn't find any orders matching this order number, customer name, phone, or tracking ID."
                  : isDateActive
                  ? "There are no customer orders recorded in the system for this specific time window."
                  : "No orders currently match the selected status or channel."}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
                {isDateActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilter("all");
                      setCustomStartDate("");
                      setCustomEndDate("");
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00AEEF] hover:bg-[#0098d1] text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    Show All Dates
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Layout (< md): Touch-friendly Order Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {paginatedOrders.map((ord) => {
                const ordChannel = getOrderChannel(ord);
                const orderTs = getOrderTimestamp(ord);
                const ordDate = orderTs > 0 ? new Date(orderTs) : null;
                const isOrderToday = ordDate
                  ? ordDate.getFullYear() === new Date().getFullYear() &&
                    ordDate.getMonth() === new Date().getMonth() &&
                    ordDate.getDate() === new Date().getDate()
                  : false;

                const formattedDate =
                  orderTs > 0
                    ? {
                        dateStr: new Date(orderTs).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        }),
                        timeStr: new Date(orderTs).toLocaleTimeString("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                        }),
                      }
                    : {
                        dateStr: ord.date || "Recent Order",
                        timeStr: "",
                      };

                const customerName =
                  ord.user?.name ||
                  ord.customerName ||
                  (ordChannel === "WALK_IN"
                    ? "Walk-in Customer"
                    : "Guest Customer");

                const rawPhone = String(
                  ord.user?.phone || ord.customerPhone || ""
                );
                const customerPhoneDigits = rawPhone.replace(/\D/g, "");
                const cleanAddress = formatCustomerAddress(ord.shippingAddress);

                const payMethodLower = (ord.paymentMethod || "").toLowerCase();
                const isCod = payMethodLower.includes("cod");
                const isBankTransfer =
                  payMethodLower.includes("neft") ||
                  payMethodLower.includes("rtgs") ||
                  payMethodLower.includes("bank");

                return (
                  <div key={ord.id} className="p-3.5 space-y-2.5">
                    {/* Header Row: ID, Channel, and Date */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 text-xs">
                          #{ord.orderNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyOrderNumber(ord.orderNumber)}
                          title="Copy Order ID"
                          className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
                        >
                          {copiedOrderId === ord.orderNumber ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                        {ordChannel === "WEBSITE" ? (
                          <span className="inline-flex items-center bg-sky-50 text-[#005CA9] border border-sky-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                            Online
                          </span>
                        ) : ordChannel === "WALK_IN" ? (
                          <span className="inline-flex items-center bg-emerald-50 text-emerald-800 border border-emerald-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                            Store POS
                          </span>
                        ) : (
                          <span className="inline-flex items-center bg-purple-50 text-purple-800 border border-purple-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                            Mobile App
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {formattedDate.dateStr}
                        </span>
                        {isOrderToday && (
                          <span className="ml-1 bg-emerald-100 text-emerald-800 text-[8.5px] font-black px-1.5 py-0.2 rounded uppercase tracking-wider">
                            Today
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Customer Info & Action Icons */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 text-xs truncate">
                          {customerName}
                        </span>
                        {ord.customerType === "GUEST" ||
                        ord.user?.customerType === "GUEST" ||
                        (!ord.user && ordChannel !== "WALK_IN") ? (
                          <span className="bg-zinc-100 text-zinc-600 border border-zinc-200 text-[8.5px] font-bold px-1 rounded uppercase">
                            Guest
                          </span>
                        ) : ordChannel === "WALK_IN" ? (
                          <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[8.5px] font-bold px-1 rounded uppercase">
                            POS
                          </span>
                        ) : null}
                      </div>

                      {customerPhoneDigits.length >= 10 && (
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={`https://wa.me/91${customerPhoneDigits.slice(
                              -10
                            )}?text=${encodeURIComponent(
                              `Hello ${customerName}, regarding your Prayog India Order #${ord.orderNumber}:`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Chat on WhatsApp"
                            className="p-1 rounded text-emerald-600 bg-emerald-50 hover:bg-emerald-100 transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={`tel:+91${customerPhoneDigits.slice(-10)}`}
                            title="Call Customer"
                            className="p-1 rounded text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Clean Address */}
                    <div className="text-[11px] text-slate-500 line-clamp-1 leading-tight">
                      {cleanAddress ||
                        (ordChannel === "WALK_IN"
                          ? "In-Store Counter Collection"
                          : "Online Order Delivery")}
                    </div>

                    {/* Payment & Logistics Badges */}
                    <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-600 text-[10.5px]">
                          {isCod ? "COD" : isBankTransfer ? "BANK TRANSFER" : "PREPAID"}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                            ord.paymentStatus === "PAID"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {ord.paymentStatus === "PAID" ? "PAID" : "PENDING"}
                        </span>
                      </div>
                      <div className="text-slate-500 text-[10.5px] flex items-center gap-1">
                        {ord.freightMode === "Air Freight" ? (
                          <Plane className="w-3 h-3 text-blue-600 shrink-0" />
                        ) : (
                          <Truck className="w-3 h-3 text-emerald-600 shrink-0" />
                        )}
                        <span className="truncate max-w-[120px]">
                          {ordChannel === "WALK_IN"
                            ? ord.courierProvider || "Store Counter"
                            : ord.courierProvider || "Delhivery Surface"}
                        </span>
                      </div>
                    </div>

                    {/* Amount, Status Select, & VIEW Button */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                      <div className="font-extrabold text-slate-900 text-sm">
                        ₹{ord.totalAmount?.toLocaleString("en-IN")}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative inline-block">
                          <select
                            value={ord.status}
                            onChange={(e) =>
                              handleStatusChange(ord.id, e.target.value)
                            }
                            className={`appearance-none font-bold text-[10px] pl-2.5 pr-5 py-1 rounded-full border cursor-pointer focus:outline-none transition-all shadow-2xs tracking-wide uppercase ${getStatusPillClasses(
                              ord.status
                            )}`}
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st.replace(/_/g, " ")}
                              </option>
                            ))}
                          </select>
                          <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 text-[8px]">
                            ▼
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedOrderForShipping(ord)}
                          className="bg-neutral-900 hover:bg-black text-white px-3 py-1 rounded-md font-bold text-[11px] uppercase tracking-wider transition-all shadow-xs inline-flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
                        >
                          <span>VIEW</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Layout (hidden md:block): Full Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10.5px] tracking-wider">
                  <tr>
                    <th className="p-4">Order ID</th>
                    <th className="p-4">Date</th>
                    <th className="p-4">Customer</th>
                    <th className="p-4">Payment</th>
                    <th className="p-4">Total</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {paginatedOrders.map((ord) => {
                    const ordChannel = getOrderChannel(ord);
                    const orderTs = getOrderTimestamp(ord);
                    const ordDate = orderTs > 0 ? new Date(orderTs) : null;
                    const isOrderToday = ordDate
                      ? ordDate.getFullYear() === new Date().getFullYear() &&
                        ordDate.getMonth() === new Date().getMonth() &&
                        ordDate.getDate() === new Date().getDate()
                      : false;

                    const formattedDate =
                      orderTs > 0
                        ? {
                            dateStr: new Date(orderTs).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            }),
                            timeStr: new Date(orderTs).toLocaleTimeString("en-US", {
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: true,
                            }),
                          }
                        : {
                            dateStr: ord.date || "Recent Order",
                            timeStr: "",
                          };

                    const customerName =
                      ord.user?.name ||
                      ord.customerName ||
                      (ordChannel === "WALK_IN"
                        ? "Walk-in Customer"
                        : "Guest Customer");

                    const rawPhone = String(
                      ord.user?.phone || ord.customerPhone || ""
                    );
                    const customerPhoneDigits = rawPhone.replace(/\D/g, "");

                    const cleanAddress = formatCustomerAddress(ord.shippingAddress);

                    const payMethodLower = (ord.paymentMethod || "").toLowerCase();
                    const isCod = payMethodLower.includes("cod");
                    const isBankTransfer =
                      payMethodLower.includes("neft") ||
                      payMethodLower.includes("rtgs") ||
                      payMethodLower.includes("bank");

                    const cleanPaymentGateway = (ord.paymentMethod || "ONLINE")
                      .toUpperCase()
                      .replace(/_/g, " ");

                    return (
                      <tr
                        key={ord.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        {/* 1. ORDER ID */}
                        <td className="p-4 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 text-xs">
                            <span>#{ord.orderNumber}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderNumber(ord.orderNumber)}
                              title={
                                copiedOrderId === ord.orderNumber
                                  ? "Copied to clipboard!"
                                  : "Copy Order ID"
                              }
                              className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
                            >
                              {copiedOrderId === ord.orderNumber ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          <div className="mt-1 flex items-center gap-1 flex-wrap">
                            {ordChannel === "WEBSITE" ? (
                              <span className="inline-flex items-center gap-1 bg-sky-50 text-[#005CA9] border border-sky-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                                Website Online
                              </span>
                            ) : ordChannel === "WALK_IN" ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                                {ord.orderNumber?.includes("PAT") ||
                                ord.shippingAddress?.includes("Patna")
                                  ? "Patna Store"
                                  : ord.orderNumber?.includes("RAN") ||
                                    ord.shippingAddress?.includes("Ranchi")
                                  ? "Ranchi Hub"
                                  : ord.orderNumber?.includes("DEL") ||
                                    ord.shippingAddress?.includes("Delhi")
                                  ? "Delhi Branch"
                                  : "Store POS"}{" "}
                                Walk-in
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-800 border border-purple-200/90 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider">
                                Mobile App
                              </span>
                            )}
                          </div>

                          {ord.quotation && (
                            <div className="mt-1">
                              <span className="text-[9.5px] font-mono font-bold bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.2 rounded">
                                Quote #{ord.quotation.quoteNumber}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* 2. DATE */}
                        <td className="p-4 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900 text-xs">
                            {formattedDate.dateStr}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-1.5">
                            <span>{formattedDate.timeStr}</span>
                            {isOrderToday && (
                              <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black px-1.5 py-0.2 rounded uppercase tracking-wider">
                                Today
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 3. CUSTOMER */}
                        <td className="p-4 align-top max-w-[260px]">
                          <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                            <span>{customerName}</span>
                            {ord.customerType === "GUEST" ||
                            ord.user?.customerType === "GUEST" ||
                            (!ord.user && ordChannel !== "WALK_IN") ? (
                              <span className="bg-zinc-100 text-zinc-600 border border-zinc-200 text-[9px] font-bold px-1 rounded uppercase">
                                Guest
                              </span>
                            ) : ordChannel === "WALK_IN" ? (
                              <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-bold px-1 rounded uppercase">
                                POS
                              </span>
                            ) : null}
                          </div>

                          {cleanAddress ? (
                            <div
                              className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-tight"
                              title={ord.shippingAddress}
                            >
                              {cleanAddress}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 italic mt-0.5">
                              {ordChannel === "WALK_IN"
                                ? "In-Store Counter Collection"
                                : "Online Order Delivery"}
                            </div>
                          )}

                          {customerPhoneDigits.length >= 10 ? (
                            <div className="text-[11px] text-slate-600 font-mono mt-1 flex items-center gap-2">
                              <span>+91 {customerPhoneDigits.slice(-10)}</span>
                              <a
                                href={`https://wa.me/91${customerPhoneDigits.slice(
                                  -10
                                )}?text=${encodeURIComponent(
                                  `Hello ${customerName}, regarding your Prayog India Order #${ord.orderNumber}:`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Chat on WhatsApp"
                                className="p-1 rounded text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                              <a
                                href={`tel:+91${customerPhoneDigits.slice(-10)}`}
                                title="Call Customer"
                                className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400 font-mono mt-1">
                              {ordChannel === "WALK_IN"
                                ? "In-Store Counter"
                                : "Direct Online Order"}
                            </div>
                          )}
                        </td>

                        {/* 4. PAYMENT & LOGISTICS */}
                        <td className="p-4 align-top">
                          <div className="font-bold text-slate-900 text-xs">
                            {isCod
                              ? "CASH ON DELIVERY"
                              : isBankTransfer
                              ? "BANK TRANSFER"
                              : "PREPAID"}
                          </div>

                          <div className="text-[11px] mt-0.5">
                            {isBankTransfer ? (
                              <a
                                href={`/admin/payments?search=${encodeURIComponent(
                                  ord.orderNumber
                                )}`}
                                className="inline-flex items-center gap-1 font-bold text-[#005CA9] hover:underline"
                                title="Review in Bank Verification Desk"
                              >
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[9.5px] font-black ${
                                    ord.paymentStatus === "PAID"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {ord.paymentStatus === "PAID"
                                    ? "PAID (VERIFIED)"
                                    : "PENDING UTR"}
                                </span>
                              </a>
                            ) : ord.paymentStatus === "PAID" ? (
                              <span className="font-bold text-emerald-600">
                                PAID ({cleanPaymentGateway})
                              </span>
                            ) : (
                              <span className="font-semibold text-slate-500">
                                PENDING ({cleanPaymentGateway})
                              </span>
                            )}
                          </div>

                          {/* Courier Provider */}
                          <div className="text-[10.5px] text-slate-500 flex items-center gap-1 mt-1 font-medium">
                            {ord.freightMode === "Air Freight" ? (
                              <Plane className="w-3 h-3 text-blue-600 shrink-0" />
                            ) : (
                              <Truck className="w-3 h-3 text-emerald-600 shrink-0" />
                            )}
                            <span>
                              {ordChannel === "WALK_IN"
                                ? ord.courierProvider || "Store Counter"
                                : ord.courierProvider || "Delhivery Surface"}
                            </span>
                          </div>

                          {/* Restricted Item if applicable */}
                          {ord.hasRestrictedItem && (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-0.5 bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.2 rounded text-[9px] font-bold">
                                <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
                                <span>Battery (DGCA)</span>
                              </span>
                            </div>
                          )}
                        </td>

                        {/* 5. TOTAL */}
                        <td className="p-4 align-top whitespace-nowrap">
                          <div className="font-extrabold text-slate-900 text-sm">
                            ₹{ord.totalAmount?.toLocaleString("en-IN")}
                          </div>
                        </td>

                        {/* 6. STATUS */}
                        <td className="p-4 align-top whitespace-nowrap">
                          <div className="relative inline-block">
                            <select
                              value={ord.status}
                              onChange={(e) =>
                                handleStatusChange(ord.id, e.target.value)
                              }
                              className={`appearance-none font-bold text-[11px] pl-3 pr-6 py-1 rounded-full border cursor-pointer focus:outline-none transition-all shadow-2xs tracking-wide uppercase ${getStatusPillClasses(
                                ord.status
                              )}`}
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st.replace(/_/g, " ")}
                                </option>
                              ))}
                            </select>
                            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 text-[9px]">
                              ▼
                            </span>
                          </div>
                        </td>

                        {/* 7. ACTIONS */}
                        <td className="p-4 align-top text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForShipping(ord)}
                            className="bg-neutral-900 hover:bg-black text-white px-4 py-1.5 rounded-md font-bold text-xs uppercase tracking-wider transition-all shadow-xs inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                          >
                            <span>VIEW</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* 4. Pagination Controls */}
        {filteredOrders.length > 0 && (
          <div className="p-3 sm:p-4 border-t border-slate-200/90 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            {/* Left: Page Size Selector & Range Summary */}
            <div className="flex items-center justify-between sm:justify-start w-full sm:w-auto gap-2.5 text-slate-600 font-medium">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-semibold text-[11px] sm:text-xs">Per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 text-xs font-bold text-slate-800 bg-slate-50 hover:bg-slate-100 transition-colors focus:outline-none focus:border-[#00AEEF] cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
              <span className="text-slate-300 hidden sm:inline">|</span>
              <span className="text-slate-700 font-semibold text-[11px] sm:text-xs">
                Showing <strong className="text-slate-900">{startIndex + 1}</strong> to{" "}
                <strong className="text-slate-900">{endIndex}</strong> of{" "}
                <strong className="text-slate-900">{filteredOrders.length}</strong>
              </span>
            </div>

            {/* Right: Page Navigation Controls */}
            <div className="flex items-center justify-center gap-1 flex-wrap">
              <button
                type="button"
                title="First Page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(1)}
                className="p-1 sm:p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Previous Page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1 sm:p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 px-0.5 sm:px-1">
                {getPageNumbers(currentPage, totalPages).map((p, idx) => {
                  if (p === "...") {
                    return (
                      <span key={`ellipsis-${idx}`} className="px-1.5 sm:px-2 text-slate-400 font-bold select-none text-xs">
                        ...
                      </span>
                    );
                  }
                  const pageNum = Number(p);
                  const isActive = pageNum === currentPage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`min-w-7 h-7 sm:min-w-8 sm:h-8 px-1.5 sm:px-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#00AEEF] text-white shadow-xs font-black"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                title="Next Page"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1 sm:p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Last Page"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="p-1 sm:p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Order Details & Picking Inspection Modal */}
      {selectedOrderForShipping && !selectedProductForSpecs && (() => {
        const ord = selectedOrderForShipping;
        const orderTs = getOrderTimestamp(ord);
        const formattedPlacedDate = orderTs
          ? new Date(orderTs).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            }) +
            " at " +
            new Date(orderTs).toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })
          : ord.date || "Recently";

        const orderStatus = (ord.status || "ORDER_PLACED").toUpperCase();
        const isCancelled = orderStatus.includes("CANCEL");
        const isDelivered = orderStatus.includes("DELIVER");
        const isConfirmed =
          orderStatus.includes("CONFIRM") ||
          orderStatus.includes("PAID") ||
          orderStatus.includes("DISPATCH") ||
          orderStatus.includes("SHIPPED");

        const statusBadgeClass = isCancelled
          ? "bg-rose-50 text-rose-700 border-rose-200/80"
          : isDelivered || isConfirmed
          ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
          : "bg-amber-50 text-amber-700 border-amber-200/80";

        const customerName =
          ord.user?.name || ord.customerName || "Customer";
        const rawPhone = String(ord.user?.phone || ord.customerPhone || "");
        const customerPhoneDigits = rawPhone.replace(/\D/g, "");
        const customerPhone =
          customerPhoneDigits.length >= 10
            ? `+91 ${customerPhoneDigits.slice(-10)}`
            : rawPhone || null;
        const customerEmail =
          ord.user?.email || ord.customerEmail || null;

        // Clean customer address: format and remove redundant customer name prefix if present
        let cleanDisplayAddress =
          formatCustomerAddress(ord.shippingAddress) ||
          ord.shippingAddress ||
          "";
        if (
          customerName &&
          cleanDisplayAddress
            .toLowerCase()
            .startsWith(customerName.toLowerCase())
        ) {
          cleanDisplayAddress = cleanDisplayAddress
            .slice(customerName.length)
            .replace(/^[\s,:-]+/, "");
        }

        const payMethodLower = (ord.paymentMethod || "").toLowerCase();
        const isCod = payMethodLower.includes("cod");
        const isBankTransfer =
          payMethodLower.includes("neft") ||
          payMethodLower.includes("rtgs") ||
          payMethodLower.includes("bank");
        const isPayU = payMethodLower.includes("payu");
        const isUpi = payMethodLower.includes("upi");

        const paymentMethodLabel = isCod
          ? "CASH ON DELIVERY (COD)"
          : isBankTransfer
          ? "BANK TRANSFER (NEFT/RTGS)"
          : isPayU
          ? "PREPAID (PAYU)"
          : isUpi
          ? "PREPAID (UPI)"
          : (ord.paymentMethod || "PREPAID").toUpperCase();

        const isPaid = (ord.paymentStatus || "").toUpperCase() === "PAID";
        const paymentStatusMessage = isCancelled
          ? "Order Cancelled"
          : isPaid
          ? "Payment Confirmed"
          : isCod
          ? "Cash on Delivery (Pending Collection)"
          : "Pending Verification";

        const totalAmount = Number(ord.totalAmount || 0);
        const items = Array.isArray(ord.items) ? ord.items : [];
        const itemsSubtotal = items.reduce(
          (acc: number, item: any) =>
            acc +
            (item.qty || item.quantity || 1) *
              (item.price || item.unitPrice || 0),
          0
        );
        const subtotal = itemsSubtotal > 0 ? itemsSubtotal : totalAmount;
        const shippingCost =
          ord.shippingCost != null
            ? Number(ord.shippingCost)
            : totalAmount > subtotal
            ? totalAmount - subtotal
            : 0;
        const taxAmount =
          ord.taxAmount != null ? Number(ord.taxAmount) : 0;
        const totalUnits = items.reduce(
          (acc: number, item: any) =>
            acc + (item.qty || item.quantity || 1),
          0
        );

        // Discounts breakdown: Coupon, Coins/Loyalty & Promotional
        const couponCode = ord.couponCode || ord.coupon || "";
        let couponDiscount = Number(ord.couponDiscount || 0);
        const rewardPointsUsed = Number(
          ord.rewardPointsUsed || ord.pointsUsed || ord.coinsUsed || 0
        );
        let rewardDiscount = Number(ord.rewardDiscount || 0);
        if (rewardPointsUsed > 0 && rewardDiscount === 0) {
          rewardDiscount = Math.round(rewardPointsUsed * 0.5);
        }

        const discountAmount = Number(ord.discountAmount || 0);
        const impliedDiscount = Math.max(0, subtotal + shippingCost - totalAmount);

        if (couponDiscount === 0 && impliedDiscount > 0) {
          const remainderAfterCoins = Math.max(0, impliedDiscount - rewardDiscount);
          if (couponCode || remainderAfterCoins > 0) {
            couponDiscount = remainderAfterCoins;
          }
        }

        const accountedDiscount = couponDiscount + rewardDiscount;
        const otherDiscount =
          discountAmount > accountedDiscount
            ? discountAmount - accountedDiscount
            : (impliedDiscount > accountedDiscount
            ? impliedDiscount - accountedDiscount
            : 0);

        const totalSavings = accountedDiscount + otherDiscount;

        const ordAwb =
          ord.awbNumber ||
          ord.trackingNumber ||
          ord.shipment?.trackingNumber ||
          `DEL-${String(ord.orderNumber || "8585").replace(/\D/g, "").slice(-8) || "88221199"}IN`;

        return (
          <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-2.5 sm:p-5">
            <div
              onClick={() => setSelectedOrderForShipping(null)}
              className="fixed inset-0 bg-slate-900/60 animate-in fade-in transition-opacity"
            />
            <div className="relative max-w-5xl w-full bg-[#F8FAFC] rounded-2xl sm:rounded-[24px] p-3.5 sm:p-6 lg:p-8 shadow-2xl border border-slate-200 z-10 space-y-3.5 sm:space-y-5 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
              {/* Modal Top Header Bar */}
              <div className="flex items-start sm:items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <h3 className="text-base sm:text-2xl font-black text-slate-900 tracking-tight">
                      Order #{ord.orderNumber}
                    </h3>
                    <span className="text-[11px] sm:text-xs text-slate-500 font-medium">
                      • Placed on {formattedPlacedDate}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrderForShipping(null)}
                  className="p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
                  title="Close modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 1. Unified Dispatch & Shipping Manifest Box (One Div for Label & Logistics) */}
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
                {/* Unified Manifest Header Strip */}
                <div className="bg-slate-50/90 border-b border-slate-200/80 px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 bg-[#00AEEF]/10 text-[#007EA7] border border-[#00AEEF]/30 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                      <Truck className="w-3.5 h-3.5" />
                      <span>Shipping &amp; Delivery Manifest</span>
                    </span>
                    <span className="text-slate-300 hidden sm:inline">|</span>
                    <span className="text-[11px] font-mono text-slate-600 font-semibold">
                      AWB: <strong className="text-slate-900">{ordAwb}</strong>
                    </span>
                    <span className="text-slate-300 hidden sm:inline">•</span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {ord.freightMode === "Air Freight" ? "Express Air" : "Surface Cargo"} ({ord.weightGm || "750"}g)
                    </span>
                  </div>

                  {/* Generate & Print Shipping Label Action Button */}
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedOrderForLabel(ord)}
                      className="bg-slate-900 hover:bg-black text-white px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs hover:shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
                      title="Generate and print thermal shipping label (4x6)"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#00AEEF]" />
                      <span>Generate &amp; Print Label</span>
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </button>
                  </div>
                </div>

                {/* 4 Connected Segments inside the Single Div */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                  {/* Segment 1: Customer */}
                  <div className="p-3.5 sm:p-4 flex items-start gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold block uppercase tracking-wider">
                        Customer
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate mt-0.5">
                        {customerName}
                      </h4>
                      {customerPhone && (
                        <div className="text-[10.5px] sm:text-[11px] text-slate-600 flex items-center gap-1.5 mt-1 font-mono">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{customerPhone}</span>
                        </div>
                      )}
                      {customerEmail && (
                        <div className="text-[10.5px] sm:text-[11px] text-slate-600 flex items-center gap-1.5 mt-0.5 truncate">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{customerEmail}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Segment 2: Shipping Address */}
                  <div className="p-3.5 sm:p-4 flex items-start gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold block uppercase tracking-wider">
                        Shipping Address
                      </span>
                      <div className="text-[11px] text-slate-600 font-medium mt-1 line-clamp-2 leading-relaxed flex items-start gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          {cleanDisplayAddress ||
                            "In-Store Counter Collection / Store Pickup"}
                        </span>
                      </div>
                      {cleanDisplayAddress && (
                        <a
                          href={`https://maps.google.com/?q=${encodeURIComponent(
                            cleanDisplayAddress
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-full mt-1.5 transition-colors cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>View Map</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Segment 3: Payment Method */}
                  <div className="p-3.5 sm:p-4 flex items-start gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold block uppercase tracking-wider">
                        Payment Method
                      </span>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate mt-0.5">
                        {isUpi
                          ? "UPI (PREPAID)"
                          : isCod
                          ? "CASH ON DELIVERY"
                          : isBankTransfer
                          ? "BANK TRANSFER"
                          : isPayU
                          ? "PAYU (PREPAID)"
                          : paymentMethodLabel}
                      </h4>
                      <div className="mt-1.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            isPaid
                              ? "bg-emerald-100 text-emerald-800"
                              : isCancelled
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>
                            {isPaid ? "Paid" : isCancelled ? "Cancelled" : "Pending"}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Segment 4: Total Amount */}
                  <div className="p-3.5 sm:p-4 flex items-start gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 text-base sm:text-lg font-bold font-mono">
                      ₹
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold block uppercase tracking-wider">
                        Total Amount
                      </span>
                      <h4 className="text-base sm:text-xl font-black text-slate-900 font-mono mt-0.5">
                        ₹{totalAmount.toLocaleString("en-IN")}
                      </h4>
                      <div className="mt-1.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            isPaid
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                              : isCancelled
                              ? "bg-rose-50 text-rose-700 border border-rose-200/60"
                              : "bg-amber-50 text-amber-700 border border-amber-200/60"
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            {isPaid
                              ? "Payment Confirmed"
                              : isCancelled
                              ? "Order Cancelled"
                              : "Order Placed"}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Middle Section: Items in Order & Payment Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-5">
                {/* Left (Span 2): Items in Order */}
                <div className="lg:col-span-2 overflow-hidden rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  {/* Dark Navy Header */}
                  <div className="bg-[#0F1D38] px-3.5 sm:px-5 py-2.5 sm:py-3.5 flex items-center justify-between text-white">
                    <div className="flex items-center gap-2 sm:gap-2.5">
                      <Package className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" />
                      <span className="text-xs sm:text-sm font-bold text-white tracking-wide">
                        Items in Order ({items.length}{" "}
                        {items.length === 1 ? "Item" : "Items"})
                      </span>
                    </div>
                    <div className="text-[10.5px] sm:text-xs text-slate-300 font-medium">
                      <span>{ord.weightGm || "250"}g</span>
                      <span> • </span>
                      <span>{ord.courierProvider || "Delhivery Surface"}</span>
                    </div>
                  </div>

                  {/* Body with Items */}
                  <div className="bg-white p-2.5 sm:p-5 space-y-2.5 sm:space-y-3.5 flex-1">
                    {items.length === 0 ? (
                      <div className="text-center py-10 text-slate-400 text-xs">
                        No packaged items registered for this order.
                      </div>
                    ) : (
                      items.map((item: any, idx: number) => {
                        const itemTitle =
                          item.name || item.productName || "Product Item";
                        const itemQty = item.qty || item.quantity || 1;
                        const itemPrice = item.price || item.unitPrice || 0;
                        const lineTotal = itemQty * itemPrice;

                        const matchedProduct = PRODUCTS.find((p) => {
                          if (item.productId && p.id === item.productId)
                            return true;
                          if (item.slug && p.slug === item.slug) return true;
                          const pName = (p.name || "").toLowerCase().trim();
                          const iName = itemTitle.toLowerCase().trim();
                          if (
                            pName &&
                            iName &&
                            (pName === iName ||
                              pName.includes(iName) ||
                              iName.includes(pName))
                          )
                            return true;
                          if (
                            iName.includes("arduino") &&
                            pName.includes("arduino")
                          )
                            return true;
                          return false;
                        });

                        const itemImage =
                          item.image ||
                          matchedProduct?.image ||
                          "/images/products/arduino-uno-r3.png";

                        const itemSku =
                          item.sku && item.sku !== "N/A"
                            ? item.sku
                            : matchedProduct?.sku || "PRG-ARD-001";

                        const itemVariant =
                          item.variant ||
                          (matchedProduct?.brand
                            ? `${matchedProduct.brand} Official Edition`
                            : "Arduino Official Edition");

                        const itemSlug =
                          item.slug ||
                          matchedProduct?.slug ||
                          "arduino-uno-r3-official-rev3-board";

                        const itemWeight = item.weightGrams
                          ? `${item.weightGrams}g`
                          : ord.weightGm
                          ? `${ord.weightGm}g`
                          : "250g";

                        const openSpecsModal = () => {
                          setSelectedProductForSpecs({
                            ...item,
                            matchedProduct,
                            itemImage,
                            itemSku,
                            itemVariant,
                            itemSlug,
                            itemWeight,
                            itemTitle,
                            itemQty,
                            itemPrice,
                          });
                          setActiveGalleryImageIndex(0);
                        };

                        return (
                          <div
                            key={idx}
                            className="border border-slate-200/90 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 bg-white shadow-2xs hover:border-slate-300 transition-colors"
                          >
                            {/* Top Row: Thumbnail + Title & Price */}
                            <div className="flex items-start gap-2.5 sm:gap-3.5">
                              {/* Thumbnail Box */}
                              <div
                                onClick={openSpecsModal}
                                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-slate-200 bg-slate-50 relative overflow-hidden flex items-center justify-center shrink-0 p-1.5 shadow-2xs cursor-pointer hover:border-slate-400 transition-colors"
                                title="Click to view photos & specs"
                              >
                                <span className="absolute top-0 left-0 bg-slate-900 text-white text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-br-md z-10">
                                  #{idx + 1}
                                </span>
                                <img
                                  src={itemImage}
                                  alt={itemTitle}
                                  className="w-full h-full object-contain"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display =
                                      "none";
                                  }}
                                />
                              </div>

                              {/* Title & Price Column */}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h4
                                    onClick={openSpecsModal}
                                    className="text-xs sm:text-base font-bold text-slate-900 leading-snug line-clamp-2 cursor-pointer hover:text-blue-600 transition-colors"
                                    title="Click to view photos & specs"
                                  >
                                    {itemTitle}
                                  </h4>
                                  <div className="text-right shrink-0">
                                    <div className="font-bold text-slate-900 text-sm sm:text-lg font-mono">
                                      ₹{lineTotal.toLocaleString("en-IN")}
                                    </div>
                                    {itemQty > 1 && (
                                      <div className="text-[10px] sm:text-xs text-slate-400 font-mono">
                                        {itemQty} × ₹{itemPrice.toLocaleString("en-IN")}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="text-[10.5px] sm:text-xs text-slate-500 font-mono mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span>SKU: {itemSku}</span>
                                  <span className="text-slate-300">•</span>
                                  <span className="truncate max-w-[140px] sm:max-w-none">
                                    Variant: {itemVariant}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Bottom Row: Actions & Weight */}
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={openSpecsModal}
                                  className="bg-blue-50 hover:bg-blue-100 text-blue-600 font-medium text-[10.5px] sm:text-xs px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <ImageIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                  <span>View Photos &amp; Specs</span>
                                  <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                </button>
                                {item.isRestricted && (
                                  <span className="text-[9.5px] sm:text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-lg font-bold uppercase shrink-0">
                                    Battery Regulated
                                  </span>
                                )}
                              </div>

                              <span className="bg-blue-50/80 text-slate-600 font-mono text-[10px] sm:text-xs font-semibold px-2 py-0.5 rounded-lg inline-flex items-center gap-1 shrink-0">
                                <ShoppingBag className="w-3 h-3 text-slate-400" />
                                <span>{itemWeight}</span>
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right (Span 1): Payment Summary */}
                <div className="overflow-hidden rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  {/* Dark Navy Header */}
                  <div className="bg-[#0F1D38] px-3.5 sm:px-5 py-2.5 sm:py-3.5 flex items-center text-white gap-2">
                    <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" />
                    <span className="text-xs sm:text-sm font-bold text-white tracking-wide">
                      Payment Summary
                    </span>
                  </div>

                  {/* Body with Financials */}
                  <div className="bg-white p-3.5 sm:p-5 flex flex-col justify-between flex-1 space-y-3 sm:space-y-4">
                    <div className="space-y-2.5 sm:space-y-3.5 text-xs sm:text-sm text-slate-600 pt-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Subtotal
                        </span>
                        <span className="font-mono font-bold text-slate-900 text-sm sm:text-base">
                          ₹{subtotal.toLocaleString("en-IN")}
                        </span>
                      </div>

                      {/* Coupon Discount Row */}
                      {couponDiscount > 0 && (
                        <div className="flex items-center justify-between text-emerald-600 font-bold">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Tag className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                            <span className="truncate">
                              Coupon {couponCode ? `(${couponCode})` : "Discount"}
                            </span>
                          </span>
                          <span className="font-mono text-xs sm:text-base shrink-0">
                            -₹{couponDiscount.toLocaleString("en-IN")}
                          </span>
                        </div>
                      )}

                      {/* Coins / Reward Points Discount Row */}
                      {(rewardDiscount > 0 || rewardPointsUsed > 0) && (
                        <div className="flex items-center justify-between text-amber-700 font-bold">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Coins className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                            <span className="truncate">
                              Coins Redeemed {rewardPointsUsed > 0 ? `(${rewardPointsUsed} Coins)` : ""}
                            </span>
                          </span>
                          <span className="font-mono text-xs sm:text-base text-emerald-600 shrink-0">
                            -₹{(rewardDiscount || Math.round(rewardPointsUsed * 0.5)).toLocaleString("en-IN")}
                          </span>
                        </div>
                      )}

                      {/* Other / Promotional Discount Row */}
                      {otherDiscount > 0 && (
                        <div className="flex items-center justify-between text-emerald-600 font-bold">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Percent className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Promotional Discount</span>
                          </span>
                          <span className="font-mono text-xs sm:text-base shrink-0">
                            -₹{otherDiscount.toLocaleString("en-IN")}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Shipping
                        </span>
                        <span className="font-mono font-bold text-slate-900 text-xs sm:text-base">
                          {shippingCost > 0 ? (
                            `₹${shippingCost.toLocaleString("en-IN")}`
                          ) : (
                            <span className="text-emerald-600 font-bold">
                              FREE
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Tax (18% GST Incl.)
                        </span>
                        <span className="font-medium text-slate-700 text-xs sm:text-sm">
                          {taxAmount > 0
                            ? `₹${taxAmount.toLocaleString("en-IN")}`
                            : "18% GST Incl."}
                        </span>
                      </div>
                    </div>

                    {/* Total Amount Box with Savings Badge */}
                    <div className="space-y-2 mt-2 sm:mt-4">
                      {totalSavings > 0 && (
                        <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-bold text-emerald-800 flex items-center justify-between">
                          <span>Total Savings Applied</span>
                          <span className="font-mono text-emerald-700">₹{totalSavings.toLocaleString("en-IN")}</span>
                        </div>
                      )}
                      <div className="bg-blue-50/80 rounded-xl p-3 sm:p-4 flex items-center justify-between text-slate-900 border border-blue-100">
                        <span className="text-xs sm:text-sm font-bold text-slate-900">
                          Total Amount
                        </span>
                        <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                          ₹{totalAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Bottom Action Footer */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-4 pt-3 sm:pt-4 border-t border-slate-200/80">
                <div className="flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedOrderForLabel(ord)}
                    className="flex-1 sm:flex-initial bg-slate-900 hover:bg-black text-white font-bold text-xs px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all active:scale-95"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#00AEEF]" />
                    <span>Print Shipping Label</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (ord.id) {
                        window.open(`/api/invoices/${ord.id}`, "_blank");
                      } else {
                        window.print();
                      }
                    }}
                    className="flex-1 sm:flex-initial border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>Download Invoice</span>
                    <ExternalLink className="w-3 h-3 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 sm:flex-initial border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500" />
                    <span>Print Order</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
                  {customerPhoneDigits.length >= 10 && (
                    <a
                      href={`https://wa.me/91${customerPhoneDigits.slice(
                        -10
                      )}?text=${encodeURIComponent(
                        `Hello ${customerName}, regarding your Prayog India Order #${ord.orderNumber}:`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 sm:flex-initial bg-[#10B981] hover:bg-[#059669] text-white font-bold text-xs px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all active:scale-95"
                    >
                      <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      <span>Contact Customer</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedOrderForShipping(null)}
                    className="flex-1 sm:flex-initial bg-[#0F1D38] hover:bg-slate-900 text-white font-bold text-xs px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-xs"
                  >
                    <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 5. In-Place Product Photos & Specifications Modal */}
      {selectedProductForSpecs && (() => {
        const p = selectedProductForSpecs;
        const matched = p.matchedProduct;
        const productName =
          p.itemTitle || p.name || p.productName || "Product Item";
        const sku = p.itemSku || p.sku || "PRG-ARD-001";
        const variant =
          p.itemVariant || p.variant || "Standard Official Edition";
        const price = Number(p.itemPrice || p.price || p.unitPrice || 0);
        const qty = p.itemQty || p.qty || p.quantity || 1;
        const brand = matched?.brand || "Prayog India";
        const stock = matched?.stock ?? 45;
        const inStock = matched?.inStock ?? true;
        const productType =
          matched?.category || "Robotics & Hardware Component";
        const hsnCode = matched?.hsn || p.hsn || "85423100";
        const productSlug =
          p.itemSlug || matched?.slug || "arduino-uno-r3-official-rev3-board";

        // Gallery images array
        const galleryImages: string[] = [];
        if (p.itemImage) galleryImages.push(p.itemImage);
        if (Array.isArray(matched?.images)) {
          matched.images.forEach((img: string) => {
            if (img && !galleryImages.includes(img)) galleryImages.push(img);
          });
        }
        if (galleryImages.length === 0) {
          galleryImages.push("/images/products/arduino-uno-r3.png");
        }

        const currentImage =
          galleryImages[activeGalleryImageIndex] || galleryImages[0];

        return (
          <div className="fixed inset-0 z-60 overflow-hidden flex items-center justify-center p-2.5 sm:p-5">
            <div
              onClick={() => setSelectedProductForSpecs(null)}
              className="fixed inset-0 bg-slate-950/70 animate-in fade-in transition-opacity"
            />
            <div className="relative max-w-4xl w-full bg-white rounded-2xl sm:rounded-[24px] p-3.5 sm:p-7 shadow-2xl border border-slate-200 z-10 space-y-4 sm:space-y-5 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-2xs">
                    <Box className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-lg font-bold text-slate-900 truncate">
                      {productName}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 font-mono mt-0.5 truncate">
                      SKU: {sku} • Variant: {variant}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProductForSpecs(null)}
                  className="p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  title="Close photos & specs"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Content Area: 2 Columns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5">
                {/* Left Column: Image Preview + Gallery Thumbnails */}
                <div className="border border-slate-200/90 rounded-xl sm:rounded-2xl bg-slate-50/50 p-2.5 sm:p-4 flex flex-col justify-between">
                  <div className="min-h-[220px] sm:min-h-[320px] max-h-[280px] sm:max-h-[380px] rounded-xl bg-white p-3 sm:p-4 border border-slate-100 shadow-2xs flex items-center justify-center overflow-hidden">
                    <img
                      src={currentImage}
                      alt={productName}
                      className="max-h-[220px] sm:max-h-[320px] w-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                    />
                  </div>

                  {/* Thumbnails row if multiple images */}
                  {galleryImages.length > 1 && (
                    <div className="flex items-center gap-2.5 mt-3.5 overflow-x-auto pb-1 pt-0.5">
                      {galleryImages.map((img, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setActiveGalleryImageIndex(i)}
                          className={`w-14 h-14 rounded-xl border-2 p-1 bg-white relative overflow-hidden shrink-0 transition-all cursor-pointer ${
                            i === activeGalleryImageIndex
                              ? "border-slate-900 shadow-xs scale-105"
                              : "border-slate-200 hover:border-slate-400 opacity-70 hover:opacity-100"
                          }`}
                        >
                          <img
                            src={img}
                            alt={`Thumbnail ${i + 1}`}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Column: Specifications & Pricing */}
                <div className="space-y-3.5 flex flex-col justify-between">
                  {/* Top Badges Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="bg-slate-100 text-slate-700 text-xs font-semibold px-3 py-1 rounded-full inline-flex items-center gap-1.5">
                      <Tag className="w-3 h-3 text-slate-500" />
                      <span>{brand} Genuine</span>
                    </span>

                    {inStock ? (
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/60 text-xs font-semibold px-3 py-1 rounded-full inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>In Stock ({stock} Units)</span>
                      </span>
                    ) : (
                      <span className="bg-rose-50 text-rose-700 border border-rose-200/60 text-xs font-semibold px-3 py-1 rounded-full inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-rose-600" />
                        <span>Out of Stock</span>
                      </span>
                    )}
                  </div>

                  {/* Card 1: ORDERED PRODUCT */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      ORDERED PRODUCT
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 leading-snug">
                      {productName}
                    </h4>
                    <div className="flex items-center justify-between text-xs text-slate-600 font-mono pt-1">
                      <span>SKU: {sku}</span>
                      <span className="font-bold text-slate-800">
                        Qty: {qty}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      Variant: {variant}
                    </div>
                  </div>

                  {/* Card 2: SPECIFICATIONS & CLASSIFICATION */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      SPECIFICATIONS &amp; CLASSIFICATION
                    </span>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 font-semibold uppercase block">
                          PRODUCT TYPE
                        </span>
                        <span className="font-bold text-slate-900 mt-0.5 block truncate">
                          {productType}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-semibold uppercase block">
                          HSN CODE
                        </span>
                        <span className="font-mono font-bold text-slate-900 mt-0.5 block">
                          {hsnCode}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: PRICING BREAKDOWN */}
                  <div className="bg-emerald-50/50 border border-emerald-200/70 rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                        PRICING BREAKDOWN
                      </span>
                      <span className="text-xs text-emerald-900 font-medium mt-0.5 block">
                        Unit Order Price:
                      </span>
                    </div>
                    <span className="text-2xl font-black text-slate-900 font-mono">
                      ₹{price.toFixed(2)}
                    </span>
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-2 pt-1">
                    <a
                      href={`/products/${productSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all active:scale-95"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>VIEW LIVE ON STOREFRONT</span>
                    </a>
                    <a
                      href={`/admin/products?edit=${encodeURIComponent(
                        matched?.id || sku || productSlug || productName
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-2xs transition-all active:scale-95"
                    >
                      <Edit className="w-3.5 h-3.5 text-slate-500" />
                      <span>EDIT IN ADMIN CATALOG</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <div className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Click any thumbnail to preview photos</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProductForSpecs(null)}
                  className="bg-slate-900 hover:bg-black text-white font-bold text-xs px-6 py-2.5 rounded-xl uppercase tracking-wider cursor-pointer shadow-xs active:scale-95 transition-all"
                >
                  CLOSE GALLERY
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 6. Printable Shipping Label Preview Modal */}
      {selectedOrderForLabel && (() => {
        const ord = selectedOrderForLabel;
        const ordAwb =
          ord.awbNumber ||
          ord.trackingNumber ||
          ord.shipment?.trackingNumber ||
          `DEL-${String(ord.orderNumber || "8585").replace(/\D/g, "").slice(-8) || "88221199"}IN`;
        const customerName = ord.user?.name || ord.customerName || "Customer";
        const rawPhone = String(ord.user?.phone || ord.customerPhone || "");
        const customerPhoneDigits = rawPhone.replace(/\D/g, "");
        const customerPhone =
          customerPhoneDigits.length >= 10
            ? `+91 ${customerPhoneDigits.slice(-10)}`
            : rawPhone || "N/A";
        const cleanAddress =
          formatCustomerAddress(ord.shippingAddress) ||
          ord.shippingAddress ||
          "In-Store Counter Pickup";
        const payMethodLower = (ord.paymentMethod || "").toLowerCase();
        const isCod = payMethodLower.includes("cod");
        const totalAmount = Number(ord.totalAmount || 0);
        const weight = ord.weightGm ? `${ord.weightGm}g` : "750g";
        const courier =
          ord.courierProvider ||
          (ord.freightMode === "Air Freight" ? "Bluedart Air" : "Delhivery Surface");

        return (
          <div className="fixed inset-0 z-70 overflow-hidden flex items-center justify-center p-3 sm:p-5">
            <div
              onClick={() => setSelectedOrderForLabel(null)}
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in transition-opacity"
            />
            <div className="relative max-w-md w-full bg-white rounded-3xl p-5 sm:p-6 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-slate-900 text-white">
                    <Printer className="w-4 h-4 text-[#00AEEF]" />
                  </div>
                  <div>
                    <h3 className="font-mono font-black text-sm text-slate-900">
                      SHIPPING LABEL PREVIEW
                    </h3>
                    <p className="text-[10px] text-slate-500 font-medium">Standard 4x6" Thermal Format</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrderForLabel(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  title="Close Preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 4x6 Thermal Label Container */}
              <div className="border-2 border-dashed border-slate-400 p-4 sm:p-5 rounded-2xl bg-white shadow-inner space-y-3.5 text-slate-900 font-sans">
                {/* Brand & Carrier Strip */}
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
                  <div>
                    <h4 className="font-black text-slate-900 text-sm tracking-wide">
                      PRAYOG INDIA
                    </h4>
                    <span className="text-[9.5px] text-slate-500 font-medium block">
                      Hardware &amp; Robotics Dispatch Hub, Ranchi
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-black text-slate-900 uppercase">
                      {courier}
                    </span>
                    <div className="text-[10px] font-bold text-emerald-700">
                      {ord.freightMode === "Air Freight" ? "AIR CARGO" : "SURFACE"}
                    </div>
                  </div>
                </div>

                {/* Barcode & AWB Strip */}
                <div className="text-center py-2 bg-slate-50 rounded-xl border border-slate-200">
                  <svg className="w-4/5 h-10 mx-auto" viewBox="0 0 200 40">
                    <rect x="5" y="0" width="3" height="40" fill="#000"/>
                    <rect x="11" y="0" width="2" height="40" fill="#000"/>
                    <rect x="16" y="0" width="4" height="40" fill="#000"/>
                    <rect x="23" y="0" width="1" height="40" fill="#000"/>
                    <rect x="27" y="0" width="5" height="40" fill="#000"/>
                    <rect x="35" y="0" width="2" height="40" fill="#000"/>
                    <rect x="40" y="0" width="4" height="40" fill="#000"/>
                    <rect x="47" y="0" width="2" height="40" fill="#000"/>
                    <rect x="52" y="0" width="5" height="40" fill="#000"/>
                    <rect x="60" y="0" width="3" height="40" fill="#000"/>
                    <rect x="66" y="0" width="2" height="40" fill="#000"/>
                    <rect x="71" y="0" width="4" height="40" fill="#000"/>
                    <rect x="78" y="0" width="1" height="40" fill="#000"/>
                    <rect x="82" y="0" width="5" height="40" fill="#000"/>
                    <rect x="90" y="0" width="2" height="40" fill="#000"/>
                    <rect x="95" y="0" width="4" height="40" fill="#000"/>
                    <rect x="102" y="0" width="3" height="40" fill="#000"/>
                    <rect x="108" y="0" width="2" height="40" fill="#000"/>
                    <rect x="113" y="0" width="5" height="40" fill="#000"/>
                    <rect x="121" y="0" width="2" height="40" fill="#000"/>
                    <rect x="126" y="0" width="4" height="40" fill="#000"/>
                    <rect x="133" y="0" width="1" height="40" fill="#000"/>
                    <rect x="137" y="0" width="5" height="40" fill="#000"/>
                    <rect x="145" y="0" width="2" height="40" fill="#000"/>
                    <rect x="150" y="0" width="4" height="40" fill="#000"/>
                    <rect x="157" y="0" width="3" height="40" fill="#000"/>
                    <rect x="163" y="0" width="2" height="40" fill="#000"/>
                    <rect x="168" y="0" width="5" height="40" fill="#000"/>
                    <rect x="176" y="0" width="2" height="40" fill="#000"/>
                    <rect x="181" y="0" width="4" height="40" fill="#000"/>
                    <rect x="188" y="0" width="2" height="40" fill="#000"/>
                    <rect x="193" y="0" width="3" height="40" fill="#000"/>
                  </svg>
                  <span className="font-mono text-xs font-black text-slate-900 tracking-wider block mt-1">
                    AWB: {ordAwb}
                  </span>
                </div>

                {/* Recipient Box */}
                <div className="space-y-1 bg-slate-50/80 p-3 rounded-xl border border-slate-200">
                  <span className="text-[9.5px] font-black uppercase text-slate-400 block tracking-wider">
                    Deliver Consignment To:
                  </span>
                  <div className="font-black text-slate-900 text-sm">
                    {customerName}
                  </div>
                  <div className="text-slate-700 font-medium text-xs leading-relaxed">
                    {cleanAddress}
                  </div>
                  <div className="text-slate-900 font-mono text-[11px] font-bold pt-0.5">
                    TEL: {customerPhone}
                  </div>
                </div>

                {/* Meta Grid */}
                <div className="grid grid-cols-2 gap-2 text-[10.5px] border-t border-b border-slate-200 py-2">
                  <div>
                    <span className="text-slate-400 block">Order Ref:</span>
                    <strong className="text-slate-900 font-mono text-xs">{ord.orderNumber}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block">Weight / Items:</span>
                    <strong className="text-slate-900">{weight} • {Array.isArray(ord.items) ? ord.items.length : 1} Pcs</strong>
                  </div>
                </div>

                {/* Payment Box */}
                <div className={`p-2.5 rounded-xl border-2 text-center ${isCod ? "bg-amber-50 border-amber-300 text-amber-950" : "bg-emerald-50 border-emerald-300 text-emerald-950"}`}>
                  <div className="text-xs font-black uppercase tracking-wide">
                    {isCod ? "CASH ON DELIVERY (COD)" : "PREPAID - DO NOT COLLECT CASH"}
                  </div>
                  <div className="text-base font-black font-mono mt-0.5">
                    {isCod ? `COLLECT: ₹${totalAmount.toLocaleString("en-IN")}` : `VALUE: ₹${totalAmount.toLocaleString("en-IN")}`}
                  </div>
                </div>

                {/* Return Address */}
                <div className="text-[9px] text-slate-500 leading-tight pt-1 border-t border-dashed border-slate-300">
                  <strong>RETURN TO IF UNDELIVERED:</strong><br />
                  Prayog India Logistics Hub, Main Road, Ranchi, Jharkhand - 834001<br />
                  GSTIN: 20AAGCP1234F1Z8 | Contact: +91 87097 89641
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handlePrintShippingLabel(ord)}
                  className="flex-1 bg-slate-900 hover:bg-black text-white py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all active:scale-95"
                >
                  <Printer className="w-4 h-4 text-[#00AEEF]" />
                  <span>Print Thermal Label (4x6")</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrderForLabel(null)}
                  className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
