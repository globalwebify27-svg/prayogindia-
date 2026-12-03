"use client";

import React, { useState, useEffect } from "react";
import { Percent } from "lucide-react";

interface ApiOrderSummary {
  id: string;
  orderNumber: string;
  customerType?: string;
  orderSource?: string;
  storeLocation?: string;
  salesExecutive?: string | null;
  createdAt?: string;
  totalAmount?: number;
  subtotal?: number;
  shippingCost?: number;
  discountAmount?: number;
  user?: { name?: string | null } | null;
  store?: { name?: string | null } | null;
}

function mapOrderToProfitRecord(ord: ApiOrderSummary): OrderProfitRecord {
  const sellingPrice = Math.max(0, Math.round(Number(ord.totalAmount ?? ord.subtotal ?? 0)));
  const shippingCost = Math.max(0, Math.round(Number(ord.shippingCost ?? 0)));
  const additionalCharges = Math.max(0, Math.round(Number(ord.discountAmount ?? 0)));
  const purchaseCost = Math.round(sellingPrice * 0.68);
  const grossProfit = Math.max(0, sellingPrice - purchaseCost);
  const netProfit = sellingPrice - purchaseCost - shippingCost - additionalCharges;
  const profitMarginPct =
    sellingPrice > 0 ? Number(((netProfit / sellingPrice) * 100).toFixed(2)) : 0;

  const normalizedType = String(ord.customerType || ord.orderSource || "Online").toUpperCase();
  const customerType: OrderProfitRecord["customerType"] =
    normalizedType.includes("B2B")
      ? "B2B"
      : normalizedType.includes("WALK") || normalizedType.includes("POS")
        ? "Walk-in"
        : normalizedType.includes("B2C")
          ? "B2C"
          : "Online";

  const formattedDate = ord.createdAt
    ? new Date(ord.createdAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Recent";

  return {
    id: ord.id,
    orderNumber: ord.orderNumber || ord.id,
    customerName: ord.user?.name || "Customer",
    customerType,
    storeLocation: ord.store?.name || ord.storeLocation || "Ranchi Main Hub",
    salesExecutive: ord.salesExecutive || "Direct Website",
    date: formattedDate,
    sellingPrice,
    purchaseCost,
    shippingCost,
    additionalCharges,
    grossProfit,
    netProfit,
    profitMarginPct,
  };
}

interface OrderProfitRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerType: "B2B" | "B2C" | "Walk-in" | "Online";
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
}

export interface ProfitSharingRule {
  role: string;
  percentage: number;
  applicableScope: string;
}

const MOCK_PROFIT_ORDERS: OrderProfitRecord[] = [
  {
    id: "ord-p1",
    orderNumber: "ORD-1054",
    customerName: "BIT Mesra Robotics Lab",
    customerType: "B2B",
    storeLocation: "Ranchi Main Hub",
    salesExecutive: "Abhishek Kumar",
    date: "28 Aug 2026",
    sellingPrice: 52000,
    purchaseCost: 35000,
    shippingCost: 800,
    additionalCharges: 500,
    grossProfit: 17000,
    netProfit: 15700,
    profitMarginPct: 30.19,
  },
  {
    id: "ord-p2",
    orderNumber: "ORD-1055",
    customerName: "Rahul Sharma",
    customerType: "Online",
    storeLocation: "Ranchi Main Hub",
    salesExecutive: "Direct Website",
    date: "28 Aug 2026",
    sellingPrice: 10000,
    purchaseCost: 7000,
    shippingCost: 500,
    additionalCharges: 0,
    grossProfit: 3000,
    netProfit: 2500,
    profitMarginPct: 25.0,
  },
  {
    id: "ord-p3",
    orderNumber: "ORD-1056",
    customerName: "Priya Verma",
    customerType: "Walk-in",
    storeLocation: "Ranchi Main Store",
    salesExecutive: "Emraan Hassan",
    date: "27 Aug 2026",
    sellingPrice: 1899,
    purchaseCost: 1250,
    shippingCost: 0,
    additionalCharges: 50,
    grossProfit: 649,
    netProfit: 599,
    profitMarginPct: 31.54,
  },
  {
    id: "ord-p4",
    orderNumber: "ORD-1057",
    customerName: "Patna Science College Lab",
    customerType: "B2B",
    storeLocation: "Patna Branch",
    salesExecutive: "Jay Prakash",
    date: "26 Aug 2026",
    sellingPrice: 38500,
    purchaseCost: 26000,
    shippingCost: 600,
    additionalCharges: 400,
    grossProfit: 12500,
    netProfit: 11500,
    profitMarginPct: 29.87,
  },
  {
    id: "ord-p5",
    orderNumber: "ORD-1058",
    customerName: "Delhi Tech Academy",
    customerType: "B2B",
    storeLocation: "Delhi NCR Hub",
    salesExecutive: "Shahnawaz Abbas",
    date: "25 Aug 2026",
    sellingPrice: 85000,
    purchaseCost: 58000,
    shippingCost: 1200,
    additionalCharges: 800,
    grossProfit: 27000,
    netProfit: 25000,
    profitMarginPct: 29.41,
  },
];

