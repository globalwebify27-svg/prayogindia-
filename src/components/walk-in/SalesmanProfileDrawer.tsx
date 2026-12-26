"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  User,
  LogOut,
  Receipt,
  RefreshCw,
  Store,
  TrendingUp,
  ShoppingBag,
  FileText,
  Clock,
  ShieldCheck,
  BadgePercent,
} from "lucide-react";
import { type BillOrder } from "@/components/invoice/ProfessionalBillModal";
import { type StaffSessionUser } from "@/lib/staffAuth";
import type { DiscountApprovalItemSnapshot } from "@/lib/discountGuard";

interface ApprovalRequestRow {
  id: string;
  salesChannel: string;
  customerName: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "USED" | "EXPIRED";
  adminNote?: string | null;
  itemsJson: DiscountApprovalItemSnapshot[];
  createdAt: string;
}

interface SalesmanProfileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffUser: StaffSessionUser | null;
  storeName: string;
  storeId: string;
  onLogout: () => void;
  onViewInvoice: (order: BillOrder) => void;
  onProceedWithApproval?: (approval: {
    id: string;
    salesChannel: string;
    customerName: string;
    items: DiscountApprovalItemSnapshot[];
  }) => void;
}

type SalesOrderRow = BillOrder & {
  id: string;
  orderNumber: string;
  invoiceNo?: string | null;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: string;
  totalAmount?: number;
  status?: string;
  createdAt?: string;
};

function formatRoleLabel(role?: string): string {
  switch (String(role || "").toUpperCase()) {
    case "STORE_MANAGER":
      return "Store Manager";
    case "POS_CASHIER":
      return "Salesman (POS)";
    case "KIOSK_USER":
      return "Salesman (Kiosk)";
    case "SUPER_ADMIN":
      return "Super Admin";
    case "REGIONAL_MANAGER":
      return "Regional Manager";
    default:
      return "Store Staff";
  }
}

