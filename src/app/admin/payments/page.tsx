"use client";

import React, { useState, useEffect } from "react";
import { DEFAULT_COMPANY_BANK_DETAILS } from "@/data/bankDetails";
import {
  Landmark,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Copy,
  Check,
  Eye,
  RefreshCw,
  Building2,
  ShieldCheck,
  X,
  ExternalLink,
  Calendar,
} from "lucide-react";

export interface PaymentItem {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  method: string;
  status:
    | "PENDING"
    | "PENDING_VERIFICATION"
    | "VERIFIED"
    | "PAID"
    | "REJECTED"
    | "FAILED";
  utrNumber?: string | null;
  transactionDate?: string | null;
  submittedAt?: string | null;
  verifiedAt?: string | null;
  verifiedByStaffName?: string | null;
  customerRemarks?: string | null;
  rejectionReason?: string | null;
  adminRemarks?: string | null;
  proofUrl?: string | null;
  createdAt: string;
  order?: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    subtotal: number;
    gstAmount: number;
    discountAmount: number;
    status: string;
    paymentStatus: string;
    shippingAddress: string;
    user?: {
      id: string;
      name: string;
      email: string;
      phone: string;
      companyName?: string | null;
      gstin?: string | null;
      customerType?: string;
    };
    items?: Array<{
      id?: string;
      productName: string;
      productSku?: string;
      quantity: number;
      price: number;
    }>;
    invoice?: {
      id: string;
      invoiceNumber: string;
    } | null;
  };
}

