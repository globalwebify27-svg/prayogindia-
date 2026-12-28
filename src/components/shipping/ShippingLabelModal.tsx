"use client";

import React, { useRef } from "react";
import { Printer, X } from "lucide-react";
import { Code128Barcode } from "@/components/shipping/Code128Barcode";

export interface ShippingLabelData {
  orderNumber: string;
  awbNumber: string;
  courierCode: string;
  courierName?: string;
  mode?: string;
  customerName: string;
  customerPhone: string;
  address: string;
  pincode?: string;
  weightKg?: number | string;
  itemCount?: number;
  totalAmount?: number;
  isCod?: boolean;
  dateLabel?: string;
  dimensionsLabel?: string;
}

interface ShippingLabelModalProps {
  label: ShippingLabelData;
  onClose: () => void;
}

function cleanDestinationText(address: string, pincode?: string): string {
  const base = (address || "").trim().replace(/\s+/g, " ");
  const pin = (pincode || "").trim();
  if (!pin) return base || "Address on file";
  if (base.includes(pin)) return base;
  return base ? `${base} - ${pin}` : pin;
}

function formatServiceMode(courierCode: string, mode?: string): {
  carrierTitle: string;
  serviceBadge: string;
  isStorePickup: boolean;
} {
  const code = (courierCode || "").toUpperCase();
  const isStorePickup =
    code === "STORE_PICKUP" ||
    code.includes("PICKUP") ||
    (mode || "").toLowerCase().includes("pickup");

  if (isStorePickup) {
    return {
      carrierTitle: "STORE PICKUP",
      serviceBadge: "COUNTER HANDOVER",
      isStorePickup: true,
    };
  }

  const m = (mode || "").toUpperCase();
  const serviceBadge = m.includes("AIR") ? "AIR PRIORITY" : "SURFACE";
  return {
    carrierTitle: code || "COURIER",
    serviceBadge,
    isStorePickup: false,
  };
}

