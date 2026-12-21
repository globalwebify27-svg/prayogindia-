"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  Boxes,
  Bell,
  ArrowLeftRight,
  ShoppingBag,
  SlidersHorizontal,
  Plus,
  Calendar,
  Sliders,
  ChevronDown,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  RefreshCw,
} from "lucide-react";

interface DashboardMetrics {
  totalProducts?: number;
  activeProducts?: number;
  lowStockProducts?: number;
  outOfStockProducts?: number;
  totalOrders?: number;
  pendingDispatchOrders?: number;
  totalCustomers?: number;
  openSupportTickets?: number;
  activeStoresCount?: number;
  totalStoresCount?: number;
  operationsHealth?: "Optimal" | "Attention" | "Critical";
}

interface DashboardData {
  metrics?: DashboardMetrics;
  totalInventoryValueFormatted?: string;
  multiLocationStock?: Array<{
    code: string;
    name: string;
    inStock: number;
    lowStock: number;
    outOfStock: number;
    totalUnits: number;
    inStockHeightPct: number;
    lowStockHeightPct: number;
    outOfStockHeightPct: number;
  }>;
  overallInStockRate?: number;
  highestCapacityStore?: {
    name: string;
    units: number;
  };
  valueByLocation?: {
    totalValuation: number;
    formattedTotal: string;
    locations: Array<{
      code: string;
      name: string;
      value: number;
      formattedValue: string;
      percentage: number;
      color: string;
      dashArray: string;
      dashOffset: number;
    }>;
  };
  recentTransfers?: Array<{
    id: string;
    code: string;
    route: string;
    status: string;
    color: string;
    time: string;
  }>;
  lowStockAlerts?: Array<{
    id: string;
    name: string;
    loc: string;
    units: string;
  }>;
  topSellingProducts?: Array<{
    rank: string;
    name: string;
    sku: string;
    units?: number;
    revenueAmount?: number;
    sharePct?: number;
    sold: string;
    revenue: string;
  }>;
  recentActivity?: Array<{
    action: string;
    time: string;
    dot: string;
  }>;
  salesAnalytics?: {
    weeklyRevenue: number;
    formattedWeeklyRevenue: string;
    weeklyOrders: number;
    todayRevenue: number;
    formattedTodayRevenue: string;
    todayOrders: number;
    avgOrderValue: number;
    formattedAvgOrderValue: string;
    growthRatePct: number | null;
    trend: Array<{
      day: string;
      date: string;
      revenue: number;
      formattedRevenue: string;
      orders: number;
      heightPct: number;
    }>;
  };
  generatedAt?: string;
}

interface DashboardPrefs {
  autoRefresh: boolean;
  showPulse: boolean;
  showCharts: boolean;
  showFeeds: boolean;
}

const DEFAULT_PREFS: DashboardPrefs = {
  autoRefresh: true,
  showPulse: true,
  showCharts: true,
  showFeeds: true,
};

const PREFS_KEY = "prayog_admin_dashboard_prefs";

function formatCompactAxis(val: number): string {
  if (val >= 1000) {
    const k = val / 1000;
    return Number.isInteger(k) ? `${k}K` : `${k.toFixed(1)}K`;
  }
  return String(val);
}

