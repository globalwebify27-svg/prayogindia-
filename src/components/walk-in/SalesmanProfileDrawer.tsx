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
} from "lucide-react";
import { type BillOrder } from "@/components/invoice/ProfessionalBillModal";
import { type StaffSessionUser } from "@/lib/staffAuth";

interface SalesmanProfileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffUser: StaffSessionUser | null;
  storeName: string;
  storeId: string;
  onLogout: () => void;
  onViewInvoice: (order: BillOrder) => void;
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
}) => {
  const [orders, setOrders] = useState<SalesOrderRow[]>([]);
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
        const res = await fetch(`/api/store/orders?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data?.success) {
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

      <aside className="relative z-10 w-full max-w-md bg-slate-50 h-full shadow-2xl border-l border-slate-200 flex flex-col animate-in slide-in-from-right duration-200">
        {/* Top Navy Profile Header */}
        <div className="bg-gradient-to-r from-[#031536] via-[#071F4D] to-[#0A2558] text-white p-5 space-y-4 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#FFC20E] text-slate-950 font-black text-base flex items-center justify-center shrink-0 shadow-md">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-extrabold !text-white truncate">
                    {staffUser?.name || "Store Salesman"}
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                    Active
                  </span>
                </div>
                <p className="text-xs text-blue-200 truncate">
                  @{staffUser?.username || "staff"} • {formatRoleLabel(staffUser?.role)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile drawer"
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Store Info & Logout Button */}
          <div className="flex items-center justify-between gap-2 bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-blue-100">
              <Store className="w-3.5 h-3.5 text-[#FFC20E] shrink-0" />
              <span className="truncate font-semibold">{storeName}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 gap-3 p-4 bg-white border-b border-slate-200 shrink-0">
          <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Today&apos;s Sales</span>
              <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-1 text-lg font-black text-[#0B0F6B] tabular-nums">
              ₹{todayRevenue.toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              {todayOrders.length} {todayOrders.length === 1 ? "order" : "orders"} today
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Total Sales</span>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="mt-1 text-lg font-black text-emerald-800 tabular-nums">
              ₹{totalRevenue.toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              {orders.length} {orders.length === 1 ? "order" : "orders"} recorded
            </div>
          </div>
        </div>

        {/* Account Details Strip */}
        {staffUser && (
          <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-600 shrink-0">
            <span className="flex items-center gap-1.5 font-semibold truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span>ID: {staffUser.deviceId || staffUser.storeCode || storeId.toUpperCase()}</span>
            </span>
            {staffUser.email && (
              <span className="truncate ml-2 text-slate-500">{staffUser.email}</span>
            )}
          </div>
        )}

        {/* Sales History Section Header */}
        <div className="px-4 pt-4 pb-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
            <Receipt className="w-4 h-4 text-[#2563EB]" />
            <span>My Sales History</span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
            className="text-xs font-bold text-[#2563EB] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Sales History List */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-2.5">
          {loading && orders.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="font-semibold">Loading your sales history...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700 font-semibold">
              {error}
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-700">No sales recorded yet</p>
              <p className="text-[11px] text-slate-500">
                Orders completed under your login will appear here with GST invoices.
              </p>
            </div>
          ) : (
            orders.map((order) => (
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