export const SalesmanProfileDrawer: React.FC<SalesmanProfileDrawerProps> = ({
  isOpen,
  onClose,
  staffUser,
  storeName,
  storeId,
  onLogout,
  onViewInvoice,
  onProceedWithApproval,
}) => {
  const [orders, setOrders] = useState<SalesOrderRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestRow[]>([]);
  const [activeTab, setActiveTab] = useState<"sales" | "approvals">("sales");
  const [salesScope, setSalesScope] = useState<"today" | "all">("today");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const staffId = staffUser?.id;

  useEffect(() => {
    if (!isOpen || !staffId) return;
    let active = true;

    const loadHistory = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          storeId,
          salesmanId: staffId,
          limit: "50",
        });
        const [ordersRes, approvalsRes] = await Promise.all([
          fetch(`/api/store/orders?${params.toString()}`, {
            cache: "no-store",
          }),
          fetch("/api/staff/discount-approvals", { cache: "no-store" }).catch(
            () => null,
          ),
        ]);
        const data = await ordersRes.json();
        if (!active) return;
        if (!ordersRes.ok || !data?.success) {
          setError(data?.error || "Could not load sales history.");
          setOrders([]);
        } else {
          const items = Array.isArray(data.data?.items)
            ? data.data.items
            : Array.isArray(data.data)
              ? data.data
              : [];
          setOrders(items);
        }
        if (approvalsRes && approvalsRes.ok) {
          const appJson = await approvalsRes.json();
          if (active && appJson?.success && Array.isArray(appJson.data)) {
            setApprovals(appJson.data);
          }
        }
      } catch {
        if (active) setError("Network error loading sales history.");
      } finally {
        if (active) setLoading(false);
      }
    };

    const timer = setTimeout(() => {
      void loadHistory();
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, staffId, storeId, refreshTick]);

  if (!isOpen) return null;

  const totalRevenue = orders.reduce(
    (sum, o) => sum + Number(o.totalAmount || 0),
    0,
  );

  const todayKey = new Date().toDateString();
  const todayOrders = orders.filter(
    (o) => o.createdAt && new Date(o.createdAt).toDateString() === todayKey,
  );
  const todayRevenue = todayOrders.reduce(
    (sum, o) => sum + Number(o.totalAmount || 0),
    0,
  );

  const initials = (staffUser?.name || staffUser?.username || "S")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
        onClick={onClose}
      />

      <aside className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200/80 flex flex-col animate-in slide-in-from-right duration-200">
        {/* Clean Header */}
        <div className="bg-[#0B1736] text-white px-5 pt-5 pb-4 shrink-0 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[#FFC20E] text-slate-950 font-bold text-sm flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold !text-white truncate">
                    {staffUser?.name || "Store Salesman"}
                  </h2>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Active" />
                </div>
                <p className="text-[11.5px] text-slate-300 truncate">
                  @{staffUser?.username || "staff"} · {formatRoleLabel(staffUser?.role)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile drawer"
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/10 text-xs">
            <div className="flex items-center gap-1.5 min-w-0 text-slate-300">
              <Store className="w-3.5 h-3.5 text-[#FFC20E] shrink-0" />
              <span className="truncate font-medium">{storeName}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-rose-300 hover:text-white hover:bg-rose-500/80 font-semibold text-[11px] px-2.5 py-1 rounded-lg border border-rose-400/30 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-3 h-3" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Clean Split KPI Strip */}
        <div className="grid grid-cols-2 divide-x divide-slate-100 bg-white border-b border-slate-100 shrink-0">
          <div className="px-5 py-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Today&apos;s Sales
            </div>
            <div className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
              ₹{todayRevenue.toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] text-slate-500">
              {todayOrders.length} {todayOrders.length === 1 ? "order" : "orders"}
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Total Sales
            </div>
            <div className="mt-0.5 text-xl font-bold text-emerald-600 tabular-nums">
              ₹{totalRevenue.toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] text-slate-500">
              {orders.length} {orders.length === 1 ? "order" : "orders"}
            </div>
          </div>
        </div>

        {/* Underline Tabs */}
        <div className="px-5 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab("sales")}
              className={`inline-flex items-center gap-1.5 py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === "sales"
                  ? "border-[#2563EB] text-[#2563EB]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Sales</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("approvals")}
              className={`inline-flex items-center gap-1.5 py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === "approvals"
                  ? "border-[#2563EB] text-[#2563EB]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <BadgePercent className="w-3.5 h-3.5" />
              <span>Approvals</span>
              {approvals.filter((a) => a.status === "PENDING").length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  {approvals.filter((a) => a.status === "PENDING").length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            title="Refresh"
            aria-label="Refresh"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Sub-filter for Sales tab: Today (default) vs All */}
        {activeTab === "sales" && (
          <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between text-[11px] shrink-0">
            <span className="font-medium text-slate-500">
              {salesScope === "today"
                ? `Today · ${todayOrders.length} ${todayOrders.length === 1 ? "order" : "orders"}`
                : `All time · ${orders.length} ${orders.length === 1 ? "order" : "orders"}`}
            </span>
            <div className="inline-flex items-center gap-0.5 bg-slate-200/60 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setSalesScope("today")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  salesScope === "today"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSalesScope("all")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  salesScope === "all"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                All
              </button>
            </div>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/60 space-y-2.5">
          {activeTab === "approvals" ? (
            approvals.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-1.5">
                <BadgePercent className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">
                  No discount requests yet
                </p>
                <p className="text-[11px] text-slate-500">
                  Below-floor approval requests you submit will appear here with live Admin status.
                </p>
              </div>
            ) : (
              approvals.map((req) => {
                const items = Array.isArray(req.itemsJson) ? req.itemsJson : [];
                const ref = req.id.slice(-6).toUpperCase();
                const badgeClass =
                  req.status === "APPROVED"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : req.status === "REJECTED"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : req.status === "USED"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-amber-50 text-amber-800 border-amber-200";
                return (
                  <div
                    key={req.id}
                    className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-2 shadow-2xs text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        #{ref}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeClass}`}
                      >
                        {req.status}
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px]">
                      {items.map((it, idx) => (
                        <div key={idx} className="flex justify-between gap-2 text-slate-700">
                          <span className="truncate font-medium">
                            {it.productName} ×{it.quantity}
                          </span>
                          <span className="font-bold text-rose-700 shrink-0 tabular-nums">
                            ₹{Number(it.requestedUnitPrice).toLocaleString("en-IN")} ({it.discountPct}%)
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">Reason:</span> {req.reason}
                    </div>

                    {req.adminNote && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700">
                        <span className="font-semibold">Admin Note:</span> {req.adminNote}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[10.5px] text-slate-400">
                      <span>
                        {new Date(req.createdAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="font-medium text-slate-500">
                        {req.status === "PENDING"
                          ? "Awaiting Super Admin"
                          : req.status === "APPROVED"
                            ? "Ready for checkout"
                            : req.status === "USED"
                              ? "Applied to order"
                              : req.status === "REJECTED"
                                ? "Denied"
                                : req.status}
                      </span>
                    </div>

                    {req.status === "APPROVED" && onProceedWithApproval && (
                      <button
                        type="button"
                        onClick={() =>
                          onProceedWithApproval({
                            id: req.id,
                            salesChannel: req.salesChannel,
                            customerName: req.customerName,
                            items,
                          })
                        }
                        className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        Proceed to Checkout →
                      </button>
                    )}
                  </div>
                );
              })
            )
          ) : loading && orders.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="font-semibold">Loading your sales history...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700 font-semibold">
              {error}
            </div>
          ) : (salesScope === "today" ? todayOrders : orders).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-700">
                {salesScope === "today" ? "No sales today yet" : "No sales recorded yet"}
              </p>
              <p className="text-[11px] text-slate-500">
                {salesScope === "today" && orders.length > 0
                  ? `${orders.length} earlier orders found. Tap "All" to view history.`
                  : "Orders completed under your login will appear here with GST invoices."}
              </p>
            </div>
          ) : (
            (salesScope === "today" ? todayOrders : orders).map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-2 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {order.orderNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <User className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {order.customerName || "Walk-in Customer"}
                        {order.customerPhone ? ` • ${order.customerPhone}` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-[#0B0F6B] tabular-nums">
                      ₹{Number(order.totalAmount || 0).toLocaleString("en-IN")}
                    </div>
                    <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {order.paymentMethod || "CASH"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                  <span className="text-slate-400">
                    {order.createdAt
                      ? new Date(order.createdAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "Just now"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onViewInvoice(order)}
                    className="text-[#2563EB] hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Invoice</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