export default function AdminDashboardPage() {
  const [selectedBranchFilter, setSelectedBranchFilter] =
    useState("All Locations");
  const [stats, setStats] = useState<DashboardMetrics>({});
  const [dashboardData, setDashboardData] = useState<DashboardData>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [showCustomise, setShowCustomise] = useState(false);
  const [prefs, setPrefs] = useState<DashboardPrefs>(() => {
    if (typeof window === "undefined") return DEFAULT_PREFS;
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const customiseRef = useRef<HTMLDivElement>(null);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await fetch("/api/admin/dashboard/stats", {
        cache: "no-store",
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDashboardData(json.data);
        if (json.data.metrics) {
          setStats(json.data.metrics);
        }
        setLastSyncedAt(
          new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );
      }
    } catch {
      // Keep last known live state on transient network error
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Initial load + live auto-polling every 15s + refresh on tab focus
  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void fetchDashboard(true);
    }, 0);

    const interval = prefs.autoRefresh
      ? setInterval(() => {
          if (document.visibilityState === "visible") {
            void fetchDashboard(true);
          }
        }, 15000)
      : null;

    const onVisibilityChange = () => {
      if (prefs.autoRefresh && document.visibilityState === "visible") {
        void fetchDashboard(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearTimeout(initialTimer);
      if (interval) clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetchDashboard, prefs.autoRefresh]);

  // Close customise popover when clicking outside
  useEffect(() => {
    if (!showCustomise) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        customiseRef.current &&
        !customiseRef.current.contains(e.target as Node)
      ) {
        setShowCustomise(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showCustomise]);

  const updatePref = (key: keyof DashboardPrefs) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const yAxisLabels = useMemo(() => {
    const stores = dashboardData.multiLocationStock || [];
    const maxUnits = Math.max(...stores.map((s) => s.totalUnits || 0), 100);
    return [
      formatCompactAxis(maxUnits),
      formatCompactAxis(Math.round(maxUnits * 0.75)),
      formatCompactAxis(Math.round(maxUnits * 0.5)),
      formatCompactAxis(Math.round(maxUnits * 0.25)),
      "0",
    ];
  }, [dashboardData.multiLocationStock]);

  const healthStatus = stats.operationsHealth ?? "Optimal";
  const healthDotClass =
    healthStatus === "Optimal"
      ? "bg-emerald-500"
      : healthStatus === "Attention"
        ? "bg-amber-500"
        : "bg-rose-500";

  const growthPct = dashboardData.salesAnalytics?.growthRatePct ?? null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Dashboard
            </h1>
            {lastSyncedAt && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                <span
                  className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${
                    prefs.autoRefresh ? "animate-pulse" : ""
                  }`}
                />
                {prefs.autoRefresh ? `Live • ${lastSyncedAt}` : `Paused • ${lastSyncedAt}`}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time overview of your multi-location inventory and store operations.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2 sm:gap-3 w-full sm:w-auto">
          <Link
            href="/admin/hub"
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 text-xs font-black px-4 py-2.5 rounded-xl sm:rounded-full shadow-md shadow-amber-500/20 transition-all cursor-pointer whitespace-nowrap"
          >
            <span>Open All-in-1 Admin Hub</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-950 shrink-0" />
          </Link>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-white border border-slate-200/80 rounded-xl sm:rounded-full px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs whitespace-nowrap">
              <span>
                {new Date().toLocaleDateString("en-IN", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
            </div>

            <button
              type="button"
              onClick={() => void fetchDashboard(false)}
              disabled={isRefreshing}
              title="Refresh live data now"
              className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200/80 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl sm:rounded-full shadow-xs transition-all cursor-pointer active:scale-95 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#0084FF] ${
                  isRefreshing ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="relative" ref={customiseRef}>
              <button
                type="button"
                onClick={() => setShowCustomise((v) => !v)}
                className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-[#0084FF] hover:bg-[#0073E6] text-white text-xs font-bold px-3.5 py-2 rounded-xl sm:rounded-full shadow-md shadow-[#0084FF]/25 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <Sliders className="w-3.5 h-3.5 shrink-0" />
                <span>Customise</span>
              </button>

              {showCustomise && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-2xl shadow-xl p-3.5 z-50 space-y-2.5 text-xs">
                  <div className="font-bold text-slate-900 pb-1.5 border-b border-slate-100">
                    Dashboard Settings
                  </div>
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-700 font-medium">
                      Auto-refresh (15s)
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.autoRefresh}
                      onChange={() => updatePref("autoRefresh")}
                      className="accent-[#0084FF] w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-700 font-medium">
                      Operations Pulse & KPIs
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.showPulse}
                      onChange={() => updatePref("showPulse")}
                      className="accent-[#0084FF] w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-700 font-medium">
                      Stock & Value Charts
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.showCharts}
                      onChange={() => updatePref("showCharts")}
                      className="accent-[#0084FF] w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-700 font-medium">
                      Live Feeds & Top Products
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.showFeeds}
                      onChange={() => updatePref("showFeeds")}
                      className="accent-[#0084FF] w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Core Operations Quick Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <Link
          href="/admin/orders"
          className="bg-white hover:bg-[#F8FAFD] border border-slate-100/90 rounded-2xl sm:rounded-[26px] p-3.5 sm:p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex items-center justify-between group cursor-pointer gap-2"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-[#EBF5FF] text-[#0084FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
              <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-black text-slate-900 group-hover:text-[#0084FF] transition-colors">
                  Order Management
                </span>
                <span className="bg-[#EBF5FF] text-[#0084FF] text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                  {stats.totalOrders ?? 0} TOTAL
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                Track customer orders, dispatches &amp; invoices
              </p>
            </div>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#F1F4F9] text-slate-400 group-hover:text-[#0084FF] group-hover:bg-[#EBF5FF] flex items-center justify-center shrink-0 transition-all ml-1 sm:ml-2">
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>

        <Link
          href="/admin/payments"
          className="bg-white hover:bg-[#F8FAFD] border border-slate-100/90 rounded-2xl sm:rounded-[26px] p-3.5 sm:p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex items-center justify-between group cursor-pointer gap-2"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-[#EAFBF3] text-[#10B981] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
              <CreditCard className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-black text-slate-900 group-hover:text-[#10B981] transition-colors">
                  Payment Management
                </span>
                <span className="bg-[#EAFBF3] text-[#059669] text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                  NEFT / UPI
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                Verify bank transfers, receipts &amp; settlements
              </p>
            </div>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#F1F4F9] text-slate-400 group-hover:text-[#10B981] group-hover:bg-[#EAFBF3] flex items-center justify-center shrink-0 transition-all ml-1 sm:ml-2">
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>

        <Link
          href="/admin/products?action=new"
          className="bg-gradient-to-r from-[#0084FF] to-[#006CE6] text-white rounded-2xl sm:rounded-[26px] p-3.5 sm:p-5 shadow-lg shadow-[#0084FF]/25 hover:shadow-xl hover:shadow-[#0084FF]/35 hover:-translate-y-0.5 transition-all flex items-center justify-between group cursor-pointer gap-2"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-white/20 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform backdrop-blur-xs">
              <Plus className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-black text-white">
                  Add New Product
                </span>
                <span className="bg-white text-[#0084FF] text-[9.5px] font-black px-2.5 py-0.5 rounded-full uppercase shrink-0">
                  + CREATE
                </span>
              </div>
              <p className="text-xs text-blue-100/90 mt-0.5 line-clamp-1">
                Add catalog items with photos &amp; stock specs
              </p>
            </div>
          </div>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/20 text-white flex items-center justify-center shrink-0 transition-all ml-1 sm:ml-2">
            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>
      </div>

      {/* BENTO GRID MAIN CONTAINER */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-stretch">
        {prefs.showPulse && (
          <>
            {/* Bento Tile 1: Executive Pulse & Operations Snapshot (8 Cols) */}
            <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl sm:rounded-[28px] p-4 sm:p-6 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_12px_32px_rgba(15,35,80,0.06)] transition-all flex flex-col justify-between relative overflow-hidden group">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`w-2 h-2 rounded-full ${healthDotClass} animate-pulse shrink-0`}
                  />
                  <span className="text-xs font-bold text-slate-900 tracking-tight">
                    Operations Health: {isLoading ? "Checking..." : healthStatus}
                  </span>
                  <span className="text-slate-300 hidden sm:inline">•</span>
                  <span className="text-xs font-medium text-slate-500">
                    {stats.activeStoresCount ?? 0} Active{" "}
                    {(stats.activeStoresCount ?? 0) === 1 ? "Hub" : "Hubs"} Connected
                  </span>
                </div>

                <span className="text-[10px] font-bold tracking-wider uppercase text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full self-start sm:self-auto shrink-0">
                  Live Summary
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 my-auto">
                {/* Today's Gross Sales */}
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Today&apos;s Gross Sales
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                    {dashboardData.salesAnalytics?.formattedTodayRevenue ?? "₹ 0"}
                  </div>
                  {growthPct !== null ? (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                        growthPct >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {growthPct >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      {growthPct >= 0 ? `+${growthPct}%` : `${growthPct}%`} vs yesterday
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500 block">
                      {dashboardData.salesAnalytics?.todayOrders ?? 0} orders today
                    </span>
                  )}
                </div>

                {/* Pending Dispatch */}
                <div className="space-y-1 sm:border-x sm:border-slate-100 sm:px-5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Pending Dispatch
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight">
                    {stats.pendingDispatchOrders ?? 0}{" "}
                    {(stats.pendingDispatchOrders ?? 0) === 1 ? "Order" : "Orders"}
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 block">
                    Awaiting shipment &amp; fulfillment
                  </span>
                </div>

                {/* Store In-Stock Rate */}
                <div className="space-y-1 sm:pl-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Catalog In-Stock Rate
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-emerald-600 tracking-tight">
                    {dashboardData.overallInStockRate ?? 0}%
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 block">
                    {stats.outOfStockProducts ?? 0} Out-of-Stock{" "}
                    {(stats.outOfStockProducts ?? 0) === 1 ? "Item" : "Items"}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 font-medium text-[11px]">
                  Direct sync with Website, Mobile App, POS &amp; B2B
                </span>

                <div className="flex items-center gap-3 font-bold flex-wrap">
                  <Link
                    href="/admin/orders"
                    className="text-blue-600 hover:text-blue-700 flex items-center gap-1 transition-colors"
                  >
                    <span>Fulfillment Desk</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                  <span className="text-slate-200">|</span>
                  <Link
                    href="/admin/hub"
                    className="text-slate-600 hover:text-slate-900 flex items-center gap-1 transition-colors"
                  >
                    <span>Control Hub</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Bento Tile 2: Total Inventory Value (4 Cols) */}
            <div className="lg:col-span-4 bg-white border border-slate-100/90 rounded-[28px] p-6 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex flex-col justify-between relative overflow-hidden group">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Total Inventory Value
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
                    {dashboardData.totalInventoryValueFormatted ?? "₹ 0"}
                  </div>
                </div>

                <div className="w-12 h-12 rounded-2xl bg-[#E6F9FC] text-[#00C2E0] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <Boxes className="w-6 h-6" />
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100/80">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 bg-[#E6F9FC] text-[#00C2E0] px-2.5 py-1 rounded-full font-bold">
                    <TrendingUp className="w-3.5 h-3.5" /> Live DB Valuation
                  </span>
                  <span className="text-slate-400 text-[11px] font-medium">
                    across {stats.totalStoresCount ?? 0} stores
                  </span>
                </div>

                <div className="mt-3">
                  <svg
                    className="w-full h-8 text-[#00C2E0]"
                    viewBox="0 0 100 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  >
                    <path d="M0 20 Q 25 22, 45 12 T 75 8 T 100 3" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Bento Tile 3: Total Stock (3 Cols) */}
            <Link
              href="/admin/products"
              className="lg:col-span-3 bg-white border border-slate-100/90 rounded-[24px] p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex flex-col justify-between group cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold text-slate-400">
                  Total Catalog
                </span>
                <div className="w-10 h-10 rounded-2xl bg-[#EAFBF3] text-[#10B981] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <Boxes className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {(stats.totalProducts ?? 0).toLocaleString("en-IN")}{" "}
                  <span className="text-xs font-bold text-slate-400">Products</span>
                </div>
                <div className="flex items-center justify-between mt-2 text-[11px]">
                  <span className="text-[#10B981] font-bold flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" /> {stats.activeProducts ?? 0} In Stock
                  </span>
                  <span className="text-slate-400 font-mono text-[10px]">
                    {stats.totalStoresCount ?? 0} Stores
                  </span>
                </div>
              </div>
            </Link>

            {/* Bento Tile 4: Low Stock Alert (3 Cols) */}
            <Link
              href="/admin/inventory"
              className="lg:col-span-3 bg-white border border-slate-100/90 rounded-[24px] p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex flex-col justify-between group cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold text-slate-400">
                  Low Stock Items
                </span>
                <div className="w-10 h-10 rounded-2xl bg-[#FEF6E9] text-[#F59E0B] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <Bell className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {stats.lowStockProducts ?? 0}{" "}
                  <span className="text-xs font-bold text-slate-400">Items</span>
                </div>
                <div className="mt-2 text-[11px] text-[#F59E0B] font-bold flex items-center gap-1">
                  <TrendingDown className="w-3 h-3" />
                  {(stats.lowStockProducts ?? 0) > 0
                    ? "Requires Reorder"
                    : "Stock Levels Healthy"}
                </div>
              </div>
            </Link>

            {/* Bento Tile 5: Support Tickets (3 Cols) */}
            <Link
              href="/admin/support"
              className="lg:col-span-3 bg-white border border-slate-100/90 rounded-[24px] p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex flex-col justify-between group cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold text-slate-400">
                  Support Tickets
                </span>
                <div className="w-10 h-10 rounded-2xl bg-[#F5F0FF] text-[#8B5CF6] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {stats.openSupportTickets ?? 0}{" "}
                  <span className="text-xs font-bold text-slate-400">Open</span>
                </div>
                <div className="mt-2 text-[11px] text-[#8B5CF6] font-bold flex items-center gap-1">
                  <TrendingUp className="w-3 h-3" /> Live Customer Tickets
                </div>
              </div>
            </Link>

            {/* Bento Tile 6: Customer Orders (3 Cols) */}
            <Link
              href="/admin/orders"
              className="lg:col-span-3 bg-white border border-slate-100/90 rounded-[24px] p-5 shadow-[0_8px_30px_rgba(15,35,80,0.04)] hover:shadow-[0_14px_35px_rgba(15,35,80,0.08)] hover:-translate-y-0.5 transition-all flex flex-col justify-between group cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold text-slate-400">
                  Customer Orders
                </span>
                <div className="w-10 h-10 rounded-2xl bg-[#EBF5FF] text-[#0084FF] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <ShoppingBag className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {stats.totalOrders ?? 0}{" "}
                  <span className="text-xs font-bold text-slate-400">Total</span>
                </div>
                <div className="mt-2 text-[11px] text-[#0084FF] font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> {stats.totalCustomers ?? 0} Customers
                </div>
              </div>
            </Link>
            {/* Best-Selling Product Spotlight (12 Cols) */}
            {dashboardData.topSellingProducts &&
              dashboardData.topSellingProducts.length > 0 && (
                <div className="lg:col-span-12 bg-gradient-to-r from-[#0B1F4B] via-[#102960] to-[#0B1F4B] text-white rounded-2xl sm:rounded-[24px] p-4 sm:p-5 shadow-[0_10px_30px_rgba(11,31,75,0.16)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-300/30 text-amber-300 flex items-center justify-center font-black text-sm shrink-0">
                      #1
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Most Selling Product
                        </span>
                        <span className="text-[10px] font-mono text-blue-200/80 bg-white/10 px-2 py-0.5 rounded">
                          {dashboardData.topSellingProducts[0].sku}
                        </span>
                      </div>
                      <p className="text-sm sm:text-base font-bold text-white truncate mt-0.5">
                        {dashboardData.topSellingProducts[0].name}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 shrink-0">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-blue-200/80 block">
                        Total Sold
                      </span>
                      <span className="text-base sm:text-lg font-black text-emerald-300">
                        {dashboardData.topSellingProducts[0].sold}
                      </span>
                    </div>
                    <div className="border-l border-white/15 pl-6">
                      <span className="text-[10px] uppercase tracking-wider text-blue-200/80 block">
                        Total Revenue
                      </span>
                      <span className="text-base sm:text-lg font-black text-white">
                        {dashboardData.topSellingProducts[0].revenue}
                      </span>
                    </div>
                    <Link
                      href="/admin/top-products"
                      className="hidden md:inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-colors"
                    >
                      <span>View Full List</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}
          </>
        )}

        {prefs.showCharts && (
          <>
            {/* Bento Tile 7: Multi-Location Stock Distribution (8 Cols) */}
            <div className="lg:col-span-8 bg-white border border-slate-100/90 rounded-2xl sm:rounded-[28px] p-4 sm:p-7 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 tracking-tight">
                      Multi-Location Stock Overview
                    </h3>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 flex-wrap">
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#0084FF]" /> In Stock
                      </span>
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Low Stock
                      </span>
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" /> Out of Stock
                      </span>
                    </div>
                  </div>

                  <div className="relative self-start sm:self-auto">
                    <select
                      value={selectedBranchFilter}
                      onChange={(e) => setSelectedBranchFilter(e.target.value)}
                      className="appearance-none bg-[#F1F4F9] hover:bg-[#E9EEF6] rounded-full pl-3.5 pr-8 py-1.5 text-xs text-slate-700 font-bold cursor-pointer transition-colors outline-none border-none"
                    >
                      <option value="All Locations">All Locations</option>
                      {(dashboardData.multiLocationStock || []).map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Visual Bar Chart Graphic */}
                <div className="pt-6 overflow-x-auto [scrollbar-width:none]">
                  {(dashboardData.multiLocationStock || []).length > 0 ? (
                    <div className="h-48 min-w-[280px] flex items-end justify-between gap-4 px-2 border-b border-slate-100 pb-2">
                      <div className="flex flex-col justify-between h-full text-[10px] text-slate-400 pr-2 font-mono">
                        {yAxisLabels.map((lbl, idx) => (
                          <span key={idx}>{lbl}</span>
                        ))}
                      </div>

                      {(dashboardData.multiLocationStock || [])
                        .filter((st) =>
                          selectedBranchFilter === "All Locations"
                            ? true
                            : st.code.toLowerCase() ===
                              selectedBranchFilter.toLowerCase()
                        )
                        .map((st) => (
                          <div
                            key={st.code}
                            className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group cursor-pointer"
                          >
                            <div className="w-full flex items-end justify-center gap-1.5 h-full">
                              <div
                                className="w-4 bg-[#0084FF] rounded-t-md group-hover:brightness-110 transition-all"
                                style={{ height: `${st.inStockHeightPct}%` }}
                                title={`In Stock: ${st.inStock.toLocaleString("en-IN")}`}
                              />
                              <div
                                className="w-4 bg-[#F59E0B] rounded-t-md group-hover:brightness-110 transition-all"
                                style={{ height: `${st.lowStockHeightPct}%` }}
                                title={`Low Stock: ${st.lowStock.toLocaleString("en-IN")}`}
                              />
                              <div
                                className="w-4 bg-[#EF4444] rounded-t-md group-hover:brightness-110 transition-all"
                                style={{ height: `${st.outOfStockHeightPct}%` }}
                                title={`Out of Stock: ${st.outOfStock.toLocaleString("en-IN")}`}
                              />
                            </div>
                            <span className="text-[11px] font-bold text-slate-700 truncate mt-1">
                              {st.name}
                            </span>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                      No store locations found in database.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-medium">
                  {dashboardData.highestCapacityStore &&
                  dashboardData.highestCapacityStore.units > 0
                    ? `${dashboardData.highestCapacityStore.name} holds the highest active stock capacity (${dashboardData.highestCapacityStore.units.toLocaleString(
                        "en-IN"
                      )} units)`
                    : "Store branch stock levels synced with database"}
                </span>
                <span className="font-bold text-[#0084FF] shrink-0">
                  Overall {dashboardData.overallInStockRate ?? 0}% In-Stock
                </span>
              </div>
            </div>

            {/* Bento Tile 8: Quick Actions Center (4 Cols) */}
            <div className="lg:col-span-4 bg-gradient-to-b from-white to-[#F8FAFD] border border-slate-100/90 rounded-[28px] p-6 sm:p-7 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Quick Actions
                  </h3>
                  <span className="bg-[#EBF5FF] text-[#0084FF] text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                    Instant Tools
                  </span>
                </div>

                <div className="space-y-2.5">
                  <Link
                    href="/admin/inventory?tab=transfers"
                    className="w-full bg-[#0084FF] hover:bg-[#0073E6] text-white text-xs font-bold py-3 px-4 rounded-2xl flex items-center justify-between transition-all shadow-md shadow-[#0084FF]/25 cursor-pointer active:scale-95 group"
                  >
                    <div className="flex items-center gap-2.5">
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>New Stock Transfer</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 opacity-70 group-hover:translate-x-1 transition-transform" />
                  </Link>

                  <Link
                    href="/admin/bulk-edit"
                    className="w-full bg-white hover:bg-slate-50 text-slate-800 hover:text-[#0084FF] border border-slate-200/80 text-xs font-bold py-3 px-4 rounded-2xl flex items-center justify-between transition-all shadow-xs cursor-pointer active:scale-95 group"
                  >
                    <div className="flex items-center gap-2.5">
                      <SlidersHorizontal className="w-4 h-4 text-[#0084FF] stroke-[2.5]" />
                      <span>Adjust Stock</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 opacity-40 group-hover:translate-x-1 transition-transform" />
                  </Link>

                  <Link
                    href="/admin/products?action=new"
                    className="w-full bg-white hover:bg-slate-50 text-slate-800 hover:text-[#0084FF] border border-slate-200/80 text-xs font-bold py-3 px-4 rounded-2xl flex items-center justify-between transition-all shadow-xs cursor-pointer active:scale-95 group"
                  >
                    <div className="flex items-center gap-2.5">
                      <Plus className="w-4 h-4 text-[#10B981] stroke-[2.5]" />
                      <span>Add New Product</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 opacity-40 group-hover:translate-x-1 transition-transform" />
                  </Link>

                  <Link
                    href="/admin/inventory"
                    className="w-full bg-white hover:bg-slate-50 text-slate-800 hover:text-[#0084FF] border border-slate-200/80 text-xs font-bold py-3 px-4 rounded-2xl flex items-center justify-between transition-all shadow-xs cursor-pointer active:scale-95 group"
                  >
                    <div className="flex items-center gap-2.5">
                      <Boxes className="w-4 h-4 text-[#8B5CF6] stroke-[2.5]" />
                      <span>Inventory Control</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 opacity-40 group-hover:translate-x-1 transition-transform" />
                  </Link>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-400 text-center font-medium">
                Press{" "}
                <kbd className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 shadow-2xs">
                  /
                </kbd>{" "}
                to jump to any sidebar page
              </div>
            </div>

            {/* Bento Tile 9: Inventory Value by Location Donut Chart (5 Cols) */}
            <div className="lg:col-span-5 bg-white border border-slate-100/90 rounded-[28px] p-6 sm:p-7 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Value by Location
                  </h3>
                  <span className="text-[11px] font-bold text-slate-400">
                    Total {dashboardData.valueByLocation?.formattedTotal ?? "₹0"}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center py-5 gap-6">
                  <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                      {(dashboardData.valueByLocation?.locations || []).map(
                        (loc) => (
                          <circle
                            key={loc.name}
                            cx="50"
                            cy="50"
                            r="38"
                            fill="transparent"
                            stroke={loc.color}
                            strokeWidth="18"
                            strokeDasharray={loc.dashArray}
                            strokeDashoffset={loc.dashOffset}
                          />
                        )
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-sm font-black text-slate-900 tracking-tight">
                        {dashboardData.valueByLocation?.formattedTotal ?? "₹0"}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        Total Value
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs flex-1 w-full">
                    {(dashboardData.valueByLocation?.locations || []).map(
                      (loc) => (
                        <div
                          key={loc.name}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="flex items-center gap-2 text-slate-700 font-bold text-xs">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: loc.color }}
                            />
                            {loc.name}
                          </span>
                          <span className="font-black text-slate-900 text-xs">
                            {loc.percentage}%{" "}
                            <span className="text-[10px] text-slate-400 font-normal font-mono">
                              ({loc.formattedValue})
                            </span>
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bento Tile 10: Inter-Store Transfers Feed (4 Cols) */}
            <div className="lg:col-span-4 bg-white border border-slate-100/90 rounded-[28px] p-6 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Live Store Transfers
                  </h3>
                  <Link
                    href="/admin/inventory?tab=transfers"
                    className="text-xs font-bold text-[#0084FF] hover:underline"
                  >
                    View All
                  </Link>
                </div>

                <div className="space-y-2.5 pt-3">
                  {dashboardData.recentTransfers &&
                  dashboardData.recentTransfers.length > 0 ? (
                    dashboardData.recentTransfers.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between p-3 rounded-2xl bg-[#F8FAFD] border border-slate-100 text-xs hover:border-slate-200 transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-slate-900 text-xs truncate">
                            {t.route}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {t.code}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              t.color === "emerald"
                                ? "bg-[#EAFBF3] text-[#059669] border border-[#A7F3D0]/70"
                                : t.color === "blue"
                                  ? "bg-[#EBF5FF] text-[#0084FF] border border-[#BFDBFE]/70"
                                  : "bg-[#FEF6E9] text-[#D97706] border border-[#FDE68A]/70"
                            }`}
                          >
                            {t.status}
                          </span>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {t.time}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-400">
                      No active store transfers
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bento Tile 11: Low Stock Alert Watchlist (3 Cols) */}
            <div className="lg:col-span-3 bg-white border border-slate-100/90 rounded-[28px] p-6 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Low Stock Alert
                  </h3>
                  <Link
                    href="/admin/inventory"
                    className="text-xs font-bold text-[#0084FF] hover:underline"
                  >
                    View
                  </Link>
                </div>

                <div className="space-y-3 pt-3">
                  {dashboardData.lowStockAlerts &&
                  dashboardData.lowStockAlerts.length > 0 ? (
                    dashboardData.lowStockAlerts.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 pr-1">
                          <div className="font-bold text-slate-800 text-xs truncate">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {item.loc}
                          </div>
                        </div>
                        <span className="bg-[#FEE2E2]/60 text-[#EF4444] border border-[#FECACA]/80 px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0">
                          {item.units}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="py-6 text-center text-xs text-slate-400">
                      All inventory healthy
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {prefs.showFeeds && (
          <>
            {/* Bento Tile 12: Top Selling Products Table (8 Cols) */}
            <div className="lg:col-span-8 bg-white border border-slate-100/90 rounded-[28px] p-6 sm:p-7 shadow-[0_8px_30px_rgba(15,35,80,0.04)] space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Top Selling Products
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Highest turnover items from recorded customer orders
                  </p>
                </div>
                <Link
                  href="/admin/top-products"
                  className="text-xs font-bold text-[#0084FF] hover:underline"
                >
                  View Full Sales Breakdown →
                </Link>
              </div>

              {(dashboardData.topSellingProducts || []).length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                      <tr>
                        <th className="py-2.5">Rank &amp; Product</th>
                        <th className="py-2.5">Total Sold</th>
                        <th className="py-2.5">Total Revenue</th>
                        <th className="py-2.5 text-right">Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {(dashboardData.topSellingProducts || []).map((p, idx) => (
                        <tr
                          key={p.sku}
                          className="hover:bg-[#F8FAFD] transition-colors"
                        >
                          <td className="py-3 pr-2">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-6 h-6 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                  idx === 0
                                    ? "bg-amber-100 text-amber-800 border border-amber-300"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {p.rank}
                              </span>
                              <div>
                                <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                                  <span className="truncate max-w-[200px]">
                                    {p.name}
                                  </span>
                                  {idx === 0 && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                      Best Seller
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {p.sku}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 font-bold text-slate-800 text-[11px] whitespace-nowrap">
                            <span>{p.sold}</span>
                          </td>
                          <td className="py-3 font-black text-slate-900 text-[11px] whitespace-nowrap">
                            {p.revenue}
                          </td>
                          <td className="py-3 text-right">
                            <svg
                              className="w-12 h-4 text-[#10B981] inline-block"
                              viewBox="0 0 48 16"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                            >
                              <path d="M0 14 Q 16 12, 24 6 T 48 2" />
                            </svg>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-400">
                  No completed order sales recorded yet.
                </div>
              )}
            </div>

            {/* Bento Tile 13: Recent Operational Activity Stream (4 Cols) */}
            <div className="lg:col-span-4 bg-white border border-slate-100/90 rounded-[28px] p-6 shadow-[0_8px_30px_rgba(15,35,80,0.04)] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight">
                    Recent Activity
                  </h3>
                </div>

                <div className="space-y-3.5 pt-3 text-[11px]">
                  {(dashboardData.recentActivity || []).length > 0 ? (
                    (dashboardData.recentActivity || []).map((act, i) => (
                      <div key={i} className="flex items-start gap-3">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${act.dot} mt-1 shrink-0 ring-4 ring-slate-50`}
                        />
                        <div>
                          <div className="font-semibold text-slate-800 leading-tight">
                            {act.action}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {act.time}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No recent operational activity recorded.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100">
                <span className="text-[11px] text-slate-400 font-medium">
                  Real-time operational activity stream across all branches.
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
