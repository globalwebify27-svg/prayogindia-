"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  LogOut,
  RefreshCw,
  Receipt,
  BadgePercent,
  FileText,
  Plus,
  ShoppingBag,
  Clock,
  CheckCircle2,
  Eye,
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  Store,
  Search,
  Printer,
  Lock,
} from "lucide-react";
import { type StaffSessionUser } from "@/lib/staffAuth";
import { B2BQueryForm } from "@/components/b2b/B2BQueryForm";
import { RequestStockFreezeModal } from "@/components/b2b/RequestStockFreezeModal";
import { openPrintableQuotationPdf } from "@/lib/printQuotationPdf";
import type { DiscountApprovalItemSnapshot } from "@/lib/discountGuard";

interface OrderRow {
  id: string;
  orderNumber: string;
  invoiceNo?: string | null;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: string;
  totalAmount?: number;
  status?: string;
  createdAt?: string;
}

interface ApprovalRow {
  id: string;
  salesChannel: string;
  customerName: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "USED" | "EXPIRED";
  adminNote?: string | null;
  itemsJson: DiscountApprovalItemSnapshot[];
  createdAt: string;
}

interface QuotationRow {
  id: string;
  quoteNumber: string;
  institutionType: string;
  companyName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  gstin?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  status: string;
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  notes?: string | null;
  adminNotes?: string | null;
  createdAt: string;
  validUntil: string;
  items: Array<{
    productName: string;
    productSku: string;
    quantity: number;
    unitPrice: number;
    discountPct: number;
    total: number;
  }>;
  proformaInvoices?: Array<{ proformaNumber: string; status: string }>;
  invoices?: Array<{ invoiceNumber: string; status: string }>;
  order?: { orderNumber: string; status: string } | null;
}

const QUOTE_BADGE: Record<string, string> = {
  REQUESTED: "bg-amber-50 text-amber-800 border-amber-200",
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-blue-50 text-blue-700 border-blue-200",
  REVISED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ACCEPTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CONVERTED: "bg-emerald-100 text-emerald-800 border-emerald-300",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
};

function formatRoleLabel(role?: string): string {
  switch (String(role || "").toUpperCase()) {
    case "STORE_MANAGER":
      return "Store Manager";
    case "POS_CASHIER":
      return "Salesman (POS)";
    case "KIOSK_USER":
      return "Salesman (Kiosk)";
    case "SALES_EXECUTIVE":
      return "Sales Executive";
    case "SUPER_ADMIN":
      return "Super Admin";
    default:
      return "Store Staff";
  }
}

function formatQuoteStatus(status: string): string {
  if (status === "REQUESTED") return "New Enquiry";
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
}

function cleanNotes(raw?: string | null): string {
  return raw ? raw.replace(/\n?<!--ITEM_DESCS:[\s\S]*?-->/g, "").trim() : "";
}

