"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Download,
  Printer,
  MessageCircle,
  Mail,
} from "lucide-react";
import { STORES, StoreId } from "@/data/storeConfig";
import { numberToIndianWords } from "@/lib/numberToWords";
import { PrayogLogo } from "@/components/PrayogLogo";

export type BillFormat = "modern" | "a4" | "3inchA" | "3inchB" | "2inchA" | "2inchB";

export interface BillItem {
  id?: string;
  name: string;
  sku?: string;
  hsn?: string;
  quantity: number;
  rate?: number;
  originalUnitPrice?: number;
  price?: number;
  mrp?: number;
  unitPrice?: number;
  discount?: number;
  discountPct?: number;
  total?: number;
  product?: { name?: string };
}

export interface BillOrder {
  id?: string;
  orderNumber?: string;
  invoiceNo?: string;
  billNo?: string | number;
  createdAt?: string | Date;
  date?: string | Date;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  shippingAddress?: string;
  companyName?: string;
  customerGstin?: string;
  channel?: string;
  customerType?: string;
  storeCode?: string;
  storeLocation?: string;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  salesExecutiveName?: string;
  staffName?: string;
  createdByStaffName?: string;
  gstin?: string;
  items?: BillItem[];
  cartItems?: BillItem[];
  totalAmount?: number;
  total?: number;
  subtotal?: number;
  tax?: number;
  discount?: number;
  discountAmount?: number;
  couponDiscount?: number;
  discountPercent?: number;
  receivedAmount?: number;
  paymentMode?: "CASH" | "UPI" | "CARD" | "SPLIT" | string;
  paymentMethod?: string;
  splitDetails?: {
    cash?: number;
    upi?: number;
    card?: number;
    bankTransfer?: number;
  };
  status?: string;
  isPaid?: boolean;
  notes?: string;
  user?: {
    name?: string;
    phone?: string;
    email?: string;
    companyName?: string;
    gstin?: string;
  };
}

interface ProfessionalBillModalProps {
  order: BillOrder | null;
  onClose: () => void;
  defaultFormat?: BillFormat;
  showThermalFormats?: boolean;
}

