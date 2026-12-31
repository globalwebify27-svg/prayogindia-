"use client";

import React, { useEffect, useState } from "react";
import { Lock, X, CheckCircle2, AlertTriangle, RefreshCw, Copy, Check } from "lucide-react";

export interface StockFreezeQuotationItemInput {
  id?: string;
  productId?: string | null;
  productName: string;
  productSku: string;
  quantity: number;
}

export interface StockFreezeQuotationInput {
  id: string;
  quoteNumber: string;
  companyName: string;
  storeId?: string;
  items: StockFreezeQuotationItemInput[];
}

interface AvailabilityEntry {
  physicalStock: number;
  reservedStock: number;
  availableStock: number;
}

interface RequestStockFreezeModalProps {
  quotation: StockFreezeQuotationInput;
  onClose: () => void;
  onSubmitted?: (requestNumber: string) => void;
}

export const RequestStockFreezeModal: React.FC<RequestStockFreezeModalProps> = ({
  quotation,
  onClose,
  onSubmitted,
}) => {
  const reservableItems = quotation.items.filter(
    (it): it is StockFreezeQuotationItemInput & { productId: string } =>
      Boolean(it.productId && it.productId.trim() !== ""),
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    reservableItems.map((it) => it.productId),
  );
  const [quantities, setQuantities] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const it of reservableItems) {
      map[it.productId] = String(Math.max(1, it.quantity || 1));
    }
    return map;
  });
  const [availability, setAvailability] = useState<Record<string, AvailabilityEntry>>(
    {},
  );
  const [loadingStock, setLoadingStock] = useState(true);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNumber, setSuccessNumber] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const submittedItems = reservableItems
    .filter((it) => selectedIds.includes(it.productId))
    .map((it) => ({
      ...it,
      requestedQty: Math.max(1, parseInt(quantities[it.productId] || "1", 10) || 1),
    }));
  const submittedTotalUnits = submittedItems.reduce(
    (sum, it) => sum + it.requestedQty,
    0,
  );

  const handleCopyRequestId = () => {
    if (!successNumber || typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(successNumber).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  useEffect(() => {
    let ignore = false;
    const pIds = reservableItems.map((it) => it.productId).join(",");
    if (!pIds || !quotation.storeId) {
      setLoadingStock(false);
      return;
    }
    fetch(
      `/api/stock-freeze/availability?storeId=${encodeURIComponent(
        quotation.storeId,
      )}&productIds=${encodeURIComponent(pIds)}`,
      { cache: "no-store" },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ignore && json?.success && json.data) {
          setAvailability(json.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ignore) setLoadingStock(false);
      });
    return () => {
      ignore = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotation.id, quotation.storeId]);

  const toggleItem = (productId: string) => {
    setSelectedIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId],
    );
  };

  const handleSubmit = async () => {
    if (selectedIds.length === 0) {
      setError("Select at least one product to freeze.");
      return;
    }

    const itemsPayload = selectedIds.map((pid) => {
      const matched = reservableItems.find((i) => i.productId === pid);
      return {
        productId: pid,
        quotationItemId: matched?.id || null,
        requestedQty: Math.max(1, parseInt(quantities[pid] || "1", 10) || 1),
      };
    });

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/stock-freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotationId: quotation.id,
          items: itemsPayload,
          requestNote: note.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.message || "Failed to submit stock freeze request.");
        return;
      }
      const reqNum = json.data?.requestNumber || "SUBMITTED";
      setSuccessNumber(reqNum);
      onSubmitted?.(reqNum);
    } catch {
      setError("Network error while submitting stock freeze request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-xs max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#2563EB]" />
              Request Stock Freeze
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Quote{" "}
              <span className="font-mono font-semibold text-slate-700">
                {quotation.quoteNumber}
              </span>{" "}
              · {quotation.companyName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {successNumber ? (
            <div className="space-y-4">
              {/* Top Confirmation Strip */}
              <div className="flex flex-wrap items-start justify-between gap-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Freeze Request Submitted
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Sent to Super Admin for approval. Inventory is held only
                      after confirmation.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRequestId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-mono font-bold text-slate-900 cursor-pointer transition-colors"
                  title="Copy Request ID"
                >
                  <span>{successNumber}</span>
                  {copiedId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>

              {/* Request Metadata Grid */}
              <div className="grid grid-cols-3 border border-slate-200 rounded-xl divide-x divide-slate-200 bg-slate-50/50">
                <div className="px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Quotation
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-800 mt-0.5 truncate">
                    {quotation.quoteNumber}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Customer
                  </div>
                  <div className="text-xs font-semibold text-slate-800 mt-0.5 truncate">
                    {quotation.companyName}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Requested Hold
                  </div>
                  <div className="text-xs font-semibold text-slate-800 mt-0.5 tabular-nums">
                    {submittedTotalUnits} units · {submittedItems.length}{" "}
                    {submittedItems.length === 1 ? "SKU" : "SKUs"}
                  </div>
                </div>
              </div>

              {/* Submitted Line Items Summary */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Product / SKU</th>
                      <th className="py-2 px-3 text-center w-24">Freeze Qty</th>
                      <th className="py-2 px-3 text-right w-32">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {submittedItems.map((it) => (
                      <tr key={it.productId} className="bg-white">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {it.productName}
                          </div>
                          <div className="font-mono text-[10.5px] text-slate-500">
                            {it.productSku}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900 tabular-nums">
                          {it.requestedQty}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Pending
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {note.trim() && (
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                  <span className="font-semibold text-slate-700">Note: </span>
                  {note.trim()}
                </div>
              )}
            </div>
          ) : reservableItems.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-xs">
              This quotation only contains custom items not linked to inventory
              SKUs. Add catalog products to request stock reservation.
            </div>
          ) : (
            <>
              {error && (
                <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3.5 py-2.5 text-xs font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 w-8"></th>
                      <th className="py-2.5 px-3">Product / SKU</th>
                      <th className="py-2.5 px-3 text-center">Physical</th>
                      <th className="py-2.5 px-3 text-center">Available</th>
                      <th className="py-2.5 px-3 text-right">Freeze Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reservableItems.map((it) => {
                      const checked = selectedIds.includes(it.productId);
                      const snap = availability[it.productId];
                      return (
                        <tr
                          key={it.productId}
                          className={checked ? "bg-blue-50/30" : ""}
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleItem(it.productId)}
                              className="w-4 h-4 rounded border-slate-300 text-[#2563EB] cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">
                              {it.productName}
                            </div>
                            <div className="font-mono text-[10.5px] text-slate-500">
                              {it.productSku}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                            {loadingStock ? "…" : (snap?.physicalStock ?? "—")}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-emerald-700">
                            {loadingStock ? "…" : (snap?.availableStock ?? "—")}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={1}
                              disabled={!checked}
                              value={quantities[it.productId] || "1"}
                              onChange={(e) =>
                                setQuantities((prev) => ({
                                  ...prev,
                                  [it.productId]: e.target.value,
                                }))
                              }
                              className="w-16 px-2 py-1 text-right font-mono font-bold rounded-md border border-slate-300 bg-white disabled:opacity-40"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Note for Super Admin (Optional)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Customer PO timeline, priority, or reason for holding stock..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Pending requests do not reduce available stock. Stock is held
                only after Super Admin approves the request and selects a
                reservation duration.
              </p>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
          {successNumber ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-black cursor-pointer"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              {reservableItems.length > 0 && (
                <button
                  type="button"
                  disabled={submitting || selectedIds.length === 0}
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 cursor-pointer disabled:opacity-60"
                >
                  {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  Submit Stock Freeze ({selectedIds.length})
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
