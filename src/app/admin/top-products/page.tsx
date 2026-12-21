"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  TrendingUp,
  Globe,
  Smartphone,
  Store,
  ShoppingBag,
  Search,
  RefreshCw,
  BarChart3,
} from "lucide-react";

type SalesMode = "all" | "website" | "mobile_app" | "walk_in" | "store_pickup";
type DateRange = "all" | "today" | "7d" | "30d" | "month";
type SortBy = "units_desc" | "revenue_desc" | "revenue_asc";

interface TopProductRow {
  rank: number;
  productId: string;
  name: string;
  sku: string;
  category: string;
  currentStock: number;
  ordersCount: number;
  unitsSold: number;
  revenue: number;
  sharePct: number;
  breakdown: {
    websiteUnits: number;
    websiteRevenue: number;
    mobileAppUnits: number;
    mobileAppRevenue: number;
    walkInUnits: number;
    walkInRevenue: number;
    storePickupUnits: number;
    storePickupRevenue: number;
  };
}

interface TopProductsSummary {
  totalProductsSold: number;
  totalUnitsSold: number;
  totalRevenue: number;
  channelTotals: {
    website: { units: number; revenue: number };
    mobile_app: { units: number; revenue: number };
    walk_in: { units: number; revenue: number };
    store_pickup: { units: number; revenue: number };
  };
}

const MODE_TABS: Array<{ id: SalesMode; label: string }> = [
  { id: "all", label: "All Modes" },
  { id: "website", label: "Website Online" },
  { id: "mobile_app", label: "Mobile App" },
  { id: "walk_in", label: "Store Walk-in POS" },
  { id: "store_pickup", label: "Store Pickup" },
];

