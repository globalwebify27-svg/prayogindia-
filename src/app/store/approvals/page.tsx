"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  Lock,
  AlertCircle,
  BadgePercent,
} from "lucide-react";
import type { DiscountApprovalItemSnapshot } from "@/lib/discountGuard";

interface StoreApprovalRow {
  id: string;
  salesChannel: string;
  customerName: string;
  customerPhone: string;
  itemsJson: DiscountApprovalItemSnapshot[];
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "USED";
  adminNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  staffUser?: {
    id: string;
    name: string;
    username: string;
    role: string;
    store?: { id: string; code: string; name: string } | null;
  };
  reviewedBy?: { id: string; name: string; role: string } | null;
}

const STATUS_TABS = ["PENDING", "APPROVED", "REJECTED", "USED", "ALL"] as const;

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  USED: "bg-blue-50 text-blue-700 border-blue-200",
  EXPIRED: "bg-slate-100 text-slate-600 border-slate-200",
};

export default function StoreDiscountApprovalsPage() {
  const [storeCode, setStoreCode] = useState("PATNA");
  const [viewerRole, setViewerRole] = useState<string>("");
  const [requests, setRequests] = useState<StoreApprovalRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("PENDING");
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const loadApprovals = useCallback(async (targetStore?: string) => {
    setLoading(true);
    try {
      const code = (targetStore || storeCode || "PATNA").toUpperCase();
      const res = await fetch(
        `/api/staff/discount-approvals?scope=store&storeId=${encodeURIComponent(code)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (json.success) {
        setRequests(Array.isArray(json.data) ? json.data : []);
        if (json.role) setViewerRole(json.role);
      }
    } finally {
      setLoading(false);
    }
  }, [storeCode]);

  useEffect(() => {
    fetch("/api/staff/auth/me")
      .then((r) => r.json())
      .then((d) => {
        const assigned = (
          d.success && d.user?.storeCode ? d.user.storeCode : "PATNA"
        ).toUpperCase();
        setStoreCode(assigned);
        if (d.user?.role) setViewerRole(d.user.role);
        void loadApprovals(assigned);
      })
      .catch(() => void loadApprovals("PATNA"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSuperAdmin = viewerRole === "SUPER_ADMIN";

  const handleDecision = async (id: string, action: "APPROVE" | "REJECT") => {
    if (!isSuperAdmin) return;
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
        void loadApprovals(storeCode);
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

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;
  const filtered = requests.filter(
    (r) => statusFilter === "ALL" || r.status === statusFilter,
  );

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Discount Approvals
          </h1>
          <span className="text-[11px] font-semibold text-[#2563EB] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
            {storeCode}
          </span>
          {pendingCount > 0 && (
            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              {pendingCount} pending
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isSuperAdmin && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 px-2.5 py-1.5 rounded-xl">
              <Lock className="w-3 h-3" />
              Super Admin approves
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadApprovals(storeCode)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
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

      {/* Status Tabs */}
      <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto max-w-full">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              statusFilter === tab
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab === "ALL" ? "All" : tab}
          </button>
        ))}
      </div>

      {/* Requests List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-16 text-center text-xs text-slate-400">
          Loading {storeCode} discount approval requests...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-16 text-center space-y-1">
          <BadgePercent className="w-9 h-9 text-slate-300 mx-auto stroke-1" />
          <p className="text-sm font-semibold text-slate-700">No requests found</p>
          <p className="text-xs text-slate-400">
            No {statusFilter === "ALL" ? "" : statusFilter.toLowerCase() + " "}discount requests for {storeCode}.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => {
            const items = Array.isArray(req.itemsJson) ? req.itemsJson : [];
            const ref = req.id.slice(-6).toUpperCase();
            return (
              <div
                key={req.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-900">
                      #{ref}
                    </span>
                    <span
                      className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_STYLES[req.status] || STATUS_STYLES.PENDING}`}
                    >
                      {req.status}
                    </span>
                    <span className="text-slate-500">
                      by <strong className="text-slate-800">{req.staffUser?.name || "Salesman"}</strong>
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">
                      {req.customerName} ({req.salesChannel.replace(/_/g, " ")})
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(req.createdAt).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {/* Items table */}
                <div className="overflow-x-auto border border-slate-100 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[10px]">
                      <tr>
                        <th className="py-2 px-3">Product</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">List</th>
                        <th className="py-2 px-3 text-right">Floor</th>
                        <th className="py-2 px-3 text-right">Requested</th>
                        <th className="py-2 px-3 text-right">Est. Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium text-slate-800">
                            {it.productName}
                          </td>
                          <td className="py-2 px-3 text-right">{it.quantity}</td>
                          <td className="py-2 px-3 text-right text-slate-500">
                            ₹{Number(it.originalUnitPrice).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2 px-3 text-right text-[#2563EB] font-semibold">
                            ₹{Number(it.minSellingPrice).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-rose-700">
                            ₹{Number(it.requestedUnitPrice).toLocaleString("en-IN")} ({it.discountPct}%)
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold ${
                              it.estimatedLineProfit >= 0
                                ? "text-emerald-700"
                                : "text-rose-600"
                            }`}
                          >
                            ₹{Number(it.estimatedLineProfit).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Reason + Decision */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs">
                  <div className="text-slate-600">
                    <span className="font-semibold text-slate-800">Reason:</span>{" "}
                    {req.reason}
                    {req.adminNote && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <span className="font-semibold">Admin Note:</span> {req.adminNote}
                      </div>
                    )}
                  </div>

                  {isSuperAdmin && req.status === "PENDING" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Optional note..."
                        value={noteById[req.id] || ""}
                        onChange={(e) =>
                          setNoteById((p) => ({ ...p, [req.id]: e.target.value }))
                        }
                        className="w-40 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[#2563EB]"
                      />
                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => void handleDecision(req.id, "APPROVE")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => void handleDecision(req.id, "REJECT")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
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
