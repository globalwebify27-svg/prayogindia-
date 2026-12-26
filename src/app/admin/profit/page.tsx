"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { RefreshCw, Search, ArrowRight, AlertTriangle, ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import {
  TablePagination,
  paginateRows,
} from "@/components/admin/TablePagination";

interface ProfitOrderItem {
  id: string;
  productName: string;
  quantity: number;
  originalUnitPrice: number;
  discountPct: number;
  discountAmount: number;
  soldPrice: number;
  purchasePriceSnapshot: number;
  minSellingPriceSnapshot: number | null;
  lineNetProfit: number;
  approvedByAdminId: string | null;
}

interface ProfitOrderRow {
  id: string;
  orderNumber: string;
  salesChannel?: string;
  customerName: string;
  customerType: string;
  storeLocation: string;
  salesExecutive: string;
  date: string;
  sellingPrice: number;
  purchaseCost: number;
  shippingCost: number;
  additionalCharges: number;
  grossProfit: number;
  netProfit: number;
  profitMarginPct: number;
  isNegativeProfit: boolean;
  incentivePct: number;
  incentiveAmount: number;
  category: string;
  items?: ProfitOrderItem[];
}

interface ProfitTotals {
  totalRevenue: number;
  totalPurchaseCost: number;
  totalShippingCost: number;
  totalAdditionalCharges: number;
  totalNetProfit: number;
  totalIncentives: number;
  overallMarginPct: number;
}

interface FilterOption {
  id: string;
  name: string;
}

