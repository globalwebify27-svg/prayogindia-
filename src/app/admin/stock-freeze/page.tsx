"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Unlock,
  X,
  History,
  ShieldCheck,
} from "lucide-react";
import {
  StockFreezeStatusBadge,
  formatExpiryCountdown,
} from "@/components/b2b/StockFreezeBadge";

interface StockFreezeItemRow {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  physicalStockSnapshot: number;
  availableStockSnapshot: number;
  livePhysicalStock: number;
  liveReservedStock: number;
  liveAvailableStock: number;
  requestedQty: number;
  approvedQty: number;
  status: string;
  rejectionReason?: string | null;
}

interface StockReservationRow {
  id: string;
  requestItemId: string;
  productId: string;
  reservedQty: number;
  status: string;
  expiresAt: string;
  releasedAt?: string | null;
  releaseReason?: string | null;
  orderId?: string | null;
}

interface StockReservationLogRow {
  id: string;
  action: string;
  actorName?: string | null;
  actorRole?: string | null;
  requestedQty?: number | null;
  approvedQty?: number | null;
  previousReserved?: number | null;
  newReserved?: number | null;
  availableAfter?: number | null;
  reason?: string | null;
  createdAt: string;
}

interface StockFreezeRequestRow {
  id: string;
  requestNumber: string;
  status: string;
  companyName: string;
  customerName: string;
  customerPhone: string;
  durationHours?: number | null;
  expiresAt?: string | null;
  requestNote?: string | null;
  adminNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  quotation?: {
    id: string;
    quoteNumber: string;
    companyName: string;
    status: string;
    grandTotal: number;
  } | null;
  store?: { id: string; name: string; code: string } | null;
  requestedBy?: { id: string; name: string; role: string; username: string } | null;
  reviewedBy?: { id: string; name: string; role: string } | null;
  items: StockFreezeItemRow[];
  reservations: StockReservationRow[];
  logs: StockReservationLogRow[];
}

interface SummaryCounts {
  pendingCount: number;
  activeReservations: number;
  nearingExpiryCount: number;
  totalReservedUnits: number;
}

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING_APPROVAL", label: "Pending Approval" },
  { key: "PARTIALLY_APPROVED", label: "Partially Approved" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
  { key: "EXPIRED", label: "Expired" },
  { key: "RELEASED", label: "Released" },
  { key: "CONVERTED_TO_ORDER", label: "Converted to Order" },
];