export default function AdminTopProductsPage() {
  const [mode, setMode] = useState<SalesMode>("all");
  const [range, setRange] = useState<DateRange>("all");
  const [sortBy, setSortBy] = useState<SortBy>("units_desc");
  const [searchQuery, setSearchQuery] = useState("");
  const [products, setProducts] = useState<TopProductRow[]>([]);
  const [summary, setSummary] = useState<TopProductsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(
          `/api/admin/top-products?range=${range}&mode=${mode}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (json.success && json.data) {
          setProducts(json.data.products || []);
          setSummary(json.data.summary || null);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [range, mode]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? [...products]
      : products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
        );

    list.sort((a, b) => {
      if (sortBy === "revenue_desc") {
        return b.revenue - a.revenue || b.unitsSold - a.unitsSold;
      }
      if (sortBy === "revenue_asc") {
        return a.revenue - b.revenue || b.unitsSold - a.unitsSold;
      }
      return b.unitsSold - a.unitsSold || b.revenue - a.revenue;
    });

    return list.map((p, idx) => ({ ...p, rank: idx + 1 }));
  }, [products, searchQuery, sortBy]);

  const channelTotals = summary?.channelTotals;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Most Selling Products
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as DateRange)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-[#0084FF]"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="month">This Month</option>
          </select>

          <button
            type="button"
            onClick={() => void loadData(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#0084FF] ${
                refreshing ? "animate-spin" : ""
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Channel Mode Breakdown KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => setMode("website")}
          className={`bg-white border rounded-2xl p-4 shadow-2xs cursor-pointer transition-all ${
            mode === "website"
              ? "border-[#0084FF] ring-2 ring-[#0084FF]/20"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              Website Online
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#0084FF] flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900">
            {(channelTotals?.website.units ?? 0).toLocaleString("en-IN")}{" "}
            <span className="text-xs font-semibold text-slate-400">Units</span>
          </div>
          <div className="text-xs font-bold text-[#0084FF] mt-0.5">
            ₹{(channelTotals?.website.revenue ?? 0).toLocaleString("en-IN")}
          </div>
        </div>

        <div
          onClick={() => setMode("mobile_app")}
          className={`bg-white border rounded-2xl p-4 shadow-2xs cursor-pointer transition-all ${
            mode === "mobile_app"
              ? "border-emerald-500 ring-2 ring-emerald-500/20"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Mobile App</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900">
            {(channelTotals?.mobile_app.units ?? 0).toLocaleString("en-IN")}{" "}
            <span className="text-xs font-semibold text-slate-400">Units</span>
          </div>
          <div className="text-xs font-bold text-emerald-600 mt-0.5">
            ₹{(channelTotals?.mobile_app.revenue ?? 0).toLocaleString("en-IN")}
          </div>
        </div>

        <div
          onClick={() => setMode("walk_in")}
          className={`bg-white border rounded-2xl p-4 shadow-2xs cursor-pointer transition-all ${
            mode === "walk_in"
              ? "border-amber-500 ring-2 ring-amber-500/20"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              Store Walk-in POS
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900">
            {(channelTotals?.walk_in.units ?? 0).toLocaleString("en-IN")}{" "}
            <span className="text-xs font-semibold text-slate-400">Units</span>
          </div>
          <div className="text-xs font-bold text-amber-600 mt-0.5">
            ₹{(channelTotals?.walk_in.revenue ?? 0).toLocaleString("en-IN")}
          </div>
        </div>

        <div
          onClick={() => setMode("store_pickup")}
          className={`bg-white border rounded-2xl p-4 shadow-2xs cursor-pointer transition-all ${
            mode === "store_pickup"
              ? "border-purple-500 ring-2 ring-purple-500/20"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              Store Pickup
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-black text-slate-900">
            {(channelTotals?.store_pickup.units ?? 0).toLocaleString("en-IN")}{" "}
            <span className="text-xs font-semibold text-slate-400">Units</span>
          </div>
          <div className="text-xs font-bold text-purple-600 mt-0.5">
            ₹{(channelTotals?.store_pickup.revenue ?? 0).toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {/* Mode Filter Tabs + Search */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl overflow-x-auto scrollbar-none">
          {MODE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                mode === tab.id
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-[#0084FF]"
          >
            <option value="units_desc">Sort: Most Units</option>
            <option value="revenue_desc">Sort: Highest Revenue</option>
            <option value="revenue_asc">Sort: Lowest Revenue</option>
          </select>

          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product name, SKU, category..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0084FF]"
            />
          </div>
        </div>
      </div>

      {/* Ranked Most Selling Products Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <TrendingUp className="w-4 h-4 text-[#0084FF]" />
            <span>
              {filteredProducts.length} Products •{" "}
              {(summary?.totalUnitsSold ?? 0).toLocaleString("en-IN")} Units • ₹
              {(summary?.totalRevenue ?? 0).toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Loading sales analytics...
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No product sales found for the selected mode and date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-4">Rank &amp; Product</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Units Sold</th>
                  <th className="p-4">Mode Breakdown</th>
                  <th className="p-4 text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => (
                  <tr
                    key={p.productId}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-7 h-7 rounded-full font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                            p.rank === 1
                              ? "bg-amber-100 text-amber-800 border border-amber-300"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {String(p.rank).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span>{p.name}</span>
                            {p.rank === 1 && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                #1 Best Seller
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {p.sku}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="p-4 text-slate-600 font-medium">
                      {p.category}
                    </td>

                    <td className="p-4">
                      <div className="font-black text-slate-900 text-sm">
                        {p.unitsSold.toLocaleString("en-IN")}{" "}
                        <span className="text-[11px] font-semibold text-slate-400">
                          Units
                        </span>
                      </div>
                    </td>

                    <td className="p-4">
                      <div className="flex flex-wrap gap-1.5">
                        {p.breakdown.websiteUnits > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/80 text-[10px] font-bold">
                            Web: {p.breakdown.websiteUnits}
                          </span>
                        )}
                        {p.breakdown.mobileAppUnits > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold">
                            App: {p.breakdown.mobileAppUnits}
                          </span>
                        )}
                        {p.breakdown.walkInUnits > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 text-[10px] font-bold">
                            Walk-in: {p.breakdown.walkInUnits}
                          </span>
                        )}
                        {p.breakdown.storePickupUnits > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200/80 text-[10px] font-bold">
                            Pickup: {p.breakdown.storePickupUnits}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="p-4 text-right font-black text-slate-900 text-sm whitespace-nowrap">
                      ₹{p.revenue.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