export default function AdminPaymentVerificationPage() {
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const hasLoadedOnceRef = React.useRef(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState<
    "all" | "website" | "mobile_app" | "physical_store"
  >("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [periodFilter, setPeriodFilter] = useState<
    "all" | "today" | "month" | "year" | "date" | "range"
  >("all");
  const [selectedYear, setSelectedYear] = useState(() =>
    String(new Date().getFullYear()),
  );
  const [selectedMonth, setSelectedMonth] = useState(() =>
    String(new Date().getMonth() + 1),
  );
  const [selectedDate, setSelectedDate] = useState(() =>
    new Date().toISOString().split("T")[0],
  );
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [copiedUtr, setCopiedUtr] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Dynamic summary statistics computed from database
  const [summary, setSummary] = useState({
    pendingVerificationCount: 0,
    pendingVerificationAmount: 0,
    verifiedWireCount: 0,
    verifiedWireAmount: 0,
    totalVerifiedAmount: 0,
    totalVerifiedCount: 0,
    rejectedCount: 0,
    revenueBreakdown: {
      totalRevenue: 0,
      totalOrders: 0,
      paidRevenue: 0,
      pendingRevenue: 0,
      byChannel: {
        website: { amount: 0, count: 0 },
        mobileApp: { amount: 0, count: 0 },
        physicalStore: { amount: 0, count: 0 },
      },
      byMethod: {
        cash: { amount: 0, count: 0 },
        upi: { amount: 0, count: 0 },
        neft: { amount: 0, count: 0 },
        cardOnline: { amount: 0, count: 0 },
      },
      revenueSeries: [] as Array<{
        label: string;
        amount: number;
        orders: number;
      }>,
    },
  });

  // Action Modals State
  const [selectedPayment, setSelectedPayment] = useState<PaymentItem | null>(
    null,
  );
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [adminRemarks, setAdminRemarks] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Verification Form State
  const [inputUtr, setInputUtr] = useState("");
  const [selectedBankAccount, setSelectedBankAccount] = useState(
    `${DEFAULT_COMPANY_BANK_DETAILS.bankName} - ${DEFAULT_COMPANY_BANK_DETAILS.accountNumber}`,
  );
  const [settlementDate, setSettlementDate] = useState(() =>
    new Date().toISOString().split("T")[0],
  );
  const [isAuditConfirmed, setIsAuditConfirmed] = useState(false);

  const openDetailsModal = (pay: PaymentItem) => {
    setSelectedPayment(pay);
    setIsDetailsModalOpen(true);
  };

  const closeDetailsModal = () => {
    setIsDetailsModalOpen(false);
    setSelectedPayment(null);
  };

  const openVerifyModal = (pay: PaymentItem) => {
    setSelectedPayment(pay);
    setIsDetailsModalOpen(false);
    setInputUtr(pay.utrNumber || "");
    setSelectedBankAccount(
      `${DEFAULT_COMPANY_BANK_DETAILS.bankName} - ${DEFAULT_COMPANY_BANK_DETAILS.accountNumber}`,
    );
    setSettlementDate(new Date().toISOString().split("T")[0]);
    setAdminRemarks("");
    setIsAuditConfirmed(false);
    setIsVerifyModalOpen(true);
  };

  const openRejectModal = (pay: PaymentItem) => {
    setSelectedPayment(pay);
    setIsDetailsModalOpen(false);
    setRejectionReason("");
    setAdminRemarks("");
    setIsRejectModalOpen(true);
  };

  const fetchPayments = React.useCallback(async () => {
    if (hasLoadedOnceRef.current) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        channel: channelFilter,
        method: methodFilter,
        search: searchQuery,
        period: periodFilter,
        page: String(currentPage),
        limit: String(pageSize),
      });
      if (periodFilter === "month") {
        params.set("year", selectedYear);
        params.set("month", selectedMonth);
      } else if (periodFilter === "year") {
        params.set("year", selectedYear);
      } else if (periodFilter === "date" && selectedDate) {
        params.set("date", selectedDate);
      } else if (periodFilter === "range") {
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);
      }

      const res = await fetch(`/api/admin/payments?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.data?.items) {
        setPayments(data.data.items);
        setTotalItems(data.data.total ?? data.data.items.length);
        setTotalPages(Math.max(1, data.data.totalPages ?? 1));
        if (data.data.summary) {
          setSummary(data.data.summary);
        }
      } else {
        setPayments([]);
        setTotalItems(0);
        setTotalPages(1);
      }
    } catch (err) {
      console.error("Failed to fetch payments:", err);
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [
    statusFilter,
    channelFilter,
    methodFilter,
    searchQuery,
    periodFilter,
    selectedYear,
    selectedMonth,
    selectedDate,
    fromDate,
    toDate,
    currentPage,
    pageSize,
  ]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void fetchPayments();
    });
    return () => cancelAnimationFrame(rafId);
  }, [fetchPayments]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchPayments();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedUtr(text);
    setTimeout(() => setCopiedUtr(null), 2000);
  };

  const handleApprovePayment = async () => {
    if (!selectedPayment) return;
    const cleanUtr = inputUtr.trim();
    if (!cleanUtr) {
      alert(
        "Please enter the Bank UTR / Transaction Reference number before approving.",
      );
      return;
    }
    if (!isAuditConfirmed) {
      alert(
        "Please certify fund settlement by ticking the audit confirmation checkbox.",
      );
      return;
    }

    setActionLoading(true);
    setFeedbackMessage(null);

    try {
      const res = await fetch(
        `/api/admin/payments/${selectedPayment.id}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            utrNumber: cleanUtr,
            bankAccount: selectedBankAccount,
            settlementDate: settlementDate,
            remarks: adminRemarks.trim(),
          }),
        },
      );
      const data = await res.json();

      if (data.success) {
        setFeedbackMessage({
          type: "success",
          text: `Payment for Order #${selectedPayment.order?.orderNumber} successfully verified & marked as PAID. Tax Invoice generated!`,
        });
        setIsVerifyModalOpen(false);
        setIsDetailsModalOpen(false);
        setSelectedPayment(null);
        setAdminRemarks("");
        setInputUtr("");
        setIsAuditConfirmed(false);
        fetchPayments();
      } else {
        setFeedbackMessage({
          type: "error",
          text: data.message || "Failed to verify payment.",
        });
      }
    } catch (err: unknown) {
      setFeedbackMessage({
        type: "error",
        text: (err instanceof Error ? err.message : String(err)) || "Network error",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectPayment = async () => {
    if (!selectedPayment) return;
    if (!rejectionReason.trim() || rejectionReason.trim().length < 5) {
      alert(
        "Please provide a specific rejection reason (minimum 5 characters).",
      );
      return;
    }
    setActionLoading(true);
    setFeedbackMessage(null);

    try {
      const res = await fetch(
        `/api/admin/payments/${selectedPayment.id}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rejectionReason: rejectionReason.trim(),
            adminRemarks: adminRemarks.trim(),
          }),
        },
      );
      const data = await res.json();

      if (data.success) {
        setFeedbackMessage({
          type: "success",
          text: `Payment marked as REJECTED. Customer has been notified.`,
        });
        setIsRejectModalOpen(false);
        setIsDetailsModalOpen(false);
        setSelectedPayment(null);
        setRejectionReason("");
        setAdminRemarks("");
        fetchPayments();
      } else {
        setFeedbackMessage({
          type: "error",
          text: data.message || "Failed to reject payment.",
        });
      }
    } catch (err: unknown) {
      setFeedbackMessage({
        type: "error",
        text: (err instanceof Error ? err.message : String(err)) || "Network error",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const getStatusBadge = (status: string, method?: string) => {
    if (method?.toLowerCase().includes("cod") && status === "PENDING") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
          <Clock className="w-3.5 h-3.5 text-slate-500" />
          COD (Pending Delivery)
        </span>
      );
    }
    switch (status) {
      case "PENDING_VERIFICATION":
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black bg-amber-50 text-amber-700 border border-amber-200">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            Pending Verification
          </span>
        );
      case "PAID":
      case "VERIFIED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Verified &amp; Paid
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
            {status}
          </span>
        );
    }
  };

  const getMethodBadge = (method: string) => {
    const isNeft = method?.toUpperCase().includes("NEFT");
    const isRtgs = method?.toUpperCase().includes("RTGS");
    const isWire = method?.toLowerCase().includes("bank");

    if (isNeft) {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-black tracking-wider uppercase bg-blue-50 text-blue-700 border border-blue-200">
          NEFT Wire
        </span>
      );
    }
    if (isRtgs) {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-black tracking-wider uppercase bg-purple-50 text-purple-700 border border-purple-200">
          RTGS Wire
        </span>
      );
    }
    if (isWire) {
      return (
        <span className="px-2 py-0.5 rounded text-[11px] font-black tracking-wider uppercase bg-indigo-50 text-indigo-700 border border-indigo-200">
          Bank Wire
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-slate-100 text-slate-600">
        {method || "Online"}
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 animate-in fade-in duration-300">
      {/* 1. Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/90 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Landmark className="w-8 h-8 text-[#005CA9]" />
            Payment Management &amp; Revenue
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Unified view of all store revenue and payments across Website,
            Mobile App, Physical Store, Cash, UPI, NEFT &amp; Cards.
          </p>
        </div>

        <button
          onClick={fetchPayments}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#005CA9]" : ""}`}
          />
          Refresh Feed
        </button>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div
          className={`p-4 rounded-xl text-xs font-bold flex items-center justify-between border ${
            feedbackMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          <span>{feedbackMessage.text}</span>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1.5 Unified Filter Bar (Channel, Payment Method & Period) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#005CA9]" /> Period:
            </span>
            {(
              [
                { id: "all", label: "All Time" },
                { id: "today", label: "Today" },
                { id: "month", label: "Month-wise" },
                { id: "year", label: "Year-wise" },
                { id: "date", label: "Date-wise" },
                { id: "range", label: "Custom Range" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                setPeriodFilter(mode.id);
                setCurrentPage(1);
              }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  periodFilter === mode.id
                    ? "bg-[#005CA9] border-[#005CA9] text-white"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={channelFilter}
              onChange={(e) => {
                setChannelFilter(
                  e.target.value as
                    | "all"
                    | "website"
                    | "mobile_app"
                    | "physical_store",
                );
                setCurrentPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 cursor-pointer"
            >
              <option value="all">All Channels (Web, App, Store)</option>
              <option value="website">Website Online</option>
              <option value="mobile_app">Mobile App</option>
              <option value="physical_store">Physical Store (POS &amp; Pickup)</option>
            </select>

            <select
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 cursor-pointer"
            >
              <option value="all">All Payment Modes</option>
              <option value="COD">Cash / COD</option>
              <option value="UPI">UPI</option>
              <option value="WIRE">NEFT / RTGS / Bank Wire</option>
              <option value="CARD">Card / Online Gateway</option>
            </select>

            {(periodFilter !== "all" ||
              channelFilter !== "all" ||
              methodFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setPeriodFilter("all");
                  setChannelFilter("all");
                  setMethodFilter("all");
                  setFromDate("");
                  setToDate("");
                }}
                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {periodFilter !== "all" && periodFilter !== "today" && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            {periodFilter === "month" && (
              <>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 cursor-pointer"
                >
                  {[
                    "January",
                    "February",
                    "March",
                    "April",
                    "May",
                    "June",
                    "July",
                    "August",
                    "September",
                    "October",
                    "November",
                    "December",
                  ].map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 cursor-pointer"
                >
                  {[2024, 2025, 2026, 2027].map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr}
                    </option>
                  ))}
                </select>
              </>
            )}

            {periodFilter === "year" && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800 cursor-pointer"
              >
                {[2024, 2025, 2026, 2027].map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            )}

            {periodFilter === "date" && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800"
              />
            )}

            {periodFilter === "range" && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500 font-medium">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800"
                />
                <span className="text-slate-500 font-medium">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono font-semibold text-slate-800"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Executive Revenue Graph + Key Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8">
          {(() => {
            const rb = summary.revenueBreakdown;
            const series = rb?.revenueSeries || [];
            const fmt = (n: number) =>
              `₹${Math.round(n || 0).toLocaleString("en-IN")}`;

            const W = 760;
            const H = 200;
            const padX = 24;
            const padY = 20;
            const maxVal = Math.max(1, ...series.map((s) => s.amount));
            const points = series.map((pt, idx) => {
              const x =
                series.length <= 1
                  ? W / 2
                  : padX + (idx / (series.length - 1)) * (W - padX * 2);
              const y =
                H - padY - (pt.amount / maxVal) * (H - padY * 2);
              return { x, y, ...pt };
            });

            let linePath = "";
            let areaPath = "";
            if (points.length === 1) {
              linePath = `M ${padX} ${points[0].y} L ${W - padX} ${points[0].y}`;
              areaPath = `${linePath} L ${W - padX} ${H - padY} L ${padX} ${H - padY} Z`;
            } else if (points.length > 1) {
              linePath = points.reduce((acc, p, i, arr) => {
                if (i === 0) return `M ${p.x} ${p.y}`;
                const prev = arr[i - 1];
                const cx = (prev.x + p.x) / 2;
                return `${acc} C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
              }, "");
              areaPath = `${linePath} L ${points[points.length - 1].x} ${H - padY} L ${points[0].x} ${H - padY} Z`;
            }

            const activePoint =
              hoveredIdx !== null && points[hoveredIdx]
                ? points[hoveredIdx]
                : points[points.length - 1] || null;

            return (
              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4 h-full flex flex-col justify-between">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      Total Revenue
                    </span>
                    <div className="flex flex-wrap items-baseline gap-2.5 mt-0.5">
                      <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-slate-900">
                        {fmt(rb?.totalRevenue || 0)}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        ({rb?.totalOrders || 0}{" "}
                        {(rb?.totalOrders || 0) === 1 ? "order" : "orders"})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg font-mono">
                      Paid: {fmt(rb?.paidRevenue || 0)}
                    </span>
                    <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg font-mono">
                      Pending: {fmt(rb?.pendingRevenue || 0)}
                    </span>
                    {activePoint && (
                      <span className="font-semibold text-[#005CA9] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg font-mono">
                        {activePoint.label}: {fmt(activePoint.amount)}
                      </span>
                    )}
                  </div>
                </div>

                {series.length === 0 ? (
                  <div className="h-44 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-center text-xs text-slate-500">
                    No revenue data for the selected filters.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative w-full h-48 bg-slate-50/40 rounded-xl border border-slate-200/70 p-2 overflow-hidden">
                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="w-full h-full overflow-visible"
                        preserveAspectRatio="none"
                      >
                        <defs>
                          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>
                        {[0.25, 0.5, 0.75, 1].map((t) => {
                          const gy = padY + t * (H - padY * 2);
                          return (
                            <line
                              key={t}
                              x1={padX}
                              y1={gy}
                              x2={W - padX}
                              y2={gy}
                              stroke="#E2E8F0"
                              strokeWidth="1"
                            />
                          );
                        })}
                        {points.map((pt, i) => (
                          <line
                            key={`v-${i}`}
                            x1={pt.x}
                            y1={padY}
                            x2={pt.x}
                            y2={H - padY}
                            stroke="#F1F5F9"
                            strokeWidth="1"
                          />
                        ))}
                        <path d={areaPath} fill="url(#revGrad)" />
                        <path
                          d={linePath}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        {points.map((pt, i) => (
                          <circle
                            key={`pt-${i}`}
                            cx={pt.x}
                            cy={pt.y}
                            r={hoveredIdx === i ? 6 : 4}
                            fill={hoveredIdx === i ? "#005CA9" : "#2563EB"}
                            stroke="#FFFFFF"
                            strokeWidth="2"
                            className="cursor-pointer transition-all"
                            onMouseEnter={() => setHoveredIdx(i)}
                            onMouseLeave={() => setHoveredIdx(null)}
                          />
                        ))}
                      </svg>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 px-2 overflow-x-auto gap-2">
                      {series.map((s, idx) => (
                        <span
                          key={idx}
                          className={`shrink-0 ${
                            hoveredIdx === idx ? "font-bold text-[#005CA9]" : ""
                          }`}
                        >
                          {s.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Right Column: 3 Compact Key Stats */}
        <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#005CA9]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Verified Paid Revenue
              </p>
              <p className="text-lg font-black font-mono text-slate-900 truncate">
                ₹{Math.round(summary.totalVerifiedAmount || 0).toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-500">
                {summary.totalVerifiedCount} verified payments
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Verified Bank Transfers
              </p>
              <p className="text-lg font-black font-mono text-emerald-700 truncate">
                ₹{Math.round(summary.verifiedWireAmount || 0).toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-500">
                {summary.verifiedWireCount} NEFT / RTGS transfers
              </p>
            </div>
          </div>

          <div
            className={`bg-white p-4 rounded-2xl border shadow-2xs flex items-center gap-3.5 ${
              summary.pendingVerificationCount > 0
                ? "border-amber-300/80 bg-amber-50/20"
                : "border-slate-200/90"
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                summary.pendingVerificationCount > 0
                  ? "bg-amber-50 border-amber-200 text-amber-600"
                  : "bg-slate-50 border-slate-200 text-slate-400"
              }`}
            >
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pending Verification
              </p>
              <p className="text-lg font-black font-mono text-slate-900">
                {summary.pendingVerificationCount}{" "}
                <span className="text-xs font-sans font-semibold text-slate-500">
                  Transfers
                </span>
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {summary.pendingVerificationCount > 0
                  ? `₹${Math.round(summary.pendingVerificationAmount).toLocaleString("en-IN")} awaiting review`
                  : "All UTRs audited & settled"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Status Tabs + Search Bar (Single Clean Row) */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {[
            {
              id: "all",
              label: "All Payments",
              count:
                methodFilter === "all"
                  ? summary.totalVerifiedCount + summary.pendingVerificationCount
                  : summary.verifiedWireCount + summary.pendingVerificationCount,
            },
            {
              id: "PENDING_VERIFICATION",
              label: "Pending",
              count: summary.pendingVerificationCount,
              badgeClass:
                summary.pendingVerificationCount > 0
                  ? "bg-amber-400 text-slate-900"
                  : "bg-slate-100 text-slate-600",
            },
            {
              id: "VERIFIED",
              label: "Verified & Paid",
              count: summary.verifiedWireCount,
            },
            {
              id: "REJECTED",
              label: "Rejected",
              count: summary.rejectedCount,
            },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  active
                    ? "bg-slate-900 border-slate-900 text-white shadow-xs"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                    active
                      ? "bg-white/20 text-white"
                      : tab.badgeClass || "bg-white text-slate-700"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-full lg:w-80 shrink-0">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search UTR, Order #, Customer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3.5 py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CA9] focus:bg-white transition-all"
          />
        </form>
      </div>

      {/* 4. Payments Table (min-h keeps page height stable across tab switches) */}
      <div
        className={`bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden min-h-[320px] transition-opacity duration-150 ${
          isRefreshing ? "opacity-60" : "opacity-100"
        }`}
      >
        {loading && payments.length === 0 ? (
          <div className="min-h-[320px] flex flex-col items-center justify-center gap-3 text-slate-400">
            <RefreshCw className="w-7 h-7 animate-spin text-slate-500" />
            <p className="text-xs font-semibold">Loading payment records...</p>
          </div>
        ) : payments.length === 0 ? (
          <div className="min-h-[320px] flex flex-col items-center justify-center text-center text-slate-400 px-4">
            <Landmark className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-semibold text-slate-600">
              No payment records found
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Try adjusting your search criteria or switching status tabs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-200 text-[11px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="py-3 px-4">Order &amp; Date</th>
                  <th className="py-3 px-4">Customer &amp; Institution</th>
                  <th className="py-3 px-4">Method &amp; UTR Number</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700">
                {payments.map((pay) => {
                  const isCod = pay.method?.toLowerCase().includes("cod");
                  const isPending =
                    !isCod &&
                    (pay.status === "PENDING_VERIFICATION" ||
                      pay.status === "PENDING");
                  return (
                    <tr
                      key={pay.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      {/* Order & Date */}
                      <td className="py-3.5 px-4">
                        <div className="font-extrabold text-slate-900">
                          #{pay.order?.orderNumber || pay.orderId}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {new Date(pay.createdAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        {pay.order?.invoice && (
                          <span className="inline-block mt-1 text-[10px] font-bold text-[#005CA9] bg-blue-50 px-1.5 py-0.5 rounded">
                            {pay.order.invoice.invoiceNumber}
                          </span>
                        )}
                      </td>

                      {/* Customer Info */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">
                          {pay.order?.user?.name || "Customer"}
                        </div>
                        {pay.order?.user?.companyName && (
                          <div className="text-[11px] font-semibold text-[#005CA9] flex items-center gap-1 mt-0.5">
                            <Building2 className="w-3 h-3" />
                            {pay.order.user.companyName}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400">
                          {pay.order?.user?.phone || pay.order?.user?.email}
                        </div>
                      </td>

                      {/* Method & UTR */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 mb-1">
                          {getMethodBadge(pay.method)}
                        </div>
                        {pay.utrNumber ? (
                          <div className="flex items-center gap-1 font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded w-fit">
                            <span>{pay.utrNumber}</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(pay.utrNumber!)}
                              className="text-slate-400 hover:text-slate-700 cursor-pointer"
                              title="Copy UTR"
                            >
                              {copiedUtr === pay.utrNumber ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] italic text-slate-400 font-normal">
                            No UTR submitted yet
                          </span>
                        )}
                      </td>

                      {/* Amount */}
                      <td className="py-3.5 px-4">
                        <div className="text-sm font-black text-slate-900">
                          ₹{pay.amount.toLocaleString("en-IN")}
                        </div>
                        {pay.order?.gstAmount ? (
                          <div className="text-[10px] text-slate-400 font-mono">
                            Incl. ₹{pay.order.gstAmount.toLocaleString("en-IN")}{" "}
                            GST
                          </div>
                        ) : null}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {getStatusBadge(pay.status, pay.method)}
                        {pay.verifiedByStaffName && (
                          <div className="text-[10px] text-slate-400 mt-1">
                            By {pay.verifiedByStaffName}
                          </div>
                        )}
                        {pay.rejectionReason && (
                          <div
                            className="text-[10px] text-rose-600 font-bold max-w-xs truncate mt-0.5"
                            title={pay.rejectionReason}
                          >
                            Reason: {pay.rejectionReason}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailsModal(pay)}
                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-all cursor-pointer"
                            title="View Full Breakdown"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => openVerifyModal(pay)}
                                className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Verify
                              </button>
                              <button
                                type="button"
                                onClick={() => openRejectModal(pay)}
                                className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && totalItems > 0 && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-slate-600">
              <span>
                Showing{" "}
                <strong className="text-slate-900">
                  {(currentPage - 1) * pageSize + 1}
                </strong>
                –
                <strong className="text-slate-900">
                  {Math.min(currentPage * pageSize, totalItems)}
                </strong>{" "}
                of <strong className="text-slate-900">{totalItems}</strong>{" "}
                payments
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 cursor-pointer"
                aria-label="Rows per page"
              >
                <option value={15}>15 / page</option>
                <option value={30}>30 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Previous
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(
                  (p) =>
                    p === 1 ||
                    p === totalPages ||
                    Math.abs(p - currentPage) <= 1,
                )
                .reduce<Array<number | "ellipsis">>((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) acc.push("ellipsis");
                  acc.push(p);
                  return acc;
                }, [])
                .map((item, idx) =>
                  item === "ellipsis" ? (
                    <span key={`el-${idx}`} className="px-1.5 text-slate-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`w-8 h-8 rounded-lg font-mono font-bold text-xs border cursor-pointer transition-colors ${
                        currentPage === item
                          ? "bg-[#005CA9] border-[#005CA9] text-white"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {item}
                    </button>
                  ),
                )}

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. Payment Details Modal */}
      {isDetailsModalOpen && selectedPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100 my-8 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Payment Verification Audit · #
                  {selectedPayment.order?.orderNumber ||
                    selectedPayment.orderId}
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Review customer wire details, UTR reference, and order items.
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetailsModal}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1.5 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Status & Method Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">
                  Payment Method
                </span>
                <p className="text-xs font-black text-slate-900 mt-0.5">
                  {selectedPayment.method || "NEFT"}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">
                  Amount
                </span>
                <p className="text-xs font-black text-[#005CA9] mt-0.5">
                  ₹{selectedPayment.amount.toLocaleString("en-IN")}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">
                  Current Status
                </span>
                <div className="mt-0.5">
                  {getStatusBadge(selectedPayment.status, selectedPayment.method)}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">
                  UTR Reference
                </span>
                <p className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                  {selectedPayment.utrNumber || "N/A"}
                </p>
              </div>
            </div>

            {/* Customer Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Customer &amp; Institution
              </h4>
              <div className="bg-white border border-slate-200 p-3.5 rounded-xl space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Customer Name:</span>
                  <span className="font-bold text-slate-900">
                    {selectedPayment.order?.user?.name}
                  </span>
                </div>
                {selectedPayment.order?.user?.companyName && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Institution / Company:
                    </span>
                    <span className="font-bold text-[#005CA9]">
                      {selectedPayment.order.user.companyName}
                    </span>
                  </div>
                )}
                {selectedPayment.order?.user?.gstin && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">GSTIN:</span>
                    <span className="font-mono font-bold">
                      {selectedPayment.order.user.gstin}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Contact:</span>
                  <span>
                    {selectedPayment.order?.user?.phone} ·{" "}
                    {selectedPayment.order?.user?.email}
                  </span>
                </div>
                {selectedPayment.customerRemarks && (
                  <div className="pt-2 border-t border-slate-100 text-slate-700 italic">
                    <strong>Customer Remarks:</strong>{" "}
                    {selectedPayment.customerRemarks}
                  </div>
                )}
              </div>
            </div>

            {/* Ordered Items Breakdown */}
            {selectedPayment.order?.items &&
              selectedPayment.order.items.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Ordered Items Snapshot
                  </h4>
                  <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 text-xs">
                    {selectedPayment.order.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3 flex justify-between items-center"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {item.productName}
                          </div>
                          {item.productSku && (
                            <div className="text-[10px] text-slate-400">
                              SKU: {item.productSku}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="font-bold">
                            Qty: {item.quantity} × ₹{item.price}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            ₹
                            {(item.quantity * item.price).toLocaleString(
                              "en-IN",
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={closeDetailsModal}
                className="px-4 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer text-slate-700 transition-colors"
              >
                Close
              </button>
              {(selectedPayment.status === "PENDING_VERIFICATION" ||
                selectedPayment.status === "PENDING") && (
                <>
                  <button
                    type="button"
                    onClick={() => openRejectModal(selectedPayment)}
                    className="px-4 py-2 text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl cursor-pointer"
                  >
                    Reject Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => openVerifyModal(selectedPayment)}
                    className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-md cursor-pointer"
                  >
                    Approve &amp; Confirm Order
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. Approve / Verify Modal */}
      {isVerifyModalOpen && selectedPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-slate-100 my-8 animate-in zoom-in-95 duration-150 relative">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center shrink-0 shadow-2xs">
                  <ShieldCheck className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                      Approve Bank Transfer
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100/70 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                      Finance Desk
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Confirm NEFT / RTGS credit in Prayog India bank statement before releasing order.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsVerifyModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1.5 rounded-xl transition-all cursor-pointer"
                disabled={actionLoading}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Financial Overview Card */}
            <div className="bg-gradient-to-br from-slate-50 via-slate-50/80 to-emerald-50/40 border border-slate-200/80 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Order Ref:
                  </span>
                  <span className="font-mono font-black text-slate-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200 text-xs">
                    #{selectedPayment.order?.orderNumber || selectedPayment.orderId}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {selectedPayment.order?.user?.companyName ||
                      selectedPayment.order?.user?.name ||
                      "Direct Customer"}
                  </span>
                </div>
              </div>

              <div className="flex items-baseline justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Verified Credit Amount
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-0.5">
                    ₹{selectedPayment.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/60 border border-emerald-200 px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    100% Full Order Value
                  </span>
                  {selectedPayment.order?.gstAmount ? (
                    <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                      Incl. ₹{selectedPayment.order.gstAmount.toLocaleString("en-IN")} GST
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Customer proof link if uploaded */}
              {selectedPayment.proofUrl && (
                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Customer Uploaded Deposit Slip:</span>
                  <a
                    href={selectedPayment.proofUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1"
                  >
                    <span>View Counterfoil</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>

            {/* Verification Inputs */}
            <div className="space-y-4">
              {/* UTR Reference Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <span>Bank UTR / Transaction Reference</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  {selectedPayment.utrNumber && (
                    <button
                      type="button"
                      onClick={() => setInputUtr(selectedPayment.utrNumber!)}
                      className="text-[11px] font-bold text-[#005CA9] hover:underline cursor-pointer"
                    >
                      Use Customer UTR ({selectedPayment.utrNumber})
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    type="text"
                    value={inputUtr}
                    onChange={(e) => setInputUtr(e.target.value.toUpperCase())}
                    placeholder="Enter 16 or 22 character UTR (e.g. SBIN202609214481)"
                    className="w-full text-xs font-mono font-bold tracking-wider uppercase p-3 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 shadow-2xs text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>

                {!selectedPayment.utrNumber && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>Customer did not submit a UTR. Check your SBI statement and enter the matching UTR number.</span>
                  </p>
                )}
              </div>

              {/* Receiving Bank Account & Settlement Date (2 cols) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                    Credited Bank Account
                  </label>
                  <select
                    value={selectedBankAccount}
                    onChange={(e) => setSelectedBankAccount(e.target.value)}
                    className="w-full text-xs font-semibold p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-800 cursor-pointer"
                  >
                    <option value={`${DEFAULT_COMPANY_BANK_DETAILS.bankName} - ${DEFAULT_COMPANY_BANK_DETAILS.accountNumber} (${DEFAULT_COMPANY_BANK_DETAILS.branchName})`}>
                      {DEFAULT_COMPANY_BANK_DETAILS.bankName} ···{DEFAULT_COMPANY_BANK_DETAILS.accountNumber.slice(-4)} (Official Company Account)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block mb-1">
                    Settlement / Value Date
                  </label>
                  <input
                    type="date"
                    value={settlementDate}
                    onChange={(e) => setSettlementDate(e.target.value)}
                    className="w-full text-xs font-semibold p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-800"
                  />
                </div>
              </div>

              {/* Internal Verification Remarks */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                    Internal Verification Remarks (Optional)
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">Logged in Audit Trail</span>
                </div>

                {/* Quick Chips */}
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {[
                    "Verified in SBI NetBanking",
                    "Matched in Corporate Statement",
                    "UTR Confirmed with Branch",
                    "100% Advance Received",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setAdminRemarks((prev) =>
                          prev ? `${prev}. ${preset}` : preset,
                        )
                      }
                      className="text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                <textarea
                  value={adminRemarks}
                  onChange={(e) => setAdminRemarks(e.target.value)}
                  placeholder="e.g. Verified in SBI NetBanking statement. Amount matches invoice total."
                  rows={2}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-800 placeholder:text-slate-400"
                />
              </div>

              {/* Compliance & Safety Confirmation Checkbox */}
              <div
                onClick={() => setIsAuditConfirmed(!isAuditConfirmed)}
                className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 select-none ${
                  isAuditConfirmed
                    ? "bg-emerald-50/80 border-emerald-300 text-emerald-950"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100/80"
                }`}
              >
                <input
                  type="checkbox"
                  checked={isAuditConfirmed}
                  onChange={(e) => setIsAuditConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                />
                <label className="text-xs font-semibold leading-relaxed cursor-pointer">
                  I certify that ₹{selectedPayment.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })} has cleared and settled into Prayog India&apos;s bank account. Authorize tax invoice generation &amp; order dispatch.
                </label>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsVerifyModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
                disabled={actionLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApprovePayment}
                disabled={actionLoading || !inputUtr.trim() || !isAuditConfirmed}
                className={`px-6 py-2.5 text-xs font-black rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer ${
                  actionLoading || !inputUtr.trim() || !isAuditConfirmed
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25 hover:shadow-lg hover:-translate-y-0.5"
                }`}
              >
                {actionLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying with Bank...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm Bank Credit &amp; Mark Paid</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Reject Modal */}
      {isRejectModalOpen && selectedPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-slate-100 my-8 animate-in zoom-in-95 duration-150 relative">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 flex items-center justify-center shrink-0 shadow-2xs">
                  <AlertTriangle className="w-6 h-6 text-rose-600" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                    Reject Payment Submission
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Customer will be notified with instructions to resubmit a valid UTR.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsRejectModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1.5 rounded-xl transition-all cursor-pointer"
                disabled={actionLoading}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary Box */}
            <div className="bg-rose-50/60 border border-rose-200/80 p-3.5 rounded-2xl space-y-1.5 text-xs text-slate-800">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Order Reference:</span>
                <span className="font-mono font-bold text-slate-900">
                  #{selectedPayment.order?.orderNumber || selectedPayment.orderId}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Expected Amount:</span>
                <span className="font-bold text-slate-900">
                  ₹{selectedPayment.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Submitted UTR:</span>
                <span className="font-mono font-bold text-rose-700">
                  {selectedPayment.utrNumber || "N/A (Missing)"}
                </span>
              </div>
            </div>

            {/* Rejection Reason Form */}
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                    Rejection Reason (Sent to Customer) *
                  </label>
                  <span className="text-[10px] text-rose-600 font-semibold">Required</span>
                </div>

                {/* Preset Chips */}
                <div className="flex flex-wrap gap-1.5 pb-2">
                  {[
                    "UTR not found in SBI bank statement",
                    "Transferred amount does not match invoice total",
                    "Invalid or incomplete reference number",
                    "Transfer bounced or reversed by remitting bank",
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setRejectionReason(chip)}
                      className="text-[10px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer text-left"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. UTR number not found in our SBI bank statement. Please verify the 16-digit reference number and resubmit."
                  rows={3}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500 text-slate-800"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                  Internal Accounts Audit Notes (Optional)
                </label>
                <input
                  type="text"
                  value={adminRemarks}
                  onChange={(e) => setAdminRemarks(e.target.value)}
                  placeholder="e.g. Rechecked with Branch Accounts Manager at 2:30 PM."
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-400 text-slate-800"
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsRejectModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
                disabled={actionLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRejectPayment}
                disabled={actionLoading || rejectionReason.trim().length < 5}
                className={`px-5 py-2.5 text-xs font-black rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer ${
                  actionLoading || rejectionReason.trim().length < 5
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                    : "bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/25 hover:shadow-lg hover:-translate-y-0.5"
                }`}
              >
                {actionLoading && (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                )}
                Reject &amp; Notify Customer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