export default function SalesmanProfilePage() {
  const params = useParams();
  const router = useRouter();
  const storeId = String(params?.storeId || "patna");

  const [staff, setStaff] = useState<StaffSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<"sales" | "approvals" | "b2b">("sales");
  const [salesScope, setSalesScope] = useState<"today" | "all">("today");
  const [b2bSearch, setB2bSearch] = useState("");
  const [selectedQuote, setSelectedQuote] = useState<QuotationRow | null>(null);
  const [freezeQuote, setFreezeQuote] = useState<QuotationRow | null>(null);
  const [showCreateB2B, setShowCreateB2B] = useState(false);

  // 1. Load authenticated salesman
  useEffect(() => {
    fetch("/api/staff/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.success && json?.user) {
          setStaff(json.user);
        } else {
          router.replace("/login-staff");
        }
      })
      .catch(() => router.replace("/login-staff"))
      .finally(() => setAuthLoading(false));
  }, [router]);

  // 2. Load strictly this salesman's sales, approvals & B2B queries
  const loadData = useCallback(async (currentStaff: StaffSessionUser) => {
    setDataLoading(true);
    try {
      const orderParams = new URLSearchParams({
        storeId,
        salesmanId: currentStaff.id,
        limit: "100",
      });
      const [ordersRes, approvalsRes, quotesRes] = await Promise.all([
        fetch(`/api/store/orders?${orderParams.toString()}`, { cache: "no-store" }).catch(() => null),
        fetch("/api/staff/discount-approvals", { cache: "no-store" }).catch(() => null),
        fetch("/api/admin/quotations?status=all&limit=100", { cache: "no-store" }).catch(() => null),
      ]);

      if (ordersRes?.ok) {
        const oJson = await ordersRes.json();
        const list = Array.isArray(oJson?.data?.items)
          ? oJson.data.items
          : Array.isArray(oJson?.data)
            ? oJson.data
            : [];
        setOrders(list);
      }

      if (approvalsRes?.ok) {
        const aJson = await approvalsRes.json();
        if (aJson?.success && Array.isArray(aJson.data)) {
          setApprovals(aJson.data);
        }
      }

      if (quotesRes?.ok) {
        const qJson = await quotesRes.json();
        if (qJson?.success && Array.isArray(qJson.data?.items)) {
          setQuotations(qJson.data.items);
        }
      }
    } finally {
      setDataLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    if (staff) void loadData(staff);
  }, [staff, loadData]);

  const handleLogout = async () => {
    try {
      await fetch("/api/staff/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login-staff");
    }
  };

  // Derived metrics (strictly for this salesman)
  const todayStr = new Date().toDateString();
  const todayOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.createdAt && new Date(o.createdAt).toDateString() === todayStr,
      ),
    [orders, todayStr],
  );
  const todayRevenue = useMemo(
    () => todayOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
    [todayOrders],
  );
  const totalRevenue = useMemo(
    () => orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
    [orders],
  );
  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === "PENDING").length,
    [approvals],
  );
  const filteredQuotes = useMemo(() => {
    const q = b2bSearch.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter(
      (item) =>
        item.quoteNumber.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        (item.customerName || "").toLowerCase().includes(q) ||
        (item.customerPhone || "").includes(q),
    );
  }, [quotations, b2bSearch]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!staff) return null;

  const displayedOrders = salesScope === "today" ? todayOrders : orders;
  const initials = (staff.name || "S").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-slate-900">
      {/* Top Profile Header */}
      <header className="sticky top-0 z-30 bg-[#0B1F4B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/walk-in/${storeId}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded-lg transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Store</span>
            </Link>
            <div className="h-5 w-px bg-white/20 hidden sm:block" />
            <div className="w-9 h-9 rounded-full bg-[#FFC20E] text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-white truncate">
                  {staff.name}
                </h1>
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              </div>
              <p className="text-[11px] text-blue-100/80 truncate flex items-center gap-1.5">
                <span>@{staff.username}</span>
                <span>·</span>
                <span>{formatRoleLabel(staff.role)}</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <Store className="w-3 h-3 text-[#FFC20E]" />
                  {staff.storeName || `${storeId.toUpperCase()} Branch`}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadData(staff)}
              disabled={dataLoading}
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="h-8 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* 4 KPI Cards (Strictly this salesman) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-xl border border-slate-200/90 p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Today&rsquo;s Sales
            </p>
            <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums mt-1">
              ₹{todayRevenue.toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {todayOrders.length} {todayOrders.length === 1 ? "order" : "orders"}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Total Sales
            </p>
            <p className="text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums mt-1">
              ₹{totalRevenue.toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {orders.length} {orders.length === 1 ? "order" : "orders"}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Pending Approvals
            </p>
            <p className="text-xl sm:text-2xl font-bold text-amber-600 tabular-nums mt-1">
              {pendingApprovals}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {approvals.length} total requests
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              My B2B Queries
            </p>
            <p className="text-xl sm:text-2xl font-bold text-[#2563EB] tabular-nums mt-1">
              {quotations.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {quotations.filter((q) => q.status === "CONVERTED").length} converted
            </p>
          </div>
        </div>

        {/* Tabbed Content Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs">
          {/* Underline Tabs */}
          <div className="px-4 sm:px-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setActiveTab("sales")}
                className={`inline-flex items-center gap-2 py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === "sales"
                    ? "border-[#2563EB] text-[#2563EB]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Receipt className="w-4 h-4" />
                <span>Sales</span>
                <span className="text-[10.5px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">
                  {orders.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("approvals")}
                className={`inline-flex items-center gap-2 py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === "approvals"
                    ? "border-[#2563EB] text-[#2563EB]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <BadgePercent className="w-4 h-4" />
                <span>Approvals</span>
                {pendingApprovals > 0 && (
                  <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 tabular-nums">
                    {pendingApprovals}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("b2b")}
                className={`inline-flex items-center gap-2 py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === "b2b"
                    ? "border-[#2563EB] text-[#2563EB]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>B2B Queries</span>
                <span className="text-[10.5px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 tabular-nums">
                  {quotations.length}
                </span>
              </button>
            </div>

            {activeTab === "sales" && (
              <div className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg my-2">
                <button
                  type="button"
                  onClick={() => setSalesScope("today")}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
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
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    salesScope === "all"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  All
                </button>
              </div>
            )}

            {activeTab === "b2b" && (
              <div className="flex items-center gap-2 my-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={b2bSearch}
                    onChange={(e) => setB2bSearch(e.target.value)}
                    placeholder="Search quote or company..."
                    className="h-8 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#003E7E]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateB2B(true)}
                  className="h-8 px-3 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New B2B Query</span>
                </button>
              </div>
            )}
          </div>

          {/* ── Tab 1: Sales ── */}
          {activeTab === "sales" && (
            displayedOrders.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {salesScope === "today" ? "No sales today yet" : "No sales recorded yet"}
                </p>
                <p className="text-xs text-slate-500">
                  {salesScope === "today" && orders.length > 0
                    ? `${orders.length} earlier orders found. Switch to "All" to view full history.`
                    : "Orders completed under your login will appear here."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-500 font-semibold">
                    <tr>
                      <th className="py-3 px-4">Order #</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {o.orderNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {o.customerName || "Walk-in Customer"}
                          </div>
                          {o.customerPhone && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {o.customerPhone}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 uppercase font-mono text-slate-600">
                          {o.paymentMethod || "—"}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {o.status || "COMPLETED"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                          ₹{Number(o.totalAmount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {o.createdAt
                            ? new Date(o.createdAt).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* ── Tab 2: Approvals ── */}
          {activeTab === "approvals" && (
            approvals.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  No discount approval requests
                </p>
                <p className="text-xs text-slate-500">
                  Below-floor discount requests you submit will appear here with live status.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {approvals.map((req) => {
                  const badgeCls =
                    req.status === "APPROVED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : req.status === "REJECTED"
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : req.status === "USED"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-amber-50 text-amber-800 border-amber-200";
                  return (
                    <div key={req.id} className="p-4 sm:px-6 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          #{req.id.slice(-6).toUpperCase()}
                        </span>
                        <span
                          className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${badgeCls}`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {(Array.isArray(req.itemsJson) ? req.itemsJson : []).map((it, i) => (
                          <div key={i} className="flex justify-between gap-3 text-slate-700">
                            <span className="font-medium">
                              {it.productName} ×{it.quantity}
                            </span>
                            <span className="font-mono font-semibold text-rose-700">
                              ₹{Number(it.requestedUnitPrice).toLocaleString("en-IN")} ({it.discountPct}%)
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="text-slate-500">
                        <strong className="text-slate-700">Reason:</strong> {req.reason}
                      </p>
                      {req.adminNote && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700">
                          <strong>Admin Note:</strong> {req.adminNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* ── Tab 3: My B2B Queries ── */}
          {activeTab === "b2b" && (
            filteredQuotes.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  No B2B queries found
                </p>
                <p className="text-xs text-slate-500">
                  Click &ldquo;New B2B Query&rdquo; to submit an institutional enquiry. It goes straight to your Store Manager and Super Admin.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-500 font-semibold">
                    <tr>
                      <th className="py-3 px-4">Quote #</th>
                      <th className="py-3 px-4">Company &amp; Contact</th>
                      <th className="py-3 px-4">Items</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredQuotes.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {q.quoteNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {q.companyName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {q.customerName ? `${q.customerName} · ` : ""}
                            {q.customerPhone}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {q.items?.length || 0} {q.items?.length === 1 ? "item" : "items"}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              QUOTE_BADGE[q.status] ||
                              "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {formatQuoteStatus(q.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          ₹{Number(q.grandTotal || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {new Date(q.createdAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedQuote(q)}
                            className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </main>

      {/* B2B Query Detail Modal */}
      {selectedQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
          onClick={() => setSelectedQuote(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 font-mono">
                  {selectedQuote.quoteNumber}
                </h2>
                <span
                  className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    QUOTE_BADGE[selectedQuote.status] ||
                    "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {formatQuoteStatus(selectedQuote.status)}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedQuote.status !== "CONVERTED" &&
                  selectedQuote.status !== "CANCELLED" && (
                    <button
                      type="button"
                      onClick={() => setFreezeQuote(selectedQuote)}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Request Stock Freeze</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => openPrintableQuotationPdf(selectedQuote)}
                  className="h-8 px-3 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQuote(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                <div className="space-y-1">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {selectedQuote.companyName}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-slate-700">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {selectedQuote.customerPhone}
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {selectedQuote.customerEmail}
                  </div>
                  {(selectedQuote.shippingAddress || selectedQuote.billingAddress) && (
                    <div className="flex items-start gap-1.5 text-slate-600">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>
                        {selectedQuote.shippingAddress || selectedQuote.billingAddress}
                      </span>
                    </div>
                  )}
                </div>
                <div className="space-y-1 sm:text-right">
                  {selectedQuote.proformaInvoices?.[0] && (
                    <div>
                      PI: <strong className="font-mono">{selectedQuote.proformaInvoices[0].proformaNumber}</strong> ({selectedQuote.proformaInvoices[0].status})
                    </div>
                  )}
                  {selectedQuote.invoices?.[0] && (
                    <div>
                      Invoice: <strong className="font-mono">{selectedQuote.invoices[0].invoiceNumber}</strong> ({selectedQuote.invoices[0].status})
                    </div>
                  )}
                  {selectedQuote.order && (
                    <div className="text-emerald-700 font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Order #{selectedQuote.order.orderNumber}
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-center">Qty</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedQuote.items?.map((it, i) => (
                      <tr key={i}>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {it.productName}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          ₹{Number(it.unitPrice || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 px-3 text-center font-mono">
                          {it.quantity}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                          ₹{Number(it.total || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {cleanNotes(selectedQuote.notes) && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 text-slate-700">
                  <strong>Notes:</strong> {cleanNotes(selectedQuote.notes)}
                </div>
              )}
              {selectedQuote.adminNotes && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-blue-900">
                  <strong>Manager / Admin Update:</strong> {selectedQuote.adminNotes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create B2B Query Modal */}
      {showCreateB2B && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
          onClick={() => setShowCreateB2B(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  New Quotation
                </h2>
                <p className="text-xs text-slate-500">
                  Enter client details, line items, and commercial terms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateB2B(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
            <B2BQueryForm
              storeId={storeId}
              storeName={staff.storeName || undefined}
              submitLabel="Save Quotation Draft"
              onSuccess={() => {
                setShowCreateB2B(false);
                void loadData(staff);
              }}
              onCancel={() => setShowCreateB2B(false)}
            />
          </div>
        </div>
      )}

      {freezeQuote && (
        <RequestStockFreezeModal
          quotation={{
            id: freezeQuote.id,
            quoteNumber: freezeQuote.quoteNumber,
            companyName: freezeQuote.companyName,
            storeId:
              (freezeQuote as unknown as { storeId?: string }).storeId ||
              staff.storeId ||
              storeId,
            items: (freezeQuote.items || []).map((it) => ({
              id: (it as unknown as { id?: string }).id,
              productId: (it as unknown as { productId?: string | null }).productId,
              productName: it.productName,
              productSku: it.productSku,
              quantity: it.quantity,
            })),
          }}
          onClose={() => setFreezeQuote(null)}
          onSubmitted={() => {
            void loadData(staff);
          }}
        />
      )}
    </div>
  );
}