export default function AdminStockFreezePage() {
  const [requests, setRequests] = useState<StockFreezeRequestRow[]>([]);
  const [summary, setSummary] = useState<SummaryCounts>({
    pendingCount: 0,
    activeReservations: 0,
    nearingExpiryCount: 0,
    totalReservedUnits: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Review Modal State
  const [activeRequest, setActiveRequest] = useState<StockFreezeRequestRow | null>(
    null,
  );
  const [durationPreset, setDurationPreset] = useState<string>("48");
  const [customHours, setCustomHours] = useState<string>("48");
  const [adminNote, setAdminNote] = useState("");
  const [itemDecisions, setItemDecisions] = useState<
    Record<
      string,
      { action: "APPROVE" | "REJECT"; approvedQty: string; rejectionReason: string }
    >
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [expiringNow, setExpiringNow] = useState(false);

  // Refresh countdowns every 60s
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const fetchRequests = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      const res = await fetch(`/api/stock-freeze?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setRequests(Array.isArray(json.data) ? json.data : []);
        if (json.summary) setSummary(json.summary);
        setError(null);
      } else {
        setError(json?.message || "Failed to load stock freeze requests.");
      }
    } catch {
      setError("Network error while loading stock freeze requests.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const openReviewModal = (reqRow: StockFreezeRequestRow) => {
    setActiveRequest(reqRow);
    setDurationPreset(
      reqRow.durationHours && [24, 48, 72].includes(reqRow.durationHours)
        ? String(reqRow.durationHours)
        : "48",
    );
    setCustomHours(String(reqRow.durationHours || 48));
    setAdminNote(reqRow.adminNote || "");
    setReleaseReason("");
    setFeedback(null);
    const initial: Record<
      string,
      { action: "APPROVE" | "REJECT"; approvedQty: string; rejectionReason: string }
    > = {};
    for (const it of reqRow.items) {
      const defaultQty = Math.min(it.requestedQty, Math.max(0, it.liveAvailableStock));
      initial[it.id] = {
        action: it.liveAvailableStock > 0 ? "APPROVE" : "REJECT",
        approvedQty: String(defaultQty > 0 ? defaultQty : it.requestedQty),
        rejectionReason:
          it.liveAvailableStock <= 0 ? "Out of available stock" : "",
      };
    }
    setItemDecisions(initial);
  };

  const resolvedDurationHours = useMemo(() => {
    if (durationPreset === "custom") {
      return Math.max(1, Math.min(720, parseInt(customHours || "48", 10) || 48));
    }
    return parseInt(durationPreset, 10) || 48;
  }, [durationPreset, customHours]);

  const setAllPendingAction = (action: "APPROVE" | "REJECT") => {
    if (!activeRequest) return;
    setItemDecisions((prev) => {
      const next = { ...prev };
      for (const it of activeRequest.items) {
        if (it.status !== "PENDING") continue;
        next[it.id] = {
          ...(next[it.id] || { approvedQty: String(it.requestedQty), rejectionReason: "" }),
          action,
          rejectionReason:
            action === "REJECT"
              ? next[it.id]?.rejectionReason || "Rejected by Super Admin"
              : "",
        };
      }
      return next;
    });
  };

  const handleSubmitReview = async () => {
    if (!activeRequest || submitting) return;
    const pendingItems = activeRequest.items.filter((i) => i.status === "PENDING");
    if (pendingItems.length === 0) return;

    const decisions = pendingItems.map((it) => {
      const d = itemDecisions[it.id] || {
        action: "APPROVE" as const,
        approvedQty: String(it.requestedQty),
        rejectionReason: "",
      };
      return {
        itemId: it.id,
        action: d.action,
        approvedQty: d.action === "APPROVE" ? parseInt(d.approvedQty, 10) || 0 : 0,
        rejectionReason: d.action === "REJECT" ? d.rejectionReason : undefined,
      };
    });

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/stock-freeze/${activeRequest.id}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decisions,
          durationHours: resolvedDurationHours,
          adminNote,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          message: json?.message || "Approval failed.",
        });
        return;
      }
      setFeedback({
        type: "success",
        message: json.message || "Stock freeze request updated.",
      });
      setActiveRequest(null);
      await fetchRequests();
    } catch {
      setFeedback({
        type: "error",
        message: "Network error while saving review.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRelease = async (requestId: string, reservationId?: string) => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/stock-freeze/${requestId}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId,
          reason: releaseReason || "Manually released by Super Admin.",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          message: json?.message || "Failed to release reservation.",
        });
        return;
      }
      setFeedback({
        type: "success",
        message: json.message || "Reserved stock restored.",
      });
      setActiveRequest(null);
      await fetchRequests();
    } catch {
      setFeedback({
        type: "error",
        message: "Network error while releasing stock.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExpireOverdue = async () => {
    if (expiringNow) return;
    setExpiringNow(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/stock-freeze/expire", { method: "POST" });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({ type: "success", message: json.message });
        await fetchRequests();
      } else {
        setFeedback({
          type: "error",
          message: json?.message || "Expiry sweep failed.",
        });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error during expiry sweep." });
    } finally {
      setExpiringNow(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Stock Freeze Requests
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Approve, modify, or release temporary B2B inventory reservations with automatic concurrency protection.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExpireOverdue}
            disabled={expiringNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{expiringNow ? "Checking..." : "Expire Overdue"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchRequests();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-black transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pending Approvals
          </div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
            {summary.pendingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Reservations
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {summary.activeReservations}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Units Reserved
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {summary.totalReservedUnits.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Nearing Expiry (&lt;4h)
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1 tabular-nums">
            {summary.nearingExpiryCount}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search request #, quote #, SKU..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4">Request / Quote</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Salesman</th>
                <th className="py-3 px-4">Products &amp; Stock</th>
                <th className="py-3 px-4">Expiry</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-4 px-4"><div className="h-4 w-28 bg-slate-100 rounded" /></td>
                    <td className="py-4 px-4"><div className="h-4 w-32 bg-slate-100 rounded" /></td>
                    <td className="py-4 px-4"><div className="h-4 w-24 bg-slate-100 rounded" /></td>
                    <td className="py-4 px-4"><div className="h-4 w-48 bg-slate-100 rounded" /></td>
                    <td className="py-4 px-4"><div className="h-4 w-20 bg-slate-100 rounded" /></td>
                    <td className="py-4 px-4"><div className="h-5 w-24 bg-slate-100 rounded-full" /></td>
                    <td className="py-4 px-4"><div className="h-7 w-20 bg-slate-100 rounded-lg ml-auto" /></td>
                  </tr>
                ))
              ) : error ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-rose-600 font-medium">
                    {error}
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No stock freeze requests found for this filter.
                  </td>
                </tr>
              ) : (
                requests.map((row) => {
                  const countdown = formatExpiryCountdown(row.expiresAt);
                  const totalRequested = row.items.reduce((s, i) => s + i.requestedQty, 0);
                  const totalApproved = row.items.reduce((s, i) => s + i.approvedQty, 0);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-mono font-bold text-slate-900">
                          {row.requestNumber}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {row.quotation?.quoteNumber || "—"}
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {new Date(row.createdAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-slate-900">
                          {row.companyName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.customerName}
                        </div>
                        {row.store && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                            {row.store.code}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-slate-800">
                          {row.requestedBy?.name || "—"}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {row.requestedBy?.role?.replace(/_/g, " ") || ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="space-y-1">
                          {row.items.slice(0, 3).map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between gap-3 text-[11px]"
                            >
                              <span className="font-medium text-slate-800 truncate max-w-[180px]">
                                {it.productName}
                                <span className="font-mono text-slate-400 ml-1">
                                  ({it.productSku})
                                </span>
                              </span>
                              <span className="font-mono whitespace-nowrap text-slate-600">
                                Req <strong>{it.requestedQty}</strong> · Avl{" "}
                                <strong
                                  className={
                                    it.liveAvailableStock < it.requestedQty
                                      ? "text-rose-600"
                                      : "text-emerald-700"
                                  }
                                >
                                  {it.liveAvailableStock}
                                </strong>
                                /{it.livePhysicalStock}
                              </span>
                            </div>
                          ))}
                          {row.items.length > 3 && (
                            <div className="text-[10.5px] text-slate-400 italic">
                              +{row.items.length - 3} more item(s)
                            </div>
                          )}
                          <div className="text-[10.5px] text-slate-500 pt-0.5 border-t border-slate-100">
                            Total Req: <strong>{totalRequested}</strong> · Approved:{" "}
                            <strong>{totalApproved}</strong>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        {row.expiresAt &&
                        (row.status === "APPROVED" ||
                          row.status === "PARTIALLY_APPROVED") ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${
                              countdown.urgent
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-slate-50 text-slate-700 border-slate-200"
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {countdown.text}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <StockFreezeStatusBadge status={row.status} />
                      </td>
                      <td className="py-3.5 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => openReviewModal(row)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            row.status === "PENDING_APPROVAL" ||
                            row.status === "PARTIALLY_APPROVED"
                              ? "bg-[#2563EB] hover:bg-blue-700 text-white"
                              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {row.status === "PENDING_APPROVAL"
                            ? "Review"
                            : "Details"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Details Modal */}
      {activeRequest && (() => {
        const hasPending = activeRequest.items.some((i) => i.status === "PENDING");
        const activeResvs = activeRequest.reservations.filter(
          (r) => r.status === "APPROVED",
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
            <div
              onClick={() => setActiveRequest(null)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px]"
            />
            <div className="relative z-10 w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden text-xs">
              {/* Header */}
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900 font-mono">
                      {activeRequest.requestNumber}
                    </h2>
                    <StockFreezeStatusBadge status={activeRequest.status} />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Quote{" "}
                    <span className="font-mono font-semibold text-slate-700">
                      {activeRequest.quotation?.quoteNumber}
                    </span>{" "}
                    · {activeRequest.companyName} · Requested by{" "}
                    <span className="font-semibold text-slate-700">
                      {activeRequest.requestedBy?.name}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRequest(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-5 flex-1">
                {feedback?.type === "error" && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl font-medium">
                    {feedback.message}
                  </div>
                )}

                {activeRequest.requestNote && (
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                    <span className="font-semibold text-slate-600">Salesman note: </span>
                    <span className="text-slate-800">{activeRequest.requestNote}</span>
                  </div>
                )}

                {/* Product-wise Approval Table */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Products ({activeRequest.items.length})
                    </h3>
                    {hasPending && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAllPendingAction("APPROVE")}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                        >
                          Approve All
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllPendingAction("REJECT")}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                        >
                          Reject All
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3">Product / SKU</th>
                          <th className="py-2.5 px-3 text-center">Physical</th>
                          <th className="py-2.5 px-3 text-center">Reserved</th>
                          <th className="py-2.5 px-3 text-center">Available</th>
                          <th className="py-2.5 px-3 text-center">Req Qty</th>
                          <th className="py-2.5 px-3">Decision &amp; Approved Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeRequest.items.map((it) => {
                          const dec = itemDecisions[it.id] || {
                            action: "APPROVE" as const,
                            approvedQty: String(it.requestedQty),
                            rejectionReason: "",
                          };
                          const isPending = it.status === "PENDING";
                          const overStock =
                            isPending &&
                            dec.action === "APPROVE" &&
                            (parseInt(dec.approvedQty, 10) || 0) >
                              it.liveAvailableStock;

                          return (
                            <tr key={it.id} className={overStock ? "bg-rose-50/40" : ""}>
                              <td className="py-3 px-3">
                                <div className="font-semibold text-slate-900">
                                  {it.productName}
                                </div>
                                <div className="font-mono text-[10.5px] text-slate-500">
                                  {it.productSku}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-semibold text-slate-700">
                                {it.livePhysicalStock}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-semibold text-amber-700">
                                {it.liveReservedStock}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700">
                                {it.liveAvailableStock}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                                {it.requestedQty}
                              </td>
                              <td className="py-3 px-3">
                                {isPending ? (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDecisions((prev) => ({
                                            ...prev,
                                            [it.id]: { ...dec, action: "APPROVE" },
                                          }))
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                          dec.action === "APPROVE"
                                            ? "bg-emerald-600 text-white border-emerald-600"
                                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                        }`}
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        Approve
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setItemDecisions((prev) => ({
                                            ...prev,
                                            [it.id]: { ...dec, action: "REJECT" },
                                          }))
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                          dec.action === "REJECT"
                                            ? "bg-rose-600 text-white border-rose-600"
                                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                        }`}
                                      >
                                        <XCircle className="w-3 h-3" />
                                        Reject
                                      </button>
                                      {dec.action === "APPROVE" && (
                                        <input
                                          type="number"
                                          min={1}
                                          max={Math.max(1, it.liveAvailableStock)}
                                          value={dec.approvedQty}
                                          onChange={(e) =>
                                            setItemDecisions((prev) => ({
                                              ...prev,
                                              [it.id]: {
                                                ...dec,
                                                approvedQty: e.target.value,
                                              },
                                            }))
                                          }
                                          className={`w-16 px-2 py-1 rounded-md border font-mono text-xs font-bold ${
                                            overStock
                                              ? "border-rose-400 bg-rose-50 text-rose-700"
                                              : "border-slate-300 bg-white text-slate-900"
                                          }`}
                                          title="Modify approved freeze quantity"
                                        />
                                      )}
                                    </div>
                                    {overStock && (
                                      <div className="text-[10.5px] font-medium text-rose-600">
                                        Exceeds live available stock ({it.liveAvailableStock}).
                                      </div>
                                    )}
                                    {dec.action === "REJECT" && (
                                      <input
                                        type="text"
                                        value={dec.rejectionReason}
                                        onChange={(e) =>
                                          setItemDecisions((prev) => ({
                                            ...prev,
                                            [it.id]: {
                                              ...dec,
                                              rejectionReason: e.target.value,
                                            },
                                          }))
                                        }
                                        placeholder="Rejection reason..."
                                        className="w-full px-2 py-1 rounded-md border border-slate-200 text-[11px]"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <StockFreezeStatusBadge status={it.status} />
                                      <span className="font-mono font-semibold text-slate-700">
                                        {it.approvedQty} approved
                                      </span>
                                    </div>
                                    {it.rejectionReason && (
                                      <div className="text-[10.5px] text-rose-600">
                                        {it.rejectionReason}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Duration & Admin Note (for pending items) */}
                {hasPending && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Reservation Duration
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { v: "24", label: "24 Hours" },
                          { v: "48", label: "48 Hours" },
                          { v: "72", label: "72 Hours" },
                          { v: "custom", label: "Custom" },
                        ].map((opt) => (
                          <button
                            key={opt.v}
                            type="button"
                            onClick={() => setDurationPreset(opt.v)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              durationPreset === opt.v
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                        {durationPreset === "custom" && (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={720}
                              value={customHours}
                              onChange={(e) => setCustomHours(e.target.value)}
                              className="w-16 px-2 py-1 rounded-md border border-slate-300 bg-white font-mono text-xs"
                            />
                            <span className="text-[11px] text-slate-500">hrs</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Admin Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={adminNote}
                        onChange={(e) => setAdminNote(e.target.value)}
                        placeholder="Optional note visible to salesman..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Manual Release Section */}
                {activeResvs.length > 0 && (
                  <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 flex-1">
                      <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        {activeResvs.length} Active Reservation(s) Holding Stock
                      </div>
                      <input
                        type="text"
                        value={releaseReason}
                        onChange={(e) => setReleaseReason(e.target.value)}
                        placeholder="Optional reason for manual release..."
                        className="w-full max-w-md px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRelease(activeRequest.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Release All Stock
                    </button>
                  </div>
                )}

                {/* Immutable Audit History Timeline */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    Reservation Audit History
                  </h3>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                    {activeRequest.logs.length === 0 ? (
                      <div className="p-3 text-slate-400">No log entries yet.</div>
                    ) : (
                      activeRequest.logs.map((log) => (
                        <div key={log.id} className="p-3 flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-800">
                              {log.action.replace(/_/g, " ")}
                              {log.actorName && (
                                <span className="font-normal text-slate-500">
                                  {" "}· by {log.actorName}
                                </span>
                              )}
                            </div>
                            {log.reason && (
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {log.reason}
                              </div>
                            )}
                            {log.previousReserved !== null &&
                              log.previousReserved !== undefined && (
                                <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                                  Reserved: {log.previousReserved} → {log.newReserved} · Available: {log.availableAfter}
                                </div>
                              )}
                          </div>
                          <div className="text-[10.5px] text-slate-400 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveRequest(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                {hasPending && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitReview}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? "Processing..."
                      : `Confirm Review (${resolvedDurationHours}h)`}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
