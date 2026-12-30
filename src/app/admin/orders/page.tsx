"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { getOrderTimestamp } from "@/data/accountData";
import { readLocalStorageArrays } from "@/lib/localOrders";
import { extractOrderStoreCode, formatStoreBranchLabel } from "@/lib/storeOrderUtils";
import { PRODUCTS } from "@/data/mockData";
import {
  ShoppingBag,
  Truck,
  CheckCircle2,
  Filter,
  Search,
  X,
  AlertTriangle,
  Plane,
  Package,
  FileText,
  Printer,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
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
  Store,
} from "lucide-react";

import {
  type AdminOrderItemRecord,
  type AdminOrderRecord,
  type AdminProductSpecsSelection,
  type OrderDateFilterType,
  matchesDateFilter,
  ORDER_STATUSES,
  STORE_PICKUP_STATUS_OPTIONS,
  WALK_IN_STATUS_OPTIONS,
  getStatusPillClasses,
  formatCustomerAddress,
  getOrderChannel,
  isStorePickupOrder,
  matchesOrder,
  getPageNumbers,
} from "@/components/admin/orders/orderHelpers";

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<OrderDateFilterType>("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const activeSearchRef = useRef(searchQuery);
  useEffect(() => {
    activeSearchRef.current = searchQuery;
  }, [searchQuery]);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Section 31 Shipping Info Modal State
  const [selectedOrderForShipping, setSelectedOrderForShipping] = useState<
    AdminOrderRecord | null
  >(null);

  // In-place Product Photos & Specs Inspection Modal
  const [selectedProductForSpecs, setSelectedProductForSpecs] = useState<AdminProductSpecsSelection | null>(null);
  const [activeGalleryImageIndex, setActiveGalleryImageIndex] = useState<number>(0);

  // Copy Order Number Feedback
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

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
  const [selectedOrderForLabel, setSelectedOrderForLabel] = useState<AdminOrderRecord | null>(null);

  // Manual AWB / Courier Editor State (inside Order Detail Modal)
  const [isEditingAwb, setIsEditingAwb] = useState(false);
  const [awbDraft, setAwbDraft] = useState("");
  const [courierDraft, setCourierDraft] = useState("Delhivery Surface");
  const [trackingUrlDraft, setTrackingUrlDraft] = useState("");
  const [savingAwb, setSavingAwb] = useState(false);
  const [awbFeedback, setAwbFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    setIsEditingAwb(false);
    setAwbFeedback(null);
  }, [selectedOrderForShipping?.id]);

  const openAwbEditor = (ord: AdminOrderRecord) => {
    const existingAwb =
      ord.shipment?.trackingNumber ||
      ord.trackingNumber ||
      ord.awbNumber ||
      "";
    const isPlaceholder =
      !existingAwb ||
      existingAwb.toUpperCase() === "PENDING AWB" ||
      existingAwb === "Counter Handover" ||
      existingAwb === "LOCAL-FLEET-RCH";
    setAwbDraft(isPlaceholder ? "" : existingAwb);
    setCourierDraft(
      ord.shipment?.courierName ||
        ord.courierProvider ||
        (ord.freightMode === "Air Freight" ? "Bluedart Air" : "Delhivery Surface"),
    );
    setTrackingUrlDraft(
      ((ord.shipment as { trackingUrl?: string | null } | undefined)?.trackingUrl) || "",
    );
    setAwbFeedback(null);
    setIsEditingAwb(true);
  };

  const handleSaveManualAwb = async (
    ord: AdminOrderRecord,
    openLabelAfterSave = false,
  ) => {
    const cleanAwb = awbDraft.trim();
    const cleanCourier = courierDraft.trim() || "Delhivery Surface";
    const cleanUrl = trackingUrlDraft.trim();

    if (!cleanAwb) {
      setAwbFeedback({
        type: "error",
        message: "Please enter a valid AWB / tracking number.",
      });
      return;
    }

    setSavingAwb(true);
    setAwbFeedback(null);
    try {
      const targetId = ord.id || ord.orderNumber;
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(String(targetId))}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trackingNumber: cleanAwb,
          courierName: cleanCourier,
          trackingUrl: cleanUrl || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setAwbFeedback({
          type: "error",
          message: json?.message || "Failed to save AWB. Please try again.",
        });
        setSavingAwb(false);
        return;
      }

      const nextShipment = json?.data?.shipment || {
        ...(ord.shipment || {}),
        courierName: cleanCourier,
        trackingNumber: cleanAwb,
      };

      const updatedOrder: AdminOrderRecord = {
        ...ord,
        awbNumber: cleanAwb,
        trackingNumber: cleanAwb,
        courierProvider: cleanCourier,
        shipment: nextShipment,
      };

      setOrders((prev) =>
        prev.map((item) => (item.id === ord.id ? updatedOrder : item)),
      );
      setSelectedOrderForShipping(updatedOrder);
      setIsEditingAwb(false);
      setAwbFeedback({
        type: "success",
        message: `AWB saved (${cleanAwb}).`,
      });

      if (openLabelAfterSave) {
        setSelectedOrderForLabel(updatedOrder);
      }
    } catch {
      setAwbFeedback({
        type: "error",
        message: "Network error while saving AWB.",
      });
    } finally {
      setSavingAwb(false);
    }
  };

  const handlePrintShippingLabel = (ord: AdminOrderRecord) => {
    if (!ord) return;
    const ordAwb = String(
      ord.awbNumber ||
        ord.trackingNumber ||
        ord.shipment?.trackingNumber ||
        `DEL-${String(ord.orderNumber || "8585").replace(/\D/g, "").slice(-8) || "88221199"}IN`,
    ).toUpperCase();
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
    const pinMatch = cleanAddress.match(/\b([1-9][0-9]{5})\b/);
    const destinationPin = pinMatch ? pinMatch[1] : "";
    const payMethodLower = (ord.paymentMethod || "").toLowerCase();
    const isCod = payMethodLower.includes("cod");
    const totalAmount = Number(ord.totalAmount || 0);
    const weightGm = Number(ord.weightGm || 500);
    const weightDisplay = weightGm >= 1000 ? `${(weightGm / 1000).toFixed(2)} kg` : `${weightGm} g`;
    const courier =
      ord.courierProvider ||
      (ord.freightMode === "Air Freight" ? "Bluedart Air" : "Delhivery Surface");
    const modeLabel =
      courier.toLowerCase().includes("air") || ord.freightMode === "Air Freight"
        ? "AIR EXPRESS"
        : "SURFACE";
    const orderDate = ord.date || new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    const orderItems = Array.isArray(ord.items) ? ord.items : [];
    const totalQty = orderItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0) || 1;
    const esc = (s: unknown) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    // Generate crisp deterministic vector barcode from AWB string
    let cursorX = 6;
    const barsSvg: string[] = [];
    const barcodeSource = `*${ordAwb}*`;
    for (let i = 0; i < barcodeSource.length * 4 && cursorX < 284; i++) {
      const ch = barcodeSource.charCodeAt(Math.floor(i / 4) % barcodeSource.length) || 65;
      const w = ((ch >> (i % 4)) & 1) === 1 ? 3 : 1.5;
      const gap = ((ch + i * 3) % 3) === 0 ? 2.5 : 1.5;
      barsSvg.push(`<rect x="${cursorX.toFixed(1)}" y="0" width="${w}" height="46" fill="#000"/>`);
      cursorX += w + gap;
    }

    const itemRowsHtml =
      orderItems.length > 0
        ? orderItems
            .slice(0, 6)
            .map((it) => {
              const name = esc(it.productName || it.name || "Item");
              const sku = it.productSku || it.sku ? ` <span class="sku">[${esc(it.productSku || it.sku)}]</span>` : "";
              const qty = Number(it.quantity || 1);
              const price = Number(it.price || 0) * qty;
              return `<tr>
                <td class="item-name">${name}${sku}</td>
                <td class="c">${qty}</td>
                <td class="r">${price > 0 ? `₹${price.toLocaleString("en-IN")}` : "—"}</td>
              </tr>`;
            })
            .join("") +
          (orderItems.length > 6
            ? `<tr><td colspan="3" class="more-items">+ ${orderItems.length - 6} more item(s)</td></tr>`
            : "")
        : `<tr><td class="item-name">Order Items (${totalQty})</td><td class="c">${totalQty}</td><td class="r">₹${totalAmount.toLocaleString("en-IN")}</td></tr>`;

    if (typeof window === "undefined") return;

    const printWindow = window.open("", "_blank", "width=620,height=840");
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Shipping Label - #${esc(ord.orderNumber)}</title>
          <style>
            @page {
              size: 4in 6in;
              margin: 0;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            }
            body {
              width: 4in;
              height: 6in;
              padding: 8px;
              background: #fff;
              color: #000;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .label {
              border: 2px solid #000;
              height: 100%;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
            }
            .row-border { border-bottom: 1.5px solid #000; }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 8px 10px;
              border-bottom: 2px solid #000;
            }
            .brand { font-size: 14px; font-weight: 900; letter-spacing: 0.4px; line-height: 1.1; }
            .brand-sub { font-size: 7.5px; font-weight: 700; letter-spacing: 0.6px; color: #333; margin-top: 1px; }
            .carrier-box { text-align: right; }
            .carrier-name { font-size: 11px; font-weight: 900; text-transform: uppercase; line-height: 1.1; }
            .carrier-mode { display: inline-block; margin-top: 2px; font-size: 7.5px; font-weight: 800; letter-spacing: 0.8px; border: 1px solid #000; padding: 1px 4px; }
            .routing-strip {
              display: grid;
              grid-template-columns: 1.25fr 1fr;
              border-bottom: 2px solid #000;
            }
            .pay-cell {
              padding: 6px 10px;
              border-right: 1.5px solid #000;
              display: flex;
              flex-direction: column;
              justify-content: center;
              background: ${isCod ? "#fff" : "#000"};
              color: ${isCod ? "#000" : "#fff"};
            }
            .pay-label { font-size: 12px; font-weight: 900; letter-spacing: 0.6px; line-height: 1.1; }
            .pay-sub { font-size: 9px; font-weight: 700; margin-top: 1px; opacity: 0.95; }
            .meta-cell {
              padding: 5px 10px;
              display: flex;
              flex-direction: column;
              justify-content: center;
              text-align: right;
              font-size: 9px;
              line-height: 1.3;
            }
            .pin-code { font-size: 15px; font-weight: 900; font-family: monospace; letter-spacing: 1px; line-height: 1.05; }
            .barcode-block {
              padding: 8px 10px 7px;
              text-align: center;
              border-bottom: 2px solid #000;
            }
            .barcode-block svg { width: 92%; height: 46px; display: block; margin: 0 auto; }
            .awb-text { font-family: monospace; font-size: 12px; font-weight: 900; letter-spacing: 1.6px; margin-top: 4px; }
            .address-block {
              padding: 8px 10px;
              border-bottom: 1.5px solid #000;
              font-size: 10.5px;
              line-height: 1.35;
            }
            .sec-label { font-size: 7.5px; font-weight: 900; letter-spacing: 0.8px; text-transform: uppercase; color: #333; margin-bottom: 2px; }
            .cust-name { font-size: 13px; font-weight: 900; text-transform: uppercase; line-height: 1.15; margin-bottom: 2px; }
            .cust-phone { font-family: monospace; font-size: 10.5px; font-weight: 800; margin-top: 3px; }
            .info-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              border-bottom: 1.5px solid #000;
              font-size: 9px;
            }
            .info-cell { padding: 5px 8px; border-right: 1px solid #000; }
            .info-cell:last-child { border-right: none; }
            .info-k { font-size: 7px; font-weight: 800; text-transform: uppercase; color: #444; letter-spacing: 0.4px; }
            .info-v { font-size: 9.5px; font-weight: 800; font-family: monospace; margin-top: 1px; }
            .items-block { padding: 6px 10px; flex: 1; }
            table { width: 100%; border-collapse: collapse; font-size: 8.5px; }
            th { text-align: left; font-size: 7.5px; font-weight: 900; text-transform: uppercase; border-bottom: 1.5px solid #000; padding: 2px 0 3px; letter-spacing: 0.4px; }
            td { padding: 3px 0; border-bottom: 1px dashed #bbb; vertical-align: top; }
            td.c, th.c { text-align: center; width: 32px; }
            td.r, th.r { text-align: right; width: 58px; font-family: monospace; font-weight: 700; }
            .item-name { font-weight: 700; padding-right: 6px; line-height: 1.25; }
            .sku { font-family: monospace; font-weight: 600; color: #444; font-size: 7.5px; }
            .more-items { font-style: italic; color: #555; border-bottom: none; padding-top: 3px; }
            .seller-block {
              border-top: 2px solid #000;
              padding: 6px 10px;
              font-size: 8px;
              line-height: 1.3;
              background: #fafafa;
            }
            .footer-bar {
              border-top: 1.5px solid #000;
              padding: 4px 10px;
              display: flex;
              justify-content: space-between;
              font-size: 7.5px;
              font-weight: 800;
              letter-spacing: 0.5px;
              text-transform: uppercase;
            }
          </style>
        </head>
        <body>
          <div class="label">
            <div>
              <div class="header">
                <div>
                  <div class="brand">PRAYOG INDIA</div>
                  <div class="brand-sub">MECHATRONICS PVT. LTD.</div>
                </div>
                <div class="carrier-box">
                  <div class="carrier-name">${esc(courier)}</div>
                  <span class="carrier-mode">${esc(modeLabel)}</span>
                </div>
              </div>

              <div class="routing-strip">
                <div class="pay-cell">
                  <div class="pay-label">${isCod ? "COD" : "PREPAID"}</div>
                  <div class="pay-sub">${isCod ? `COLLECT ₹${totalAmount.toLocaleString("en-IN")}` : "DO NOT COLLECT CASH"}</div>
                </div>
                <div class="meta-cell">
                  ${destinationPin ? `<div class="pin-code">${esc(destinationPin)}</div>` : ""}
                  <div><strong>WT:</strong> ${esc(weightDisplay)} &nbsp;|&nbsp; <strong>QTY:</strong> ${totalQty}</div>
                </div>
              </div>

              <div class="barcode-block">
                <svg viewBox="0 0 290 46" preserveAspectRatio="none">${barsSvg.join("")}</svg>
                <div class="awb-text">${esc(ordAwb)}</div>
              </div>

              <div class="address-block">
                <div class="sec-label">Deliver To</div>
                <div class="cust-name">${esc(customerName)}</div>
                <div>${esc(cleanAddress)}</div>
                <div class="cust-phone">PH: ${esc(customerPhone)}</div>
              </div>

              <div class="info-grid">
                <div class="info-cell">
                  <div class="info-k">Order ID</div>
                  <div class="info-v">#${esc(ord.orderNumber)}</div>
                </div>
                <div class="info-cell">
                  <div class="info-k">Order Date</div>
                  <div class="info-v">${esc(orderDate)}</div>
                </div>
                <div class="info-cell">
                  <div class="info-k">Declared Value</div>
                  <div class="info-v">₹${totalAmount.toLocaleString("en-IN")}</div>
                </div>
              </div>
            </div>

            <div class="items-block">
              <table>
                <thead>
                  <tr>
                    <th>Item / SKU</th>
                    <th class="c">Qty</th>
                    <th class="r">Amt</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemRowsHtml}
                </tbody>
              </table>
            </div>

            <div>
              <div class="seller-block">
                <div class="sec-label" style="margin-bottom:1px;">Ship From / Return If Undelivered</div>
                <strong>Prayog India Mechatronics Pvt. Ltd.</strong><br/>
                Plot 42, Tech Innovation Corridor, Main Road, Ranchi, JH - 834001<br/>
                Ph: +91 98765 43210 &nbsp;|&nbsp; GSTIN: 20ALEPH2363L1ZE
              </div>
              <div class="footer-bar">
                <span>Handle With Care • Electronics</span>
                <span>4×6 Thermal Label</span>
              </div>
            </div>
          </div>
          <script>
            window.onload = function() {
              setTimeout(function() { window.print(); }, 150);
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
   * In-memory filtering renders instantly with zero screen shake; background fetch smoothly synchronizes.
   */
  const fetchOrders = (searchVal: string, currentStatusFilter: string) => {
    // Hydrate from sessionStorage on initial "all" load so tab switches render instantly
    if (!searchVal.trim() && currentStatusFilter === "all" && typeof window !== "undefined") {
      try {
        const cached = sessionStorage.getItem("prayog_admin_orders_cache");
        if (cached) {
          const parsed = JSON.parse(cached) as AdminOrderRecord[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setOrders((prev) => (prev.length === 0 ? parsed : prev));
            setLoading(false);
            setIsSyncing(true);
          }
        }
      } catch {}
    }

    // Only show full loading screen on initial load when no orders are present in memory yet
    setOrders((prev) => {
      if (prev.length === 0) {
        setLoading(true);
      } else {
        setIsSyncing(true);
      }
      return prev;
    });

    const cleanSearch = searchVal.trim();
    const queryParams = new URLSearchParams({
      status: currentStatusFilter,
      limit: "50",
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

        let items: AdminOrderRecord[] = data.success && data.data?.items ? data.data.items : [];

        // If searching, ensure API items strictly match search query
        if (cleanSearch) {
          items = items.filter((o: AdminOrderRecord) => matchesOrder(o, cleanSearch));
        }

        // Merge locally stored orders (website + walk-in) for demo/offline fallback.
        const rawLocals = readLocalStorageArrays<AdminOrderRecord>();

        // If searching, ONLY include local orders that strictly match the search query!
        const matchingLocals = cleanSearch
          ? rawLocals.filter((o: AdminOrderRecord) => matchesOrder(o, cleanSearch))
          : rawLocals;

        if (matchingLocals.length > 0) {
          const existingOrderNums = new Set(items.map((o: AdminOrderRecord) => o.orderNumber));
          const missingLocals = matchingLocals.filter((o: AdminOrderRecord) => !existingOrderNums.has(o.orderNumber));
          items = [...items, ...missingLocals];
        }

        // Sort: newest first
        items.sort(
          (a: AdminOrderRecord, b: AdminOrderRecord) =>
            getOrderTimestamp(b) - getOrderTimestamp(a),
        );

        // Final strict verification before updating state
        const strictlyFiltered = cleanSearch
          ? items.filter((o: AdminOrderRecord) => matchesOrder(o, cleanSearch))
          : items;

        setOrders(strictlyFiltered);
        if (typeof window !== "undefined") {
          try {
            const mapRaw = localStorage.getItem("prayog_order_status_map");
            const statusMap: Record<string, string> = mapRaw ? JSON.parse(mapRaw) : {};
            let mapChanged = false;
            for (const o of items) {
              if (o.orderNumber && o.status) {
                const cleanNum = o.orderNumber.replace(/^ord-/, "").trim();
                if (statusMap[cleanNum] !== o.status) {
                  statusMap[cleanNum] = o.status;
                  statusMap[`ord-${cleanNum}`] = o.status;
                  mapChanged = true;
                }
              }
            }
            if (mapChanged) {
              localStorage.setItem("prayog_order_status_map", JSON.stringify(statusMap));
              window.dispatchEvent(new Event("prayog_orders_updated"));
            }
          } catch {}
        }
        if (!cleanSearch && currentStatusFilter === "all" && typeof window !== "undefined") {
          try {
            sessionStorage.setItem(
              "prayog_admin_orders_cache",
              JSON.stringify(strictlyFiltered.slice(0, 50)),
            );
          } catch {}
        }
      })
      .catch(() => {
        // Discard errors from older in-flight requests
        if (activeSearchRef.current.trim() !== cleanSearch) {
          return;
        }

        // Offline fallback: load from localStorage only
        const rawLocals = readLocalStorageArrays<AdminOrderRecord>();
        const matchingLocals = cleanSearch
          ? rawLocals.filter((o: AdminOrderRecord) => matchesOrder(o, cleanSearch))
          : rawLocals;

        matchingLocals.sort(
          (a: AdminOrderRecord, b: AdminOrderRecord) =>
            getOrderTimestamp(b) - getOrderTimestamp(a),
        );
        setOrders(matchingLocals);
      })
      .finally(() => {
        if (activeSearchRef.current.trim() === cleanSearch) {
          setLoading(false);
          setIsSyncing(false);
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
  }, [searchQuery, statusFilter]);

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    const cleanId = orderId.replace(/^ord-/, "").trim();
    const matchedOrder = orders.find(
      (o) =>
        o.id === orderId ||
        o.id === cleanId ||
        o.orderNumber === orderId ||
        o.orderNumber === cleanId,
    );
    const targetOrderNumber = matchedOrder?.orderNumber || "";
    const cleanOrderNumber = targetOrderNumber.replace(/^ord-/, "").trim();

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
                const updatedList = list.map((item: AdminOrderRecord) => {
                  const itemNum = (item.orderNumber || "").replace(/^ord-/, "").trim();
                  const match =
                    item.id === orderId ||
                    item.id === cleanId ||
                    item.orderNumber === orderId ||
                    item.orderNumber === cleanId ||
                    itemNum === cleanId ||
                    (cleanOrderNumber && (itemNum === cleanOrderNumber || item.id === `ord-${cleanOrderNumber}`));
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

        // Also record in prayog_order_status_map for instant cross-view sync
        try {
          const mapRaw = localStorage.getItem("prayog_order_status_map");
          const statusMap: Record<string, string> = mapRaw ? JSON.parse(mapRaw) : {};
          statusMap[orderId] = newStatus;
          statusMap[cleanId] = newStatus;
          statusMap[`ord-${cleanId}`] = newStatus;
          if (cleanOrderNumber) {
            statusMap[cleanOrderNumber] = newStatus;
            statusMap[`ord-${cleanOrderNumber}`] = newStatus;
          }
          localStorage.setItem("prayog_order_status_map", JSON.stringify(statusMap));
        } catch {}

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

  // Channel selector counts reflect active search query, status filter, and date filter so counts match current results
  const searchFilteredOrders = useMemo(() => {
    let result = orders;
    if (statusFilter !== "all") {
      result = result.filter((o) => (o.status || "").toUpperCase() === statusFilter.toUpperCase());
    }
    if (searchQuery.trim()) {
      result = result.filter((o) => matchesOrder(o, searchQuery));
    }
    if (dateFilter !== "all") {
      result = result.filter((o) =>
        matchesDateFilter(o, dateFilter, customStartDate, customEndDate)
      );
    }
    return result;
  }, [orders, statusFilter, searchQuery, dateFilter, customStartDate, customEndDate]);

  // Safe, instant, client-side order filtering:
  // Strictly renders ONLY orders matching active channel, status filter, date filter, and search query.
  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim();
    return orders.filter((ord) => {
      const ordChannel = getOrderChannel(ord);
      const matchesChannel =
        channelFilter === "all"
          ? true
          : channelFilter === "STORE_PICKUP"
            ? isStorePickupOrder(ord)
            : ordChannel === channelFilter;
      if (!matchesChannel) return false;

      // Status filter: instantly filter without screen jitter or full layout unmount
      if (statusFilter !== "all") {
        const currentStatus = (ord.status || "").toUpperCase();
        if (currentStatus !== statusFilter.toUpperCase()) {
          return false;
        }
      }

      if (dateFilter !== "all") {
        if (!matchesDateFilter(ord, dateFilter, customStartDate, customEndDate)) {
          return false;
        }
      }

      if (!q) return true;

      return matchesOrder(ord, q);
    });
  }, [orders, searchQuery, channelFilter, dateFilter, customStartDate, customEndDate, statusFilter]);

  // Automatically reset to page 1 whenever any filter or search changes
  const filterResetKey = `${searchQuery}|${channelFilter}|${dateFilter}|${customStartDate}|${customEndDate}|${statusFilter}`;
  const [prevFilterResetKey, setPrevFilterResetKey] = useState(filterResetKey);
  if (filterResetKey !== prevFilterResetKey) {
    setPrevFilterResetKey(filterResetKey);
    setCurrentPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredOrders.length);

  const paginatedOrders = useMemo(() => {
    return filteredOrders.slice(startIndex, startIndex + pageSize);
  }, [filteredOrders, startIndex, pageSize]);

  return (
    <div className="w-full space-y-4 sm:space-y-6 animate-in fade-in duration-300">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-slate-200/80 pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Order Fulfillment &amp; Channel Dispatch
          </h1>
          <p className="text-xs sm:text-[13px] text-slate-500 font-normal mt-1">
            Real-time fulfillment desk for all orders originating from the website store, mobile app, and physical store branches.
          </p>
        </div>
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
          {
            id: "STORE_PICKUP",
            label: "Store Pickup",
            icon: Store,
            count: searchFilteredOrders.filter((o) => isStorePickupOrder(o)).length,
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

      {/* Dedicated Store Pickup Summary Banner when filtering by Store Pickup */}
      {channelFilter === "STORE_PICKUP" && (
        <div className="bg-gradient-to-r from-purple-50 via-white to-blue-50 border border-purple-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 border border-purple-200 flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Store Pickup Counter Queue
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Orders marked for in-store counter handover at Prayog India Experience Center, Ranchi.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold px-3 py-1 rounded-lg bg-white border border-purple-200 text-purple-800">
              {filteredOrders.length} Total Pickup
            </span>
            <span className="text-xs font-bold px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
              {
                filteredOrders.filter(
                  (o) =>
                    !["DELIVERED", "CANCELLED"].includes(
                      (o.status || "").toUpperCase()
                    )
                ).length
              }{" "}
              Pending Handover
            </span>
            <span className="text-xs font-bold px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
              {
                filteredOrders.filter(
                  (o) => (o.status || "").toUpperCase() === "DELIVERED"
                ).length
              }{" "}
              Picked Up
            </span>
          </div>
        </div>
      )}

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
            <div className="flex-1 sm:w-44 min-w-0 flex items-center gap-1.5 sm:gap-2 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 focus-within:border-[#00AEEF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#00AEEF]/10 transition-all shadow-2xs shrink-0">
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
            <div className="flex-1 sm:w-44 min-w-0 flex items-center gap-1.5 sm:gap-2 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 focus-within:border-[#00AEEF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#00AEEF]/10 transition-all shadow-2xs shrink-0">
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
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 overflow-hidden shadow-2xs min-h-[460px] transition-all duration-200">
        {loading && orders.length === 0 ? (
          <div className="py-20 text-center text-slate-400 text-xs font-medium flex flex-col items-center justify-center gap-2.5">
            <div className="w-6 h-6 border-2 border-[#00AEEF] border-t-transparent rounded-full animate-spin" />
            <span>Loading customer orders...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-20 text-center animate-in fade-in duration-150">
            <div className="max-w-sm mx-auto space-y-3 px-4">
              <Search className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="font-extrabold text-slate-800 text-sm">
                {searchQuery
                  ? `No orders matching "${searchQuery}"`
                  : statusFilter !== "all"
                  ? `No orders in "${statusFilter.replace(/_/g, " ")}" status`
                  : isDateActive
                  ? `No orders found for ${dateFilter === "today" ? "today" : dateFilter === "yesterday" ? "yesterday" : dateFilterLabel}`
                  : "No orders found"}
              </div>
              <p className="text-xs text-slate-500">
                {searchQuery
                  ? "We couldn't find any orders matching this order number, customer name, phone, or tracking ID."
                  : statusFilter !== "all"
                  ? `There are no orders matching "${statusFilter.replace(/_/g, " ")}" with current channel and date filters.`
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
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    All Statuses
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
          <div className={`transition-opacity duration-200 ${isSyncing ? "opacity-75" : "opacity-100"}`}>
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
                          onClick={() => handleCopyOrderNumber(ord.orderNumber || "")}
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
                              handleStatusChange(ord.id || ord.orderNumber || "", e.target.value)
                            }
                            className={`appearance-none font-semibold text-[11px] pl-2.5 pr-6 py-1 rounded-md border cursor-pointer focus:outline-none transition-colors tracking-wide uppercase ${getStatusPillClasses(
                              ord.status || ""
                            )}`}
                          >
                            {isStorePickupOrder(ord)
                              ? STORE_PICKUP_STATUS_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))
                              : ordChannel === "WALK_IN"
                                ? WALK_IN_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))
                                : ORDER_STATUSES.map((st) => (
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
                              onClick={() => handleCopyOrderNumber(ord.orderNumber || "")}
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
                              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200/80 px-1.5 py-0.5 rounded-md text-[10px] font-medium">
                                Website Online
                              </span>
                            ) : ordChannel === "WALK_IN" ? (
                              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200/80 px-1.5 py-0.5 rounded-md text-[10px] font-medium">
                                {formatStoreBranchLabel(
                                  ord.storeCode || extractOrderStoreCode(ord),
                                  ord.storeName,
                                )}{" "}
                                Walk-in
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200/80 px-1.5 py-0.5 rounded-md text-[10px] font-medium">
                                Mobile App
                              </span>
                            )}
                            {isStorePickupOrder(ord) && (
                              <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded-md text-[10px] font-bold">
                                <Store className="w-2.5 h-2.5 shrink-0" />
                                <span>Store Pickup</span>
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
                                  ord.orderNumber || ""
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

                          {/* Courier / Pickup Provider */}
                          <div className="text-[10.5px] text-slate-500 flex items-center gap-1 mt-1 font-medium">
                            {isStorePickupOrder(ord) ? (
                              <Store className="w-3 h-3 text-purple-600 shrink-0" />
                            ) : ord.freightMode === "Air Freight" ? (
                              <Plane className="w-3 h-3 text-blue-600 shrink-0" />
                            ) : (
                              <Truck className="w-3 h-3 text-emerald-600 shrink-0" />
                            )}
                            <span>
                              {isStorePickupOrder(ord)
                                ? ord.courierProvider || "In-Store Pickup (Prayog Hub)"
                                : ordChannel === "WALK_IN"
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
                                handleStatusChange(ord.id || ord.orderNumber || "", e.target.value)
                              }
                              className={`appearance-none font-semibold text-[11px] pl-2.5 pr-6 py-1 rounded-md border cursor-pointer focus:outline-none transition-colors tracking-wide uppercase ${getStatusPillClasses(
                                ord.status || ""
                              )}`}
                            >
                              {isStorePickupOrder(ord)
                                ? STORE_PICKUP_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))
                                : ordChannel === "WALK_IN"
                                  ? WALK_IN_STATUS_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))
                                  : ORDER_STATUSES.map((st) => (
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
          </div>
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
        const totalAmount = Number(ord.totalAmount || 0);
        const items = Array.isArray(ord.items) ? ord.items : [];
        const itemsSubtotal = items.reduce(
          (acc: number, item: AdminOrderItemRecord) =>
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
                    <button
                      type="button"
                      onClick={() =>
                        isEditingAwb ? setIsEditingAwb(false) : openAwbEditor(ord)
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold border border-slate-300 bg-white text-slate-700 hover:text-slate-900 hover:border-slate-400 transition-colors cursor-pointer"
                    >
                      <Edit className="w-3 h-3" />
                      <span>
                        {!ordAwb || ordAwb.toUpperCase() === "PENDING AWB"
                          ? "Add AWB"
                          : "Edit AWB"}
                      </span>
                    </button>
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

                {/* Inline Manual AWB Entry Bar */}
                {isEditingAwb && (
                  <div className="bg-slate-50/70 border-b border-slate-200/80 px-3.5 sm:px-5 py-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          AWB / Tracking Number *
                        </label>
                        <input
                          type="text"
                          value={awbDraft}
                          onChange={(e) => {
                            setAwbDraft(e.target.value);
                            if (awbFeedback) setAwbFeedback(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSaveManualAwb(ord, false);
                            } else if (e.key === "Escape") {
                              setIsEditingAwb(false);
                            }
                          }}
                          placeholder="e.g. DEL1234567890"
                          className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                          autoFocus
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Courier Provider
                        </label>
                        <input
                          type="text"
                          list="prayog-courier-options"
                          value={courierDraft}
                          onChange={(e) => setCourierDraft(e.target.value)}
                          placeholder="Delhivery Surface"
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                        />
                        <datalist id="prayog-courier-options">
                          <option value="Delhivery Surface" />
                          <option value="Delhivery Air" />
                          <option value="Bluedart Air" />
                          <option value="DTDC" />
                          <option value="India Post" />
                          <option value="Ecom Express" />
                          <option value="XpressBees" />
                          <option value="Shadowfax" />
                          <option value="Shiprocket" />
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Tracking URL (Optional)
                        </label>
                        <input
                          type="url"
                          value={trackingUrlDraft}
                          onChange={(e) => setTrackingUrlDraft(e.target.value)}
                          placeholder="https://www.delhivery.com/track/..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-medium">
                        {awbFeedback?.type === "error" && (
                          <span className="text-red-600">{awbFeedback.message}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setIsEditingAwb(false)}
                          disabled={savingAwb}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveManualAwb(ord, false)}
                          disabled={savingAwb}
                          className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {savingAwb ? "Saving..." : "Save AWB"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveManualAwb(ord, true)}
                          disabled={savingAwb}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-black text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#00AEEF]" />
                          <span>{savingAwb ? "Saving..." : "Save & Print Label"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!isEditingAwb && awbFeedback?.type === "success" && (
                  <div className="bg-emerald-50 border-b border-emerald-200/80 px-3.5 sm:px-5 py-1.5 flex items-center justify-between text-[11px] font-medium text-emerald-800">
                    <span>{awbFeedback.message}</span>
                    <button
                      type="button"
                      onClick={() => setAwbFeedback(null)}
                      className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                      aria-label="Dismiss AWB confirmation"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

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
                      items.map((item: AdminOrderItemRecord, idx: number) => {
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
                                <Image
                                  src={itemImage}
                                  alt={itemTitle}
                                  width={64}
                                  height={64}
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
                    onClick={() => {
                      if (ord.id) {
                        window.open(
                          `/api/invoices/${ord.id}?format=html&print=true`,
                          "_blank",
                        );
                      } else {
                        window.print();
                      }
                    }}
                    className="flex-1 sm:flex-initial border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500" />
                    <span>Print Invoice</span>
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
                    <Image
                      src={currentImage}
                      alt={productName}
                      width={500}
                      height={360}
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
                          <Image
                            src={img}
                            alt={`Thumbnail ${i + 1}`}
                            width={64}
                            height={64}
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
        const ordAwb = String(
          ord.awbNumber ||
            ord.trackingNumber ||
            ord.shipment?.trackingNumber ||
            `DEL-${String(ord.orderNumber || "8585").replace(/\D/g, "").slice(-8) || "88221199"}IN`,
        ).toUpperCase();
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
        const pinMatch = cleanAddress.match(/\b([1-9][0-9]{5})\b/);
        const destinationPin = pinMatch ? pinMatch[1] : "";
        const payMethodLower = (ord.paymentMethod || "").toLowerCase();
        const isCod = payMethodLower.includes("cod");
        const totalAmount = Number(ord.totalAmount || 0);
        const weightGm = Number(ord.weightGm || 500);
        const weightDisplay =
          weightGm >= 1000 ? `${(weightGm / 1000).toFixed(2)} kg` : `${weightGm} g`;
        const courier =
          ord.courierProvider ||
          (ord.freightMode === "Air Freight" ? "Bluedart Air" : "Delhivery Surface");
        const modeLabel =
          courier.toLowerCase().includes("air") || ord.freightMode === "Air Freight"
            ? "AIR EXPRESS"
            : "SURFACE";
        const orderDate = ord.date || "Today";
        const orderItems = Array.isArray(ord.items) ? ord.items : [];
        const totalQty =
          orderItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0) || 1;

        const shiprocketLabelUrl = (
          ord.shipment as { labelUrl?: string } | undefined
        )?.labelUrl;
        const hasRealLabelUrl =
          typeof shiprocketLabelUrl === "string" &&
          /^https?:\/\//i.test(shiprocketLabelUrl);

        // Build deterministic barcode bars matching the printed label
        let bx = 6;
        const previewBars: { x: number; w: number }[] = [];
        const bSrc = `*${ordAwb}*`;
        for (let i = 0; i < bSrc.length * 4 && bx < 284; i++) {
          const ch = bSrc.charCodeAt(Math.floor(i / 4) % bSrc.length) || 65;
          const w = ((ch >> (i % 4)) & 1) === 1 ? 3 : 1.5;
          const gap = ((ch + i * 3) % 3) === 0 ? 2.5 : 1.5;
          previewBars.push({ x: bx, w });
          bx += w + gap;
        }

        return (
          <div className="fixed inset-0 z-70 overflow-hidden flex items-center justify-center p-4">
            <div
              onClick={() => setSelectedOrderForLabel(null)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            />
            <div className="relative max-w-[440px] w-full bg-white rounded-2xl shadow-2xl z-10 overflow-hidden text-xs max-h-[92vh] flex flex-col">
              {/* Modal Header */}
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Shipping Label Preview
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    4×6 in thermal dispatch label • #{ord.orderNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrderForLabel(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Label Preview Mat */}
              <div className="p-4 sm:p-5 bg-slate-100/90 overflow-y-auto flex-1">
                <div className="bg-white border-2 border-black text-black shadow-md mx-auto">
                  {/* Carrier Header */}
                  <div className="flex items-center justify-between px-3 py-2.5 border-b-2 border-black">
                    <div>
                      <div className="text-[14px] font-black tracking-wide leading-tight">
                        PRAYOG INDIA
                      </div>
                      <div className="text-[8px] font-bold tracking-wider text-neutral-600 uppercase">
                        Mechatronics Pvt. Ltd.
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-black uppercase leading-tight">
                        {courier}
                      </div>
                      <span className="inline-block mt-0.5 px-1.5 py-[1px] border border-black text-[7.5px] font-extrabold tracking-widest">
                        {modeLabel}
                      </span>
                    </div>
                  </div>

                  {/* Payment & Routing Strip */}
                  <div className="grid grid-cols-[1.25fr_1fr] border-b-2 border-black">
                    <div
                      className={`px-3 py-2 border-r border-black ${
                        isCod ? "bg-white text-black" : "bg-black text-white"
                      }`}
                    >
                      <div className="text-[12px] font-black tracking-wider leading-tight">
                        {isCod ? "COD" : "PREPAID"}
                      </div>
                      <div className="text-[9px] font-bold mt-0.5 opacity-95">
                        {isCod
                          ? `COLLECT ₹${totalAmount.toLocaleString("en-IN")}`
                          : "DO NOT COLLECT CASH"}
                      </div>
                    </div>
                    <div className="px-3 py-1.5 text-right flex flex-col justify-center">
                      {destinationPin && (
                        <div className="font-mono text-[15px] font-black tracking-widest leading-none mb-0.5">
                          {destinationPin}
                        </div>
                      )}
                      <div className="text-[9px] font-semibold">
                        <span className="font-extrabold">WT:</span> {weightDisplay}{" "}
                        <span className="text-neutral-400">|</span>{" "}
                        <span className="font-extrabold">QTY:</span> {totalQty}
                      </div>
                    </div>
                  </div>

                  {/* Barcode & AWB */}
                  <div className="px-3 py-2.5 text-center border-b-2 border-black">
                    <svg
                      viewBox="0 0 290 46"
                      className="w-[92%] h-11 mx-auto block"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {previewBars.map((bar, idx) => (
                        <rect
                          key={idx}
                          x={bar.x}
                          y={0}
                          width={bar.w}
                          height={46}
                          fill="#000"
                        />
                      ))}
                    </svg>
                    <div className="font-mono text-[12px] font-black tracking-[0.16em] mt-1">
                      {ordAwb}
                    </div>
                  </div>

                  {/* Deliver To */}
                  <div className="px-3 py-2.5 border-b border-black space-y-0.5 text-[10.5px] leading-snug">
                    <div className="text-[7.5px] font-black uppercase tracking-widest text-neutral-600">
                      Deliver To
                    </div>
                    <div className="text-[13px] font-black uppercase leading-tight">
                      {customerName}
                    </div>
                    <div className="text-neutral-800">{cleanAddress}</div>
                    <div className="font-mono font-extrabold pt-0.5">
                      PH: {customerPhone}
                    </div>
                  </div>

                  {/* 3-Column Order Metadata */}
                  <div className="grid grid-cols-3 border-b border-black text-[9px]">
                    <div className="px-2.5 py-1.5 border-r border-black">
                      <div className="text-[7px] font-extrabold uppercase text-neutral-500">
                        Order ID
                      </div>
                      <div className="font-mono font-extrabold truncate">
                        #{ord.orderNumber}
                      </div>
                    </div>
                    <div className="px-2.5 py-1.5 border-r border-black">
                      <div className="text-[7px] font-extrabold uppercase text-neutral-500">
                        Date
                      </div>
                      <div className="font-mono font-extrabold truncate">
                        {orderDate}
                      </div>
                    </div>
                    <div className="px-2.5 py-1.5">
                      <div className="text-[7px] font-extrabold uppercase text-neutral-500">
                        Value
                      </div>
                      <div className="font-mono font-extrabold">
                        ₹{totalAmount.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>

                  {/* Itemized Contents */}
                  <div className="px-3 py-2">
                    <table className="w-full text-[8.5px] border-collapse">
                      <thead>
                        <tr className="border-b border-black text-[7.5px] font-black uppercase tracking-wider">
                          <th className="text-left pb-1">Item / SKU</th>
                          <th className="text-center pb-1 w-8">Qty</th>
                          <th className="text-right pb-1 w-14">Amt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-dashed divide-neutral-300">
                        {orderItems.length > 0 ? (
                          orderItems.slice(0, 4).map((it, idx) => {
                            const qty = Number(it.quantity || 1);
                            const amt = Number(it.price || 0) * qty;
                            const sku = it.productSku || it.sku;
                            return (
                              <tr key={idx}>
                                <td className="py-1 pr-2 font-bold leading-tight">
                                  {it.productName || it.name || "Item"}
                                  {sku && (
                                    <span className="font-mono font-semibold text-neutral-500 text-[7.5px] ml-1">
                                      [{sku}]
                                    </span>
                                  )}
                                </td>
                                <td className="py-1 text-center font-mono">{qty}</td>
                                <td className="py-1 text-right font-mono font-bold">
                                  {amt > 0 ? `₹${amt.toLocaleString("en-IN")}` : "—"}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td className="py-1 font-bold">Order Items</td>
                            <td className="py-1 text-center font-mono">{totalQty}</td>
                            <td className="py-1 text-right font-mono font-bold">
                              ₹{totalAmount.toLocaleString("en-IN")}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {orderItems.length > 4 && (
                      <div className="text-[8px] italic text-neutral-500 pt-1">
                        + {orderItems.length - 4} more item(s) on printed label
                      </div>
                    )}
                  </div>

                  {/* Seller / Return Address */}
                  <div className="border-t-2 border-black bg-neutral-50 px-3 py-2 text-[8px] leading-snug">
                    <div className="text-[7px] font-black uppercase tracking-widest text-neutral-600 mb-0.5">
                      Ship From / Return If Undelivered
                    </div>
                    <div className="font-bold">Prayog India Mechatronics Pvt. Ltd.</div>
                    <div>Plot 42, Tech Innovation Corridor, Main Road, Ranchi, JH - 834001</div>
                    <div className="font-mono text-[7.5px] text-neutral-700 mt-0.5">
                      Ph: +91 98765 43210 | GSTIN: 20ALEPH2363L1ZE
                    </div>
                  </div>

                  {/* Footer Strip */}
                  <div className="border-t border-black px-3 py-1 flex items-center justify-between text-[7.5px] font-extrabold uppercase tracking-wider">
                    <span>Handle With Care • Electronics</span>
                    <span>4×6 Thermal</span>
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="px-5 py-3.5 border-t border-slate-200 bg-white space-y-2 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintShippingLabel(ord)}
                    className="flex-1 py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#00AEEF]" />
                    <span>Print 4×6 Shipping Label</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderForLabel(null)}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-xs cursor-pointer transition-colors"
                  >
                    Close
                  </button>
                </div>
                {hasRealLabelUrl && (
                  <a
                    href={shiprocketLabelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Shiprocket Label PDF</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
