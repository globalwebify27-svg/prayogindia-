"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Building2,
  Phone,
  Mail,
  Search,
  ShoppingBag,
  Eye,
  RefreshCw,
  Package,
  Calendar,
  ExternalLink,
  X,
  IndianRupee,
  Repeat,
  FileText,
} from "lucide-react";
import type {
  B2BCustomerPurchaseProfile,
} from "@/app/api/admin/relationships/customers/route";

type SortKey = "spend" | "orders" | "recent" | "units";

export default function B2BCustomerHistoryPage() {
  const [customers, setCustomers] = useState<B2BCustomerPurchaseProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("spend");
  const [selectedCustomer, setSelectedCustomer] =
    useState<B2BCustomerPurchaseProfile | null>(null);

  const fetchCustomerHistory = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/relationships/customers");
      const json = await res.json();
      if (json.success && json.data?.customers) {
        setCustomers(json.data.customers);
      }
    } catch {
      // handled gracefully by empty state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/relationships/customers")
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && json.success && json.data?.customers) {
          setCustomers(json.data.customers);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.gstin && c.gstin.toLowerCase().includes(q)) ||
        c.productsPurchased.some(
          (p) =>
            p.productName.toLowerCase().includes(q) ||
            p.productSku.toLowerCase().includes(q),
        )
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "orders") return b.totalPurchases - a.totalPurchases;
      if (sortBy === "units") return b.totalUnits - a.totalUnits;
      if (sortBy === "recent") {
        return (b.lastPurchaseDate || "").localeCompare(
          a.lastPurchaseDate || "",
        );
      }
      return b.totalSpent - a.totalSpent;
    });
  }, [customers, searchQuery, sortBy]);

  const summary = useMemo(() => {
    const totalCustomers = customers.length;
    const repeatCustomers = customers.filter(
      (c) => c.totalPurchases > 1,
    ).length;
    const totalOrders = customers.reduce(
      (sum, c) => sum + c.totalPurchases,
      0,
    );
    const totalSpend = customers.reduce((sum, c) => sum + c.totalSpent, 0);
    const totalUnits = customers.reduce((sum, c) => sum + c.totalUnits, 0);
    const totalPending = customers.reduce(
      (sum, c) => sum + c.pendingAmount,
      0,
    );
    return {
      totalCustomers,
      repeatCustomers,
      totalOrders,
      totalSpend,
      totalUnits,
      totalPending,
    };
  }, [customers]);

  const formatINR = (amount: number) =>
    `₹${Math.round(amount || 0).toLocaleString("en-IN")}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            B2B Customer Purchase History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Complete purchase ledger for B2B &amp; institutional customers —
            order frequency, products bought, quantities, and total spend.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCustomerHistory}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
          />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              B2B Customers
            </span>
            <Building2 className="w-4 h-4 text-[#003E7E]" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {summary.totalCustomers}
          </div>
          <p className="text-[11px] text-emerald-600 font-medium mt-0.5">
            {summary.repeatCustomers} Repeat Buyers
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Purchases
            </span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-blue-600 mt-1">
            {summary.totalOrders}
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
            B2B orders placed
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total B2B Spend
            </span>
            <IndianRupee className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 font-mono tabular-nums break-words mt-1">
            {formatINR(summary.totalSpend)}
          </div>
          <p className="text-[11px] text-amber-600 font-medium mt-0.5 truncate">
            {formatINR(summary.totalPending)} Pending
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Units Purchased
            </span>
            <Package className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-purple-700 font-mono mt-1">
            {summary.totalUnits.toLocaleString("en-IN")}
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
            Hardware units delivered/ordered
          </p>
        </div>
      </div>

      {/* Search & Sort Controls */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search company, contact, phone, email, or product..."
            className="w-full bg-slate-50 border border-slate-200 pl-9 pr-4 py-2 rounded-lg text-xs font-medium text-slate-900 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs font-medium text-slate-500 shrink-0">
            Sort by:
          </span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <option value="spend">Highest Spend</option>
            <option value="orders">Most Purchases</option>
            <option value="units">Most Units</option>
            <option value="recent">Latest Purchase</option>
          </select>
        </div>
      </div>

      {/* Customer Purchase Directory */}
      <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            B2B Customers ({filteredCustomers.length})
          </h2>
          <span className="text-[11px] text-slate-500">
            Click any customer to inspect full purchase history
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading B2B customer purchase history...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No B2B customer purchase records found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredCustomers.map((cust) => {
              const topProducts = cust.productsPurchased.slice(0, 2);
              const extraProducts =
                cust.productsPurchased.length - topProducts.length;
              return (
                <div
                  key={cust.id}
                  onClick={() => setSelectedCustomer(cust)}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  {/* Customer Info */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        {cust.companyName}
                      </h3>
                      {cust.totalPurchases > 1 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                          <Repeat className="w-2.5 h-2.5" /> Repeat Buyer
                        </span>
                      )}
                      {cust.gstin && (
                        <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          GSTIN: {cust.gstin}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {cust.contactName}
                      </span>
                      {cust.phone && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {cust.phone}
                        </span>
                      )}
                      {cust.email && (
                        <span className="inline-flex items-center gap-1 text-[11px] max-w-[220px]">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{cust.email}</span>
                        </span>
                      )}
                    </div>

                    {/* Top Purchased Products Preview */}
                    {topProducts.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Purchased:
                        </span>
                        {topProducts.map((p, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-50 text-[#003E7E] border border-blue-200/70 max-w-[220px] truncate"
                          >
                            {p.productName} ({p.totalQuantity}x)
                          </span>
                        ))}
                        {extraProducts > 0 && (
                          <span className="text-[11px] font-semibold text-slate-500">
                            +{extraProducts} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right Metrics & Action */}
                  <div className="flex flex-wrap items-center gap-6 shrink-0">
                    <div className="text-left sm:text-right">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Purchases
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {cust.totalPurchases}{" "}
                        {cust.totalPurchases === 1 ? "Order" : "Orders"}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {cust.totalUnits} units total
                      </span>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Last Purchase
                      </span>
                      <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        {cust.lastPurchaseDate
                          ? new Date(cust.lastPurchaseDate).toLocaleDateString(
                              "en-IN",
                            )
                          : "—"}
                      </span>
                    </div>

                    <div className="text-left sm:text-right min-w-[110px]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Total Spent
                      </span>
                      <span className="text-sm font-bold font-mono text-slate-900">
                        {formatINR(cust.totalSpent)}
                      </span>
                      {cust.pendingAmount > 0 ? (
                        <span className="text-[10px] font-semibold text-rose-600 block">
                          {formatINR(cust.pendingAmount)} due
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-emerald-600 block">
                          All settled
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCustomer(cust);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#003E7E] hover:bg-[#002D5C] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>History</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Complete Customer Purchase History Drawer */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex justify-end"
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col"
          >
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70 flex items-start justify-between gap-4 sticky top-0 z-10">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedCustomer.companyName}
                  </h2>
                  {selectedCustomer.gstin && (
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-200/80 text-slate-700">
                      GSTIN: {selectedCustomer.gstin}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Contact: <strong>{selectedCustomer.contactName}</strong>
                  {selectedCustomer.phone ? ` • ${selectedCustomer.phone}` : ""}
                  {selectedCustomer.email ? ` • ${selectedCustomer.email}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* 4 Purchase Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Times Purchased
                  </span>
                  <span className="text-lg font-bold text-slate-900 mt-0.5 block">
                    {selectedCustomer.totalPurchases} Orders
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Total Units
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-blue-600 mt-0.5 block">
                    {selectedCustomer.totalUnits}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Total Spent
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums break-words text-slate-900 mt-0.5 block">
                    {formatINR(selectedCustomer.totalSpent)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Avg. Order Value
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums break-words text-emerald-600 mt-0.5 block">
                    {formatINR(selectedCustomer.avgOrderValue)}
                  </span>
                </div>
              </div>

              {/* Payment Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <span>
                  Paid:{" "}
                  <strong className="font-mono text-emerald-700">
                    {formatINR(selectedCustomer.paidAmount)}
                  </strong>{" "}
                  • Pending / Due:{" "}
                  <strong className="font-mono text-rose-600">
                    {formatINR(selectedCustomer.pendingAmount)}
                  </strong>
                </span>
                {selectedCustomer.firstPurchaseDate && (
                  <span className="text-slate-500">
                    Customer since{" "}
                    {new Date(
                      selectedCustomer.firstPurchaseDate,
                    ).toLocaleDateString("en-IN")}
                  </span>
                )}
              </div>

              {/* Products Purchased Summary Table */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Products Purchased ({selectedCustomer.productsPurchased.length})
                </h3>
                {selectedCustomer.productsPurchased.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No products purchased yet.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <tr>
                          <th className="py-2.5 px-3">Product</th>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3 text-center">
                            Times Ordered
                          </th>
                          <th className="py-2.5 px-3 text-center">
                            Total Qty
                          </th>
                          <th className="py-2.5 px-3 text-right">
                            Total Spent
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedCustomer.productsPurchased.map((prod, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {prod.productName}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-500">
                              {prod.productSku}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono">
                              {prod.timesOrdered}x
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">
                              {prod.totalQuantity}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                              {formatINR(prod.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Order-by-Order Purchase History */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Order-by-Order Purchase History (
                  {selectedCustomer.orders.length})
                </h3>
                {selectedCustomer.orders.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No orders recorded for this customer yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selectedCustomer.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                      >
                        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-xs text-slate-900">
                              #{ord.orderNumber}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
                              {ord.status}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                ord.paymentStatus === "PAID"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {ord.paymentStatus}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {new Date(ord.createdAt).toLocaleDateString(
                                "en-IN",
                              )}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-sm text-slate-900">
                              {formatINR(ord.totalAmount)}
                            </span>
                            <a
                              href={`/api/invoices/${ord.id}?format=html`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#003E7E] hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Invoice</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100 px-4">
                          {ord.items.map((it, idx) => (
                            <div
                              key={idx}
                              className="py-2 flex items-center justify-between text-xs"
                            >
                              <div className="min-w-0 pr-3">
                                <span className="font-medium text-slate-800">
                                  {it.productName}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400 ml-2">
                                  {it.productSku}
                                </span>
                              </div>
                              <div className="font-mono text-slate-700 shrink-0">
                                {it.quantity} × {formatINR(it.price)} ={" "}
                                <strong className="text-slate-900">
                                  {formatINR(it.quantity * it.price)}
                                </strong>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