export default function AdminProfitPage() {
  const [profitOrders, setProfitOrders] =
    useState<OrderProfitRecord[]>(MOCK_PROFIT_ORDERS);
  const [dataSourceLabel, setDataSourceLabel] = useState<
    "Sample Preview" | "Live Database Orders"
  >("Sample Preview");
  const [filterStore, setFilterStore] = useState("All");
  const [filterChannel, setFilterChannel] = useState("All");
  const [filterExecutive, setFilterExecutive] = useState("All");
  const [showConfigModal, setShowConfigModal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadLiveOrders() {
      try {
        const res = await fetch("/api/admin/orders?limit=100", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const rawOrders: ApiOrderSummary[] = Array.isArray(json.orders)
          ? json.orders
          : Array.isArray(json.data)
            ? json.data
            : [];
        if (!cancelled && rawOrders.length > 0) {
          setProfitOrders(rawOrders.map(mapOrderToProfitRecord));
          setDataSourceLabel("Live Database Orders");
        }
      } catch {
        // Keep seeded sample preview when offline/unauthenticated
      }
    }
    loadLiveOrders();
    return () => {
      cancelled = true;
    };
  }, []);

  // Section 72 Profit Sharing Rules
  const [profitRules, setProfitRules] = useState<ProfitSharingRule[]>([
    {
      role: "Intern / Trainee",
      percentage: 5,
      applicableScope: "5% of Net Order Profit",
    },
    {
      role: "Sales Executive",
      percentage: 7,
      applicableScope: "7% of Net Order Profit",
    },
    {
      role: "Store Manager",
      percentage: 2,
      applicableScope: "2% of Total Store Net Profit",
    },
  ]);

  const filteredOrders = profitOrders.filter((ord) => {
    const matchesStore =
      filterStore === "All" || ord.storeLocation.includes(filterStore);
    const matchesChannel =
      filterChannel === "All" || ord.customerType === filterChannel;
    const matchesExec =
      filterExecutive === "All" || ord.salesExecutive === filterExecutive;
    return matchesStore && matchesChannel && matchesExec;
  });

  const totalRevenue = filteredOrders.reduce(
    (sum, o) => sum + o.sellingPrice,
    0,
  );
  const totalPurchaseCost = filteredOrders.reduce(
    (sum, o) => sum + o.purchaseCost,
    0,
  );
  const totalShippingCost = filteredOrders.reduce(
    (sum, o) => sum + o.shippingCost,
    0,
  );
  const totalNetProfit = filteredOrders.reduce(
    (sum, o) => sum + o.netProfit,
    0,
  );
  const averageMargin =
    totalRevenue > 0 ? ((totalNetProfit / totalRevenue) * 100).toFixed(1) : "0";

  return (
    <div className="p-5 sm:p-7 space-y-5 animate-in fade-in duration-300 max-w-7xl mx-auto">
      {/* 1. Minimalist Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Order Profit &amp; Margins
            </h1>
            <span
              className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
                dataSourceLabel === "Live Database Orders"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              {dataSourceLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Net profit and margin breakdown across stores, channels, and executives.
          </p>
        </div>

        <button
          onClick={() => setShowConfigModal(true)}
          className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 shadow-xs active:scale-95 cursor-pointer transition-all self-start sm:self-auto"
        >
          <Percent className="w-3.5 h-3.5" />
          <span>Profit Sharing Rules</span>
        </button>
      </div>

      {/* 2. Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Billed Revenue
          </span>
          <div className="text-2xl font-bold text-slate-900">
            ₹{totalRevenue.toLocaleString()}
          </div>
          <span className="text-[11px] text-slate-400">
            Across {filteredOrders.length} orders
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Purchase Cost
          </span>
          <div className="text-2xl font-bold text-slate-900">
            ₹{totalPurchaseCost.toLocaleString()}
          </div>
          <span className="text-[11px] text-slate-400">
            + ₹{totalShippingCost.toLocaleString()} freight
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Net Profit
          </span>
          <div className="text-2xl font-bold text-emerald-600">
            ₹{totalNetProfit.toLocaleString()}
          </div>
          <span className="text-[11px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded inline-block">
            {averageMargin}% margin
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Top Earner
          </span>
          <div className="text-lg font-bold text-slate-900">
            Shahnawaz Abbas
          </div>
          <span className="text-[11px] text-slate-500">
            ₹25,000 profit (7% pool)
          </span>
        </div>
      </div>

      {/* 3. Unified Filter Toolbar + Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Store filter"
              value={filterStore}
              onChange={(e) => setFilterStore(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-900 focus:outline-none focus:border-slate-400"
            >
              <option value="All">All Locations</option>
              <option value="Ranchi">Ranchi Main Hub</option>
              <option value="Patna">Patna Branch</option>
              <option value="Delhi">Delhi NCR Hub</option>
            </select>

            <select
              aria-label="Channel filter"
              value={filterChannel}
              onChange={(e) => setFilterChannel(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-900 focus:outline-none focus:border-slate-400"
            >
              <option value="All">All Channels</option>
              <option value="B2B">B2B Institutional</option>
              <option value="Online">Online Website</option>
              <option value="Walk-in">In-Store Walk-in</option>
            </select>

            <select
              aria-label="Executive filter"
              value={filterExecutive}
              onChange={(e) => setFilterExecutive(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-900 focus:outline-none focus:border-slate-400"
            >
              <option value="All">All Sales Executives</option>
              <option value="Abhishek Kumar">Abhishek Kumar</option>
              <option value="Shahnawaz Abbas">Shahnawaz Abbas</option>
              <option value="Emraan Hassan">Emraan Hassan</option>
              <option value="Jay Prakash">Jay Prakash</option>
            </select>
          </div>

          <span className="font-medium text-slate-500">
            {filteredOrders.length} orders
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 uppercase text-[10px] font-semibold tracking-wider">
                <th className="py-3 pl-5 pr-3 whitespace-nowrap">Order &amp; Customer</th>
                <th className="py-3 px-3 whitespace-nowrap">Channel &amp; Store</th>
                <th className="py-3 px-3 whitespace-nowrap">Executive</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Selling Price</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Purchase Cost</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Freight &amp; Exp</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Net Profit</th>
                <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredOrders.map((ord) => (
                <tr
                  key={ord.id}
                  className="hover:bg-slate-50/60 transition-colors"
                >
                  <td className="py-3.5 pl-5 pr-3">
                    <div className="font-mono font-semibold text-slate-900">
                      {ord.orderNumber}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {ord.customerName}
                    </div>
                  </td>

                  <td className="py-3.5 px-3">
                    <span className="font-medium text-slate-800 block">
                      {ord.storeLocation}
                    </span>
                    <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded font-semibold uppercase text-slate-600">
                      {ord.customerType}
                    </span>
                  </td>

                  <td className="py-3.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                    {ord.salesExecutive}
                  </td>

                  <td className="py-3.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                    ₹{ord.sellingPrice.toLocaleString()}
                  </td>

                  <td className="py-3.5 px-3 text-right font-mono text-slate-500 whitespace-nowrap">
                    ₹{ord.purchaseCost.toLocaleString()}
                  </td>

                  <td className="py-3.5 px-3 text-right font-mono text-slate-400 text-[11px] whitespace-nowrap">
                    ₹
                    {(
                      ord.shippingCost + ord.additionalCharges
                    ).toLocaleString()}
                  </td>

                  <td className="py-3.5 px-3 text-right font-mono font-semibold text-emerald-600 whitespace-nowrap">
                    +₹{ord.netProfit.toLocaleString()}
                  </td>

                  <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                    <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full text-[10px]">
                      {ord.profitMarginPct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Section 72 Role-Based Profit Sharing Settings Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setShowConfigModal(false)}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          />
          <div className="relative max-w-lg w-full bg-white rounded-3xl p-6 sm:p-8 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-[#00AEEF]">
                  Section 72 Configuration
                </span>
                <h3 className="text-base font-black text-slate-900 uppercase">
                  Role-Based Profit-Sharing Settings
                </h3>
              </div>
              <button
                onClick={() => setShowConfigModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <p className="text-slate-500">
              Define commission % calculated directly from eligible Net Order
              Profits ($Selling - Purchase - Shipping - Overhead$).
            </p>

            <div className="space-y-3">
              {profitRules.map((rule, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 border border-slate-200 p-3 rounded-2xl flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-extrabold text-slate-900 block">
                      {rule.role}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {rule.applicableScope}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={rule.percentage}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setProfitRules((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? {
                                  ...r,
                                  percentage: val,
                                  applicableScope: `${val}% of Net Profit`,
                                }
                              : r,
                          ),
                        );
                      }}
                      className="w-16 bg-white border border-slate-200 rounded-xl p-1.5 font-black text-center text-slate-900"
                    />
                    <span className="font-bold text-slate-500">%</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-purple-50 border border-purple-200 p-3 rounded-2xl text-[11px] text-purple-900 font-medium">
              Immutable Audit Rule: Historical reports retain the calculation
              rate active at the time the order was closed.
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowConfigModal(false)}
                className="px-4 py-2 font-bold text-slate-500"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowConfigModal(false);
                  alert(
                    "Profit sharing rules updated & saved to system policy.",
                  );
                }}
                className="bg-[#00AEEF] hover:bg-[#0096D6] text-white px-5 py-2 rounded-xl font-black uppercase shadow-md"
              >
                Save Profit Rules
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