export const ShippingLabelModal: React.FC<ShippingLabelModalProps> = ({
  label,
  onClose,
}) => {
  const printRef = useRef<HTMLDivElement>(null);

  const { carrierTitle, serviceBadge, isStorePickup } = formatServiceMode(
    label.courierCode,
    label.mode,
  );
  const barcodeValue =
    label.awbNumber &&
    label.awbNumber.toUpperCase() !== "COUNTER HANDOVER" &&
    label.awbNumber.trim().length > 0
      ? label.awbNumber.trim()
      : label.orderNumber;
  const formattedAddress = cleanDestinationText(label.address, label.pincode);
  const weightDisplay =
    typeof label.weightKg === "number"
      ? `${label.weightKg} kg`
      : label.weightKg || "0.5 kg";
  const dateDisplay =
    label.dateLabel ||
    new Date().toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const handlePrint = () => {
    const content = printRef.current?.innerHTML;
    if (!content) return;
    const printWindow = window.open("", "_blank", "width=460,height=680");
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Shipping Label - ${label.orderNumber}</title>
  <style>
    @page { size: 4in 6in; margin: 0.1in; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    body { margin: 0; padding: 0; background: #fff; color: #000; }
    .label-sheet { width: 3.8in; min-height: 5.75in; border: 2px solid #000; padding: 10px; display: flex; flex-direction: column; justify-content: space-between; }
    .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .border-b { border-bottom: 1.5px solid #000; padding-bottom: 8px; margin-bottom: 8px; }
    .border-t { border-top: 1.5px solid #000; padding-top: 8px; margin-top: 8px; }
    .barcode-box { text-align: center; padding: 8px 6px; border: 1.5px solid #000; margin-bottom: 8px; background: #fff; }
    .barcode-box svg { width: 100%; height: 64px; display: block; }
    .mono { font-family: "Courier New", Courier, monospace; }
    .bold { font-weight: 800; }
    .upper { text-transform: uppercase; }
    .xs { font-size: 9px; color: #333; }
    .sm { font-size: 11px; }
    .md { font-size: 13px; }
    .lg { font-size: 16px; }
    .badge { display: inline-block; background: #000; color: #fff; padding: 2px 6px; font-size: 9px; font-weight: 800; letter-spacing: 0.5px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .cell { border: 1px solid #000; padding: 5px 7px; }
    .pay-box { border: 2px solid #000; text-align: center; padding: 6px; margin-top: 8px; }
    .return-box { font-size: 8.5px; line-height: 1.35; color: #111; }
  </style>
</head>
<body>
  ${content}
  <script>
    window.onload = function() {
      window.focus();
      window.print();
    };
  </script>
</body>
</html>`);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-70 overflow-hidden flex items-center justify-center p-3 sm:p-5">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-[2px]"
      />
      <div className="relative max-w-md w-full bg-white rounded-2xl p-5 shadow-2xl z-10 space-y-4 max-h-[94vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Shipping Label
            </h3>
            <p className="text-[11px] text-slate-500">
              Standard 4&quot; × 6&quot; thermal format · Scannable Code 128B
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
            aria-label="Close label preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thermal Label Sheet (Screen + Print Markup) */}
        <div ref={printRef}>
          <div className="label-sheet border-2 border-slate-900 bg-white text-slate-900 p-4 rounded-sm font-sans flex flex-col justify-between gap-3">
            {/* Top Brand & Carrier */}
            <div>
              <div className="row border-b border-b-2 border-slate-900 pb-2.5 mb-3 flex items-start justify-between gap-2">
                <div>
                  <div className="lg font-black text-base tracking-tight leading-none">
                    PRAYOG INDIA
                  </div>
                  <div className="xs text-[9.5px] text-slate-600 mt-1">
                    Central Fulfillment Hub · Ranchi
                  </div>
                </div>
                <div className="text-right">
                  <div className="md font-black text-xs uppercase tracking-wide">
                    {carrierTitle}
                  </div>
                  <span className="badge inline-block bg-slate-900 text-white text-[9px] font-bold px-2 py-0.5 mt-1 tracking-wider uppercase">
                    {serviceBadge}
                  </span>
                </div>
              </div>

              {/* Scannable Code 128B Barcode */}
              <div className="barcode-box border border-slate-900 px-3 py-2.5 mb-3 bg-white text-center">
                <Code128Barcode
                  value={barcodeValue}
                  height={56}
                  className="w-full h-14 mx-auto"
                />
                <div className="mono bold text-[11px] font-mono font-bold tracking-[0.14em] text-slate-900 mt-1.5">
                  {barcodeValue}
                </div>
                {isStorePickup && (
                  <div className="xs text-[9px] uppercase font-bold tracking-wider text-slate-600 mt-0.5">
                    Counter Handover Token
                  </div>
                )}
              </div>

              {/* Recipient Block */}
              <div className="border border-slate-900 p-3 mb-2.5">
                <div className="xs text-[9px] font-bold uppercase tracking-wider text-slate-500">
                  {isStorePickup ? "Pickup By" : "Deliver To"}
                </div>
                <div className="md font-black text-sm text-slate-900 mt-0.5">
                  {label.customerName}
                </div>
                <div className="sm text-[11.5px] text-slate-800 leading-snug mt-0.5">
                  {formattedAddress}
                </div>
                <div className="mono bold text-[11px] font-mono font-bold text-slate-900 mt-1.5">
                  PH: {label.customerPhone || "—"}
                </div>
              </div>

              {/* Order Meta Grid */}
              <div className="grid2 grid grid-cols-2 gap-1.5 text-[10.5px]">
                <div className="cell border border-slate-900 px-2.5 py-1.5">
                  <div className="xs text-[8.5px] uppercase font-bold text-slate-500">
                    Order Ref
                  </div>
                  <div className="mono bold font-mono font-bold text-slate-900 truncate">
                    {label.orderNumber}
                  </div>
                </div>
                <div className="cell border border-slate-900 px-2.5 py-1.5">
                  <div className="xs text-[8.5px] uppercase font-bold text-slate-500">
                    Weight{label.itemCount ? " / Items" : ""}
                  </div>
                  <div className="bold font-bold text-slate-900">
                    {weightDisplay}
                    {label.itemCount ? ` · ${label.itemCount} pcs` : ""}
                  </div>
                </div>
                <div className="cell border border-slate-900 px-2.5 py-1.5">
                  <div className="xs text-[8.5px] uppercase font-bold text-slate-500">
                    Date
                  </div>
                  <div className="bold font-bold text-slate-900">
                    {dateDisplay}
                  </div>
                </div>
                <div className="cell border border-slate-900 px-2.5 py-1.5">
                  <div className="xs text-[8.5px] uppercase font-bold text-slate-500">
                    {label.dimensionsLabel ? "Dimensions" : "Route"}
                  </div>
                  <div className="bold font-bold text-slate-900">
                    {label.dimensionsLabel || (isStorePickup ? "In-Store" : label.pincode || "Standard")}
                  </div>
                </div>
              </div>

              {/* Payment Status Strip (when totalAmount is known) */}
              {typeof label.totalAmount === "number" && label.totalAmount > 0 && (
                <div className="pay-box border-2 border-slate-900 text-center py-2 px-3 mt-2.5 bg-slate-50">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-900">
                    {label.isCod
                      ? "Cash On Delivery — Collect Amount"
                      : "Prepaid — Do Not Collect Cash"}
                  </div>
                  <div className="mono bold text-sm font-mono font-black text-slate-900 mt-0.5">
                    ₹{label.totalAmount.toLocaleString("en-IN")}
                  </div>
                </div>
              )}
            </div>

            {/* Footer / Return Address */}
            <div className="return-box border-t border-t-2 border-slate-900 pt-2 text-[8.5px] leading-snug text-slate-700">
              <strong className="uppercase">Return if undelivered:</strong>{" "}
              Prayog India Logistics Hub, Main Road, Ranchi, Jharkhand - 834001 ·
              GSTIN: 20AAGCP1234F1Z8 · Support: +91 87097 89641
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 bg-slate-900 hover:bg-black text-white py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Print 4×6&quot; Thermal Label</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-xs cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