export default function AdminProfitPage() {
  const [orders, setOrders] = useState<ProfitOrderRow[]>([]);
  const [totals, setTotals] = useState<ProfitTotals>({
    totalRevenue: 0,
    totalPurchaseCost: 0,
    totalShippingCost: 0,
    totalAdditionalCharges: 0,
    totalNetProfit: 0,
    totalIncentives: 0,
    overallMarginPct: 0,
  });
  const [executives, setExecutives] = useState<FilterOption[]>([]);
  const [categories, setCategories] = useState<FilterOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [executiveId, setExecutiveId] = useState("ALL");
  const [categoryId, setCategoryId] = useState("ALL");
  const [customerType, setCustomerType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());

  const toggleExpandOrder = (id: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const loadProfitData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (executiveId !== "ALL") params.set("executiveId", executiveId);
      if (categoryId !== "ALL") params.set("categoryId", categoryId);
      if (customerType !== "ALL") params.set("customerType", customerType);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/admin/profit?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Failed to load profit data.");
        setOrders([]);
        return;
      }
      setOrders(json.data?.orders || []);
      setTotals(
        json.data?.totals || {
          totalRevenue: 0,
          totalPurchaseCost: 0,
          totalShippingCost: 0,
          totalAdditionalCharges: 0,
          totalNetProfit: 0,
          totalIncentives: 0,
          overallMarginPct: 0,
        },
      );
      setExecutives(json.data?.filters?.executives || []);
      setCategories(json.data?.filters?.categories || []);
      setPage(1);
    } catch {
      setErrorMsg("Network error loading profit report.");
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, executiveId, categoryId, customerType, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProfitData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadProfitData]);

  // Compute real top executive from live DB rows
  const topExec = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const row of orders) {
      if (row.salesExecutive && row.salesExecutive !== "Direct Website") {
        map.set(row.salesExecutive, (map.get(row.salesExecutive) || 0) + row.netProfit);
      }
    }
    let bestName = "—";
    let bestProfit = 0;
    for (const [name, profit] of map.entries()) {
      if (profit > bestProfit) {
        bestProfit = profit;
        bestName = name;
      }
    }
    return { name: bestName, profit: Math.round(bestProfit * 100) / 100 };
  }, [orders]);

  const paginatedOrders = paginateRows(orders, page, pageSize);

  return (
    <div className="p-5 sm:p-7 space-y-5 animate-in fade-in duration-300 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Order Profit &amp; Margins
            </h1>
            <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
              Live Database Ledger
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Net Profit = Selling Price − Historical Purchase Cost − Shipping − Additional Charges.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadProfitData()}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/admin/incentives"
            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5"
          >
            <span>Manage Rules &amp; Payouts</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-4 py-3 rounded-xl flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Billed Revenue
          </span>
          <div className="text-2xl font-bold text-slate-900">
            ₹{totals.totalRevenue.toLocaleString("en-IN")}
          </div>
          <span className="text-[11px] text-slate-400">
            Across {orders.length} active orders
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Purchase Cost
          </span>
          <div className="text-2xl font-bold text-slate-900">
            ₹{totals.totalPurchaseCost.toLocaleString("en-IN")}
          </div>
          <span className="text-[11px] text-slate-400">
            + ₹{totals.totalShippingCost.toLocaleString("en-IN")} shipping · ₹
            {totals.totalAdditionalCharges.toLocaleString("en-IN")} charges
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Net Profit
          </span>
          <div
            className={`text-2xl font-bold ${
              totals.totalNetProfit < 0 ? "text-red-600" : "text-emerald-600"
            }`}
          >
            ₹{totals.totalNetProfit.toLocaleString("en-IN")}
          </div>
          <span className="text-[11px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded inline-block">
            {totals.overallMarginPct}% margin
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Top Profit Contributor
          </span>
          <div className="text-lg font-bold text-slate-900 truncate">{topExec.name}</div>
          <span className="text-[11px] text-slate-500">
            ₹{topExec.profit.toLocaleString("en-IN")} net profit · ₹
            {totals.totalIncentives.toLocaleString("en-IN")} total incentives
          </span>
        </div>
      </div>

      {/* Server-side Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, phone..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={executiveId}
          onChange={(e) => setExecutiveId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Executives</option>
          {executives.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
        <select
          value={customerType}
          onChange={(e) => setCustomerType(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="ALL">All Channels</option>
          <option value="B2B">B2B</option>
          <option value="WALK_IN">Walk-in POS</option>
          <option value="PHONE_CALL">Phone Call</option>
          <option value="B2C">B2C / Online</option>
        </select>
        <div className="flex gap-1.5">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-1/2 px-2 py-2 text-[11px] border border-slate-200 rounded-lg"
            title="Start Date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-1/2 px-2 py-2 text-[11px] border border-slate-200 rounded-lg"
            title="End Date"
          />
        </div>
      </div>

      {/* Profit Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Order &amp; Date</th>
                <th className="py-3 px-4">Customer &amp; Type</th>
                <th className="py-3 px-4">Executive</th>
                <th className="py-3 px-4 text-right">Selling</th>
                <th className="py-3 px-4 text-right">Purchase</th>
                <th className="py-3 px-4 text-right">Ship + Charges</th>
                <th className="py-3 px-4 text-right">Net Profit</th>
                <th className="py-3 px-4 text-right">Margin</th>
                <th className="py-3 px-4 text-right">Incentive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Loading live profit ledger...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No matching orders found for the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedOrders.slice.map((ord) => {
                  const isExpanded = expandedOrderIds.has(ord.id);
                  const hasItems = Array.isArray(ord.items) && ord.items.length > 0;
                  return (
                    <React.Fragment key={ord.id}>
                      <tr
                        onClick={() => hasItems && toggleExpandOrder(ord.id)}
                        className={`hover:bg-slate-50/70 ${hasItems ? "cursor-pointer" : ""}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            {hasItems ? (
                              isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )
                            ) : null}
                            <div>
                              <div className="font-bold text-slate-900">{ord.orderNumber}</div>
                              <div className="text-[11px] text-slate-400">{ord.date}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">{ord.customerName}</div>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                            {ord.customerType} · {ord.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {ord.salesExecutive}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900">
                          ₹{ord.sellingPrice.toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600">
                          ₹{ord.purchaseCost.toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-500">
                          ₹{(ord.shippingCost + ord.additionalCharges).toLocaleString("en-IN")}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-bold ${
                            ord.netProfit < 0
                              ? "text-red-600"
                              : ord.netProfit === 0
                                ? "text-slate-500"
                                : "text-emerald-600"
                          }`}
                        >
                          ₹{ord.netProfit.toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              ord.profitMarginPct < 0
                                ? "bg-red-50 text-red-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {ord.profitMarginPct}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="font-semibold text-slate-900">
                            ₹{ord.incentiveAmount.toLocaleString("en-IN")}
                          </div>
                          {ord.incentivePct > 0 && (
                            <div className="text-[10px] text-slate-400">{ord.incentivePct}%</div>
                          )}
                        </td>
                      </tr>
                      {isExpanded && hasItems && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={9} className="px-6 py-3">
                            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                              <table className="w-full text-[11px]">
                                <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200">
                                  <tr>
                                    <th className="py-2 px-3 text-left">Product</th>
                                    <th className="py-2 px-3 text-right">Qty</th>
                                    <th className="py-2 px-3 text-right">List</th>
                                    <th className="py-2 px-3 text-right">Disc %</th>
                                    <th className="py-2 px-3 text-right">Sold Price</th>
                                    <th className="py-2 px-3 text-right">Purchase</th>
                                    <th className="py-2 px-3 text-right">Floor</th>
                                    <th className="py-2 px-3 text-right">Line Profit</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {ord.items!.map((it) => (
                                    <tr key={it.id}>
                                      <td className="py-2 px-3 font-medium text-slate-800">
                                        {it.productName}
                                        {it.approvedByAdminId && (
                                          <span className="ml-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9.5px] font-bold">
                                            <ShieldCheck className="w-2.5 h-2.5" />
                                            Admin Approved
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right">{it.quantity}</td>
                                      <td className="py-2 px-3 text-right text-slate-500">
                                        ₹{it.originalUnitPrice.toLocaleString("en-IN")}
                                      </td>
                                      <td className="py-2 px-3 text-right text-amber-700 font-semibold">
                                        {it.discountPct > 0 ? `${it.discountPct}%` : "—"}
                                      </td>
                                      <td className="py-2 px-3 text-right font-semibold text-slate-900">
                                        ₹{it.soldPrice.toLocaleString("en-IN")}
                                      </td>
                                      <td className="py-2 px-3 text-right text-slate-600">
                                        ₹{it.purchasePriceSnapshot.toLocaleString("en-IN")}
                                      </td>
                                      <td className="py-2 px-3 text-right text-blue-700">
                                        {it.minSellingPriceSnapshot !== null
                                          ? `₹${it.minSellingPriceSnapshot.toLocaleString("en-IN")}`
                                          : "—"}
                                      </td>
                                      <td
                                        className={`py-2 px-3 text-right font-bold ${
                                          it.lineNetProfit < 0
                                            ? "text-red-600"
                                            : "text-emerald-600"
                                        }`}
                                      >
                                        ₹{it.lineNetProfit.toLocaleString("en-IN")}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          currentPage={paginatedOrders.currentPage}
          totalPages={paginatedOrders.totalPages}
          totalItems={paginatedOrders.totalItems}
          startIndex={paginatedOrders.startIndex}
          endIndex={paginatedOrders.endIndex}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          className="px-4 py-3"
        />
      </div>
    </div>
  );
}
