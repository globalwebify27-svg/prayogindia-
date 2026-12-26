"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  ShieldAlert,
  AlertCircle,
  Clock,
} from "lucide-react";
import type { DiscountApprovalItemSnapshot } from "@/lib/discountGuard";

interface ApprovalRequestRow {
  id: string;
  salesChannel: string;
  customerName: string;
  customerPhone: string;
  itemsJson: DiscountApprovalItemSnapshot[];
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "USED";
  adminNote?: string | null;
  orderId?: string | null;
  expiresAt: string;
  createdAt: string;
  reviewedAt?: string | null;
  staffUser: {
    id: string;
    name: string;
    username: string;
    role: string;
    store?: { id: string; code: string; name: string } | null;
  };
  reviewedBy?: { id: string; name: string; role: string } | null;
}

const STATUS_TABS = ["PENDING", "APPROVED", "REJECTED", "USED", "ALL"] as const;

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  USED: "bg-blue-50 text-blue-700 border-blue-200",
  EXPIRED: "bg-slate-100 text-slate-600 border-slate-200",
};

export default function AdminDiscountApprovalsPage() {
  const [requests, setRequests] = useState<ApprovalRequestRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/discount-approvals?status=${encodeURIComponent(statusFilter)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(
          json.message ||
            "Only SUPER_ADMIN can view and approve discount requests.",
        );
        setRequests([]);
        return;
      }
      setRequests(Array.isArray(json.data) ? json.data : []);
      setPendingCount(Number(json.pendingCount || 0));
    } catch {
      setErrorMsg("Network error loading discount approval requests.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleAction = async (id: string, action: "APPROVE" | "REJECT") => {
    setProcessingId(id);
    try {
      const res = await fetch(`/api/admin/discount-approvals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          adminNote: noteById[id] || "",
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setToast({
          type: "success",
          message: json.message || `Request ${action.toLowerCase()}d.`,
        });
        void loadRequests();
      } else {
        setToast({
          type: "error",
          message: json.message || "Failed to update request.",
        });
      }
    } catch {
      setToast({ type: "error", message: "Network error updating request." });
    } finally {
      setProcessingId(null);
      setTimeout(() => setToast(null), 3500);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Discount Approvals</span>
            {pendingCount > 0 && (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                {pendingCount} pending
              </span>
            )}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Super Admin review for below-floor negotiation discounts requested by salesmen.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {toast && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto bg-white p-1.5 rounded-2xl border border-slate-200">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              statusFilter === tab
                ? "bg-[#0A0A5C] text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {tab === "ALL" ? "All Requests" : tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-14 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading discount approval requests...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 flex items-center gap-3 text-rose-700 text-sm">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : requests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-14 text-center text-slate-500 text-sm">
          No {statusFilter === "ALL" ? "" : statusFilter.toLowerCase()} discount approval requests found.
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => {
            const items = Array.isArray(req.itemsJson) ? req.itemsJson : [];
            const totalProfit = items.reduce(
              (sum, it) => sum + Number(it.estimatedLineProfit || 0),
              0,
            );
            const isPending = req.status === "PENDING";

            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3 bg-slate-50/60">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {req.staffUser?.name || "Salesman"}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({req.staffUser?.store?.name || "All Stores"})
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
                        {req.salesChannel.replace("_", " ")}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          STATUS_BADGE[req.status] || STATUS_BADGE.PENDING
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Customer: <strong className="text-slate-800">{req.customerName}</strong>
                      {req.customerPhone ? ` · ${req.customerPhone}` : ""}
                      {" · "}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(req.createdAt).toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">
                      Estimated Order Profit
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        totalProfit < 0
                          ? "text-rose-600"
                          : totalProfit === 0
                            ? "text-slate-600"
                            : "text-emerald-600"
                      }`}
                    >
                      ₹{totalProfit.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                {/* Items table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                        <th className="py-2.5 px-5">Product</th>
                        <th className="py-2.5 px-3 text-center">Qty</th>
                        <th className="py-2.5 px-3 text-right">Purchase</th>
                        <th className="py-2.5 px-3 text-right">List</th>
                        <th className="py-2.5 px-3 text-right">Floor</th>
                        <th className="py-2.5 px-3 text-right">Disc %</th>
                        <th className="py-2.5 px-3 text-right">Requested</th>
                        <th className="py-2.5 px-5 text-right">Line Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((it, idx) => (
                        <tr key={`${it.productId}-${idx}`}>
                          <td className="py-2.5 px-5 font-medium text-slate-900">
                            {it.productName}
                            <div className="text-[10px] text-slate-400 font-mono">
                              {it.productSku}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold">
                            {it.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">
                            ₹{Number(it.purchasePrice || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">
                            ₹{Number(it.originalUnitPrice || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-amber-700">
                            ₹{Number(it.minSellingPrice || 0).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-rose-600">
                            {it.discountPct}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                            ₹{Number(it.requestedUnitPrice || 0).toLocaleString("en-IN")}
                          </td>
                          <td
                            className={`py-2.5 px-5 text-right font-bold ${
                              it.estimatedLineProfit < 0
                                ? "text-rose-600"
                                : "text-emerald-600"
                            }`}
                          >
                            ₹{Number(it.estimatedLineProfit || 0).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Reason & Actions */}
                <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/40 space-y-3">
                  <div className="text-xs text-slate-700">
                    <span className="font-bold text-slate-900">
                      Salesman Reason:{" "}
                    </span>
                    {req.reason}
                  </div>

                  {isPending ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        placeholder="Optional Super Admin note..."
                        value={noteById[req.id] || ""}
                        onChange={(e) =>
                          setNoteById((p) => ({
                            ...p,
                            [req.id]: e.target.value,
                          }))
                        }
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-[#005CA9]"
                      />
                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => void handleAction(req.id, "REJECT")}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => void handleAction(req.id, "APPROVE")}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {processingId === req.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Approve Discount</span>
                      </button>
                    </div>
                  ) : (
                    req.adminNote && (
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          Super Admin Note:{" "}
                        </span>
                        {req.adminNote}
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