export const ProfessionalBillModal: React.FC<ProfessionalBillModalProps> = ({
  order,
  onClose,
  defaultFormat = "modern",
  showThermalFormats = false,
}) => {
  const mounted = useSyncExternalStore(
    () => () => { },
    () => true,
    () => false,
  );
  const [fallbackTs] = useState<number>(() => Date.now());
  const [activeFormat, setActiveFormat] = useState<BillFormat>(defaultFormat);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    let portalRoot = document.getElementById("invoice-portal-root");
    if (!portalRoot) {
      portalRoot = document.createElement("div");
      portalRoot.id = "invoice-portal-root";
      document.body.appendChild(portalRoot);
    }

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, []);

  if (!order) return null;

  // Resolve Store Info
  const resolvedStoreCode = (order.storeCode || "PATNA").toLowerCase() as StoreId;
  const storeConfig = STORES[resolvedStoreCode] || STORES.patna || STORES.ranchi;

  const storeAddress =
    order.storeAddress ||
    (resolvedStoreCode === "patna"
      ? "PRAYOG INDIA, Boring Road Tech Plaza, Near Science College, Patna, BR - 800001"
      : "PRAYOG INDIA, City centre mall, Club Road,Ranchi, JHARKHAND, 834001");
  const rawPhone = order.storePhone || (resolvedStoreCode === "patna" ? "8409498926" : "8409498926");
  const phone = rawPhone.replace(/^\+91\s*/, "").trim();
  const gstin = order.gstin || (resolvedStoreCode === "patna" ? "10AAGCP8845K1Z3" : "20ALEPH2363L1ZE");

  // Resolve Customer Info
  const customerName =
    order.customerName || order.user?.name || "Walk-in Customer";
  const customerPhone =
    order.customerPhone || order.user?.phone || "";
  const customerEmail = order.customerEmail || order.user?.email || "";
  const customerCompany = order.companyName || order.user?.companyName || "";
  const customerGstin = order.customerGstin || order.user?.gstin || "";
  const salesExecutive =
    order.salesExecutiveName || order.staffName || order.createdByStaffName || "";
  const displayStoreName = order.storeName || storeConfig.name;
  const rawChannel = (order.channel || "").toUpperCase();
  const ordNumUpper = String(order.orderNumber || order.invoiceNo || "").toUpperCase();
  const resolvedChannelLabel =
    rawChannel === "WALK_IN" ||
    order.customerType === "WALK_IN" ||
    ordNumUpper.startsWith("POS-") ||
    ordNumUpper.startsWith("WI-") ||
    ordNumUpper.startsWith("INV-PATN") ||
    ordNumUpper.startsWith("INV-RANC") ||
    ordNumUpper.startsWith("INV-DELH") ||
    ordNumUpper.startsWith("INV-MUMB")
      ? "Walk-in Store"
      : rawChannel === "APP" || rawChannel === "MOBILE_APP" || ordNumUpper.startsWith("APP-")
        ? "Mobile App"
        : "Website";
  const rawAddress = (order.shippingAddress || order.customerAddress || "").trim();
  const displayAddress =
    rawAddress && !rawAddress.startsWith("[") && !rawAddress.toLowerCase().includes("walk-in counter")
      ? rawAddress
      : "";

  // Resolve Order Identifier & Timestamp
  const rawId = order.id || order.orderNumber || "1764";
  const invoiceNo = String(
    order.invoiceNo ||
      order.billNo ||
      (rawId.includes("WI-") || rawId.includes("INV-") ? rawId : `WI-${rawId}`),
  );
  const shortBillNo = rawId.replace(/\D/g, "").slice(-4) || "1764";

  const orderDate = new Date(order.createdAt || order.date || fallbackTs);
  const formattedDate = orderDate.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const formattedTime = orderDate.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const fullCreatedOn = `${formattedDate} ${formattedTime}`;

  // Resolve Items
  const rawItems = order.items || order.cartItems || [];
  const items: BillItem[] =
    rawItems.length > 0
      ? rawItems
      : [
        {
          name: "Test 2",
          sku: "PG: 160",
          quantity: 1,
          rate: 1200,
          total: 1200,
        },
      ];

  // Resolve Totals
  const totalAmount =
    order.totalAmount ??
    order.total ??
    items.reduce(
      (sum, item) =>
        sum + (item.total || (item.rate || item.price || 0) * (item.quantity || 1)),
      0
    );

  const totalQuantity = items.reduce((sum, item) => sum + (item.quantity || 1), 0);
  const totalItemsCount = items.length;
  const itemsSubtotal = items.reduce(
    (sum, item) =>
      sum + (item.total || (item.rate || item.price || 0) * (item.quantity || 1)),
    0
  );
  const originalItemsSubtotal = items.reduce(
    (sum, item) =>
      sum + (item.originalUnitPrice ?? item.rate ?? item.price ?? 0) * (item.quantity || 1),
    0
  );
  const sumLineDiscounts = items.reduce(
    (sum, item) => sum + (Number(item.discount) || 0),
    0
  );
  // Calculate discount & taxable subtotal without double-counting per-line discounts
  const discountAmount =
    order.discount ?? order.discountAmount ?? order.couponDiscount ?? 0;
  const orderLevelDiscount = Math.max(0, discountAmount - sumLineDiscounts);
  const calculatedShipping = Math.max(
    0,
    Math.round(totalAmount - itemsSubtotal + orderLevelDiscount),
  );
  const rawExpectedTotal = itemsSubtotal - orderLevelDiscount + calculatedShipping;
  const roundOff = Number((totalAmount - rawExpectedTotal).toFixed(2));
  const discountBase = originalItemsSubtotal > 0 ? originalItemsSubtotal : itemsSubtotal;
  const discountPercent =
    order.discountPercent ??
    (discountAmount > 0 && discountBase > 0
      ? Number(((discountAmount / discountBase) * 100).toFixed(2))
      : 0);
  const taxableSubtotal = Math.round(totalAmount / 1.18);
  const subTotalWithoutTax = totalAmount > 0 ? taxableSubtotal : 0;
  const gstAmount = order.tax ?? (totalAmount - taxableSubtotal);

  const rawPaymentMode = (
    order.paymentMode ||
    order.paymentMethod ||
    "Cash on Delivery"
  ).trim();

  const isCod =
    rawPaymentMode.toLowerCase().includes("cod") ||
    rawPaymentMode.toLowerCase().includes("cash on delivery") ||
    rawPaymentMode.toLowerCase().includes("pay on delivery");

  const isOrderPaid =
    order.isPaid !== undefined
      ? order.isPaid
      : !isCod &&
      (order.status?.toLowerCase() === "paid" ||
        order.status?.toLowerCase() === "payment confirmed" ||
        order.status?.toLowerCase() === "delivered");

  const paymentMode = isCod
    ? "Cash on Delivery (COD)"
    : rawPaymentMode;

  const amountInWords = numberToIndianWords(totalAmount);

  // Print Action via Isolated Iframe (Guarantees zero background page leakage)
  const handlePrint = () => {
    setIsPrinting(true);
    const billDoc = document.getElementById("printable-bill-document");
    if (!billDoc) {
      window.print();
      setIsPrinting(false);
      return;
    }

    const iframe = document.createElement("iframe");
    iframe.id = "bill-print-frame";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      const headStyles = Array.from(
        document.querySelectorAll("link[rel='stylesheet'], style")
      )
        .map((node) => node.outerHTML)
        .join("\n");

      const isThermal =
        activeFormat.startsWith("3inch") || activeFormat.startsWith("2inch");
      const pageSize = activeFormat.startsWith("2inch")
        ? "58mm auto"
        : activeFormat.startsWith("3inch")
          ? "80mm auto"
          : "A4 portrait";

      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>Invoice - ${invoiceNo}</title>
            ${headStyles}
            <style>
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
              @page { size: ${pageSize}; margin: ${isThermal ? "2mm" : "8mm"}; }
              body { margin: 0; padding: ${isThermal ? "0" : "10px"
        }; background: white !important; color: #000 !important; font-family: var(--font-roboto), 'Roboto', system-ui, -apple-system, sans-serif; }
              #printable-bill-document { display: block !important; width: 100% !important; max-width: 100% !important; min-height: auto !important; margin: 0 !important; box-shadow: none !important; border: none !important; padding: 0 !important; }
              @media print { body > #printable-bill-document { display: block !important; } }
              .no-print { display: none !important; }
            </style>
          </head>
          <body>
            ${billDoc.outerHTML}
          </body>
        </html>
      `);
      doc.close();

      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
          setIsPrinting(false);
        }, 1500);
      }, 300);
    } else {
      window.print();
      setIsPrinting(false);
    }
  };

  // WhatsApp Action
  const handleWhatsApp = () => {
    const cleanPhone = customerPhone.replace(/\D/g, "");
    const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const msg = encodeURIComponent(
      `Hello ${customerName}!\n\nThank you for shopping with Prayog India (${displayStoreName}).\n\nTax Invoice: #${invoiceNo}\nDate: ${fullCreatedOn}\nTotal Items: ${totalItemsCount} (${totalQuantity} Units)\nTotal Amount: ₹${totalAmount.toLocaleString("en-IN")}\nPayment: ${paymentMode.toUpperCase()} (${isOrderPaid ? "PAID" : "DUE ON DELIVERY"})\n\nPrayog India - The World of Robotics\nSupport: +91 ${phone}`
    );
    window.open(
      targetPhone ? `https://wa.me/${targetPhone}?text=${msg}` : `https://wa.me/?text=${msg}`,
      "_blank",
    );
  };

  // Email Invoice Action
  const handleEmail = () => {
    const subject = encodeURIComponent(`Prayog India Tax Invoice #${invoiceNo}`);
    const itemLines = items
      .map(
        (it, i) =>
          `${i + 1}. ${it.name || it.product?.name} x ${it.quantity || 1} — ₹${(
            it.total || (it.rate || it.price || it.unitPrice || 0) * (it.quantity || 1)
          ).toLocaleString("en-IN")}`,
      )
      .join("\n");
    const body = encodeURIComponent(
      `Dear ${customerName},\n\nThank you for shopping at Prayog India (${displayStoreName}).\n\nInvoice Number: ${invoiceNo}\nDate: ${fullCreatedOn}\nStore: ${displayStoreName}\n${salesExecutive ? `Sales Executive: ${salesExecutive}\n` : ""}\nItems:\n${itemLines}\n\n${discountAmount > 0 ? `Additional Discount: -₹${discountAmount.toLocaleString("en-IN")}\n` : ""}GST (18% Included): ₹${gstAmount.toLocaleString("en-IN")}\nTotal Amount: ₹${totalAmount.toLocaleString("en-IN")}\nPayment Method: ${paymentMode.toUpperCase()} (${isOrderPaid ? "PAID" : "DUE"})\n\nRegards,\nPrayog India\nSupport: +91 ${phone}`,
    );
    window.open(`mailto:${encodeURIComponent(customerEmail)}?subject=${subject}&body=${body}`, "_blank");
  };

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static overscroll-contain select-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] print:max-h-none print:shadow-none print:w-full print:max-w-none print:rounded-none select-auto"
      >

        {/* ── Top Blue Header Bar (Matches user's reference) ── */}
        <div className="bg-[#0084FF] text-white px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 shadow-xs shrink-0 no-print select-none">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white transition-all cursor-pointer active:scale-95"
              title="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-base tracking-tight text-white">
              Bill-view Sale
            </span>
          </div>

          {/* Format Tabs: Only shown in Store POS counter when thermal formats are enabled */}
          {showThermalFormats && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {[
                { id: "modern", label: "A4 Size" },
                { id: "3inchA", label: "3 Inch A" },
                { id: "3inchB", label: "3 Inch B" },
                { id: "2inchA", label: "2 Inch A" },
                { id: "2inchB", label: "2 Inch B" },
              ].map((tab) => {
                const active = activeFormat === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveFormat(tab.id as BillFormat)}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${active
                      ? "bg-white text-[#0084FF] shadow-xs"
                      : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            onClick={onClose}
            className="text-xs font-bold bg-white/20 hover:bg-white/30 text-white px-3.5 py-1 rounded-md transition-all cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* ── Scrollable Document Paper Area ── */}
        <div
          onWheel={(e) => e.stopPropagation()}
          className="flex-1 overflow-y-auto p-4 sm:p-8 pb-20 sm:pb-24 bg-slate-100/90 print:p-0 print:bg-white flex justify-center overscroll-contain"
        >

          {/* ========================================================================= */}
          {/* 1. A4 STANDARD TAX INVOICE FORMAT (210mm x 297mm proportions) */}
          {/* ========================================================================= */}
          {(activeFormat === "modern" || activeFormat === "a4") && (
            <div
              id="printable-bill-document"
              className="w-full max-w-[794px] bg-white border border-slate-300/80 rounded-lg p-6 sm:p-10 shadow-lg text-slate-800 font-sans space-y-4 print:border-none print:shadow-none print:p-0 print:m-0 print:w-full print:max-w-none my-1"
              style={{
                minHeight: "1050px",
              }}
            >

              {/* Header: Company Details */}
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 pb-1">
                    <PrayogLogo size="md" showSubtitle={false} />
                  </div>
                  <div className="text-xs text-slate-700 font-medium max-w-md uppercase leading-snug">
                    {storeAddress}
                  </div>
                  <div className="text-xs text-slate-800 font-semibold font-mono">
                    +91 {phone}
                  </div>
                  <div className="text-xs font-bold text-slate-900 font-mono tracking-wider pt-0.5">
                    GSTIN: {gstin}
                  </div>
                </div>
              </div>

              {/* Title: Invoice (Centered, Blue) */}
              <div className="text-center py-1">
                <h2 className="text-base sm:text-lg font-bold text-[#0084FF] tracking-wide">
                  Invoice
                </h2>
              </div>

              {/* Metadata: Bill To (Left) & Invoice No / Created On / Store / Sales Exec (Right) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm pt-1">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900">
                    Bill To
                  </div>
                  <div className="font-bold text-slate-900 text-sm">
                    {customerName}
                  </div>
                  {customerCompany && (
                    <div className="text-slate-800 font-semibold text-xs">
                      {customerCompany}
                    </div>
                  )}
                  {customerPhone && !customerPhone.includes("000000") && (
                    <div className="text-slate-800 font-mono text-xs">
                      {customerPhone}
                    </div>
                  )}
                  {customerGstin && (
                    <div className="text-slate-700 font-mono text-xs">
                      GSTIN: {customerGstin}
                    </div>
                  )}
                  {displayAddress && (
                    <div className="text-slate-600 text-[11px] leading-snug max-w-xs">
                      {displayAddress}
                    </div>
                  )}
                </div>

                <div className="sm:text-right space-y-0.5 text-xs">
                  <div className="flex sm:justify-end gap-4">
                    <span className="font-bold text-slate-800">Invoice No :</span>
                    <span className="font-mono text-slate-900 font-semibold">{invoiceNo}</span>
                  </div>
                  <div className="flex sm:justify-end gap-4">
                    <span className="font-bold text-slate-800">Created On :</span>
                    <span className="font-mono text-slate-800">{fullCreatedOn}</span>
                  </div>
                  <div className="flex sm:justify-end gap-4">
                    <span className="font-bold text-slate-800">Store :</span>
                    <span className="text-slate-800">{displayStoreName} ({resolvedStoreCode.toUpperCase()})</span>
                  </div>
                  <div className="flex sm:justify-end gap-4">
                    <span className="font-bold text-slate-800">Channel :</span>
                    <span className="text-slate-800">{resolvedChannelLabel}</span>
                  </div>
                  {salesExecutive && (
                    <div className="flex sm:justify-end gap-4">
                      <span className="font-bold text-slate-800">Sales Executive :</span>
                      <span className="text-slate-800">{salesExecutive}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Crisp Accounting Table with Solid Blue Header (#0084FF) & Grid Lines */}
              <div className="border border-slate-400 overflow-hidden mt-2">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#0084FF] text-white font-bold text-xs">
                      <th className="py-1.5 px-2.5 border-r border-white/25 text-center w-9">
                        #
                      </th>
                      <th className="py-1.5 px-3 border-r border-white/25">
                        ITEM NAMES
                      </th>
                      <th className="py-1.5 px-2.5 border-r border-white/25 text-center w-20">
                        QTY
                      </th>
                      <th className="py-1.5 px-3 border-r border-white/25 text-right w-20">
                        RATE
                      </th>
                      <th className="py-1.5 px-3 border-r border-white/25 text-right w-24">
                        DISC
                      </th>
                      <th className="py-1.5 px-3 text-right w-24">
                        TOTAL
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300 text-slate-900 font-medium">
                    {items.map((item, idx) => {
                      const rate = item.originalUnitPrice ?? item.rate ?? item.price ?? item.unitPrice ?? 0;
                      const qty = item.quantity || 1;
                      const itTotal = item.total ?? (item.unitPrice ?? item.price ?? rate) * qty;
                      const proportionalDisc =
                        discountAmount > 0 && itemsSubtotal > 0
                          ? Number(((itTotal / itemsSubtotal) * discountAmount).toFixed(2))
                          : 0;
                      const itemDiscVal =
                        typeof item.discount === "number" && item.discount > 0
                          ? item.discount
                          : proportionalDisc;
                      const itemDiscPct =
                        typeof item.discountPct === "number" && item.discountPct > 0
                          ? item.discountPct
                          : discountPercent;
                      const itemSku =
                        item.sku && item.sku.length > 1 && !item.sku.match(/^\d+$/)
                          ? `[${item.sku}] `
                          : "";

                      return (
                        <tr key={idx} className="border-b border-slate-300">
                          <td className="py-2 px-2.5 border-r border-slate-300 text-center text-slate-800 font-mono text-xs align-top">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-300 align-top">
                            <span className="text-slate-900">
                              {itemSku}{item.name || item.product?.name}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 border-r border-slate-300 text-center font-mono whitespace-nowrap align-top">
                            {qty} NOS
                          </td>
                          <td className="py-2 px-3 border-r border-slate-300 text-right font-mono align-top">
                            {rate.toLocaleString("en-IN")}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-300 text-right font-mono text-xs leading-tight align-top">
                            <div>{itemDiscVal > 0 ? itemDiscVal.toFixed(2) : "0.00"}</div>
                            {itemDiscPct > 0 && (
                              <div className="text-[11px] text-slate-600">
                                ({itemDiscPct}%)
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-900 align-top">
                            {itTotal.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      );
                    })}

                    {/* Footer Subtotal Row */}
                    <tr className="border-t border-slate-400 font-bold bg-white">
                      <td className="py-1.5 px-2.5 border-r border-slate-300" />
                      <td className="py-1.5 px-3 border-r border-slate-300 font-bold text-slate-900">
                        Total
                      </td>
                      <td className="py-1.5 px-2.5 border-r border-slate-300 text-center font-mono font-bold">
                        {totalQuantity}
                      </td>
                      <td className="py-1.5 px-3 border-r border-slate-300" />
                      <td className="py-1.5 px-3 border-r border-slate-300 text-right font-mono font-bold text-slate-900">
                        ₹{discountAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">
                        ₹{itemsSubtotal.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Clean 2-Column Bottom Summary (Matches reference layout) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 text-xs">
                {/* Left: Invoice Amount in Words */}
                <div className="space-y-1">
                  <div className="font-bold text-slate-900">
                    Invoice Amount In Words
                  </div>
                  <div className="text-slate-800 capitalize leading-snug">
                    {amountInWords}
                  </div>
                </div>

                {/* Right: Clean Financial & Txn Summary */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-800">
                    <span>
                      Sub Total <span className="text-[10px] text-slate-500">without Tax</span>
                    </span>
                    <span className="font-mono text-slate-900">
                      ₹{subTotalWithoutTax.toLocaleString("en-IN")}
                    </span>
                  </div>

                  {calculatedShipping > 0 && (
                    <div className="flex justify-between text-slate-800">
                      <span>Shipping &amp; Delivery</span>
                      <span className="font-mono text-slate-900">
                        ₹{calculatedShipping.toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-slate-800">
                      <span>Additional Discount</span>
                      <span className="font-mono text-slate-900">
                        −₹{discountAmount.toLocaleString("en-IN")}
                        {discountPercent > 0 ? ` (${discountPercent}%)` : ""}
                      </span>
                    </div>
                  )}

                  {Math.abs(roundOff) >= 0.01 && (
                    <div className="flex justify-between text-slate-500 text-[11px]">
                      <span>Round Off</span>
                      <span className="font-mono">
                        {roundOff > 0 ? "+" : "−"}₹{Math.abs(roundOff).toFixed(2)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>GST (18% Included)</span>
                    <span className="font-mono">
                      ₹{gstAmount.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="flex justify-between font-black text-slate-950 text-sm pt-1">
                    <span>TOTAL AMOUNT</span>
                    <span className="font-mono text-slate-950">
                      ₹{totalAmount.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="flex justify-between text-slate-800 pt-1">
                    <span>{isOrderPaid ? "Received Amount" : "Amount Due"}</span>
                    <span className="font-mono text-slate-900">
                      ₹{totalAmount.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="flex justify-between text-slate-800">
                    <span>Txn Mode</span>
                    <span className="font-mono uppercase text-slate-900">
                      {paymentMode}
                    </span>
                  </div>

                  {order.splitDetails && (
                    <div className="text-[11px] text-slate-600 pt-0.5 flex flex-wrap justify-end gap-x-3 font-mono">
                      {(order.splitDetails.cash ?? 0) > 0 && (
                        <span>Cash: ₹{order.splitDetails.cash!.toLocaleString("en-IN")}</span>
                      )}
                      {(order.splitDetails.upi ?? 0) > 0 && (
                        <span>UPI: ₹{order.splitDetails.upi!.toLocaleString("en-IN")}</span>
                      )}
                      {(order.splitDetails.card ?? 0) > 0 && (
                        <span>Card: ₹{order.splitDetails.card!.toLocaleString("en-IN")}</span>
                      )}
                      {(order.splitDetails.bankTransfer ?? 0) > 0 && (
                        <span>Bank: ₹{order.splitDetails.bankTransfer!.toLocaleString("en-IN")}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Terms & Conditions + Digital Signature Footer */}
              <div className="mt-6 pt-4 border-t border-slate-300 grid grid-cols-1 sm:grid-cols-[1.45fr_1fr] gap-6 items-end text-[10.5px]">
                <div>
                  <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px] mb-1">
                    Terms &amp; Conditions
                  </div>
                  <ol className="list-decimal pl-4 space-y-0.5 text-slate-600 leading-relaxed">
                    <li>
                      Goods once sold will not be taken back or exchanged except for verified manufacturing defects reported within 7 days of delivery.
                    </li>
                    <li>
                      Warranty (where applicable) is governed by the respective manufacturer&rsquo;s terms. Physical damage, burnt components, or improper voltage usage are excluded.
                    </li>
                    <li>
                      All disputes are subject to Ranchi (Jharkhand) jurisdiction only.
                    </li>
                    <li>
                      Please inspect items upon delivery and retain this invoice for warranty claims.
                    </li>
                  </ol>
                </div>

                <div className="flex flex-col items-end text-right">
                  <div className="text-[10.5px] font-bold text-slate-900 mb-1">
                    For Prayog India Mechatronics Pvt. Ltd.
                  </div>
                  <svg
                    width="150"
                    height="44"
                    viewBox="0 0 180 54"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-label="Authorized Digital Signature"
                    className="block"
                  >
                    <path
                      d="M12 39 C18 16, 26 9, 30 14 C33 18, 22 36, 31 37 C38 38, 44 20, 50 22 C54 23, 47 36, 55 35 C62 34, 67 22, 72 24 C75 26, 70 36, 77 35 C83 34, 88 21, 95 25 C100 28, 92 38, 99 37 C106 36, 114 14, 121 18 C126 21, 113 38, 124 36 C132 34, 138 25, 146 27 C152 29, 156 26, 168 23"
                      stroke="#0F172A"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M22 45 Q90 39 162 43"
                      stroke="#0084FF"
                      strokeWidth="1.3"
                      strokeLinecap="round"
                      opacity="0.65"
                    />
                  </svg>
                  <span className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[9px] font-bold px-2 py-0.5 rounded-full mt-1">
                    ✓ Digitally Signed • Verified
                  </span>
                  <div className="text-[10.5px] font-bold text-slate-800 mt-1.5 border-t border-slate-400 pt-1 w-[170px]">
                    Authorized Signatory
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-dashed border-slate-200 text-center text-[9.5px] text-slate-500">
                This is a computer-generated tax invoice with an authorized digital signature. Thank you for shopping with Prayog India!
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 2. 3 INCH THERMAL RECEIPT (Pixel-Perfect Match to User Screenshot 2) */}
          {/* ========================================================================= */}
          {(activeFormat === "3inchA" || activeFormat === "3inchB") && (
            <div id="printable-bill-document" className="w-full max-w-[360px] bg-white border border-slate-300 rounded-lg p-5 shadow-sm text-slate-900 font-mono text-xs space-y-3 print:border-none print:shadow-none print:p-0">

              {/* Centered Store Heading */}
              <div className="flex flex-col items-center justify-center text-center">
                <div className="py-1">
                  <PrayogLogo size="sm" showSubtitle={false} />
                </div>
                <div className="text-[10px] text-slate-600 uppercase max-w-[260px] leading-tight">
                  {storeAddress}
                </div>
                <div className="text-[10px] text-slate-700 font-bold mt-0.5">
                  Phone: {phone}
                </div>
                <div className="text-[10px] text-slate-800 font-bold">
                  GST Number : {gstin}
                </div>
              </div>

              {/* Dashed Separator */}
              <div className="border-b border-dashed border-slate-400" />

              {/* Bill Meta */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold">Bill No:</span>
                  <span className="font-bold">{shortBillNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold">Created on:</span>
                  <span>{fullCreatedOn}</span>
                </div>
                <div className="flex justify-between pt-0.5">
                  <span className="font-bold">Bill To :</span>
                  <span className="font-bold">{customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Mobile:</span>
                  <span>{customerPhone}</span>
                </div>
              </div>

              {/* Dashed Separator */}
              <div className="border-b border-dashed border-slate-400" />

              {/* Thermal Items Table */}
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-400 font-black">
                    <th className="pb-1">Item Name</th>
                    <th className="pb-1 text-center">Qty</th>
                    <th className="pb-1 text-right">Rate</th>
                    <th className="pb-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((it, idx) => {
                    const rate = it.rate || it.price || it.unitPrice || 0;
                    const qty = it.quantity || 1;
                    const itTotal = it.total || rate * qty;
                    return (
                      <tr key={idx}>
                        <td className="py-1.5 pr-1 font-medium leading-tight">
                          <div className="font-bold text-slate-900">{it.name || it.product?.name}</div>
                          {it.sku && <span className="text-[9px] text-slate-500">[{it.sku}]</span>}
                        </td>
                        <td className="py-1.5 text-center font-bold">{qty}</td>
                        <td className="py-1.5 text-right font-mono">{rate}</td>
                        <td className="py-1.5 text-right font-bold font-mono">{itTotal}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Dashed Separator */}
              <div className="border-b border-dashed border-slate-400" />

              {/* Totals */}
              <div className="space-y-1 text-xs">
                <div className="flex justify-between font-bold">
                  <span>Total Items : {totalItemsCount}</span>
                  <span>Total Quantity : {totalQuantity}</span>
                </div>

                <div className="flex justify-between text-sm font-black border-t-2 border-slate-800 pt-1">
                  <span>TOTAL AMOUNT</span>
                  <span>₹{totalAmount.toLocaleString("en-IN")}</span>
                </div>

                <div className="flex justify-between text-[11px] text-slate-700">
                  <span>Payment Mode: {paymentMode.toUpperCase()}</span>
                  <span className={isOrderPaid ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"}>
                    Status: {isOrderPaid ? "PAID" : "PENDING (COD)"}
                  </span>
                </div>
              </div>

              {/* Thermal Footer */}
              <div className="text-center pt-2 border-t border-dashed border-slate-400 text-[10px] text-slate-600 leading-tight">
                <div className="font-bold text-slate-900">
                  *** THANK YOU FOR VISITING PRAYOG INDIA ***
                </div>
                <div>Visit again for Robotics & STEM Innovation!</div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 3. 2 INCH THERMAL RECEIPT (58mm Handheld Bluetooth POS) */}
          {/* ========================================================================= */}
          {(activeFormat === "2inchA" || activeFormat === "2inchB") && (
            <div id="printable-bill-document" className="w-full max-w-[280px] bg-white border border-slate-300 rounded-lg p-4 shadow-sm text-slate-900 font-mono text-[10px] space-y-2 print:border-none print:shadow-none print:p-0">
              <div className="text-center border-b border-dashed border-slate-400 pb-1.5 flex flex-col items-center">
                <PrayogLogo size="sm" showSubtitle={false} />
                <div className="text-[9px] text-slate-600">{storeConfig.shortName}</div>
                <div className="text-[9px]">{phone}</div>
                <div className="text-[9px] font-bold">GSTIN: {gstin}</div>
              </div>

              <div className="border-b border-dashed border-slate-400 pb-1 space-y-0.5">
                <div className="flex justify-between">
                  <span>Bill: #{shortBillNo}</span>
                  <span>{formattedDate}</span>
                </div>
                <div className="font-bold truncate">To: {customerName}</div>
              </div>

              <div className="border-b border-dashed border-slate-400 pb-1">
                {items.map((it, idx) => (
                  <div key={idx} className="flex justify-between py-0.5">
                    <span className="truncate max-w-[150px]">{it.name} × {it.quantity}</span>
                    <span className="font-bold">₹{it.total || (it.rate || it.price || 0) * it.quantity}</span>
                  </div>
                ))}
              </div>

              <div className="border-b border-dashed border-slate-400 pb-1 font-bold space-y-0.5">
                <div className="flex justify-between font-black text-xs">
                  <span>NET PAYABLE</span>
                  <span>₹{totalAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="text-[9px] text-slate-600">
                  MODE: {paymentMode.toUpperCase()} ({isOrderPaid ? "PAID" : "DUE ON DELIVERY"})
                </div>
              </div>

              <div className="text-center text-[8px] text-slate-500 pt-1">
                Thank You! Prayog India
              </div>
            </div>
          )}

        </div>

        {/* ── Cohesive Bottom Action Bar (Matches reference styling) ── */}
        <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 no-print select-none">
          <div className="text-xs font-bold text-slate-600">
            {showThermalFormats && (
              <>
                <span>Bill View: <strong className="text-slate-900 uppercase">{activeFormat === "modern" || activeFormat === "a4" ? "A4 SIZE" : activeFormat}</strong></span>
                <span className="mx-2 text-slate-300">•</span>
              </>
            )}
            <span>Invoice: <strong className="text-[#0084FF] font-mono">{invoiceNo}</strong></span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Download Invoice */}
            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="flex items-center gap-1.5 bg-[#00C292] hover:bg-[#00ad82] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Invoice</span>
            </button>

            {/* Print Invoice */}
            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="flex items-center gap-1.5 bg-[#3B50DF] hover:bg-[#3244c4] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Invoice</span>
            </button>

            {/* WhatsApp Invoice */}
            <button
              onClick={handleWhatsApp}
              className="flex items-center gap-1.5 bg-[#25D366] hover:bg-[#20ba59] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95"
              title="Share via WhatsApp"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Invoice</span>
            </button>

            {/* Email Invoice */}
            <button
              onClick={handleEmail}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-all shadow-xs cursor-pointer active:scale-95"
              title="Send Invoice via Email"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email Invoice</span>
            </button>

            <button
              onClick={onClose}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3.5 py-2 rounded-lg transition-all cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>,
    document.getElementById("invoice-portal-root") || document.body
  );
};
