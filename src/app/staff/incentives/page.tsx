"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Award, Target, TrendingUp, CheckCircle2, Clock, RefreshCw, Users, Briefcase } from "lucide-react";

interface StaffIncentiveItem {
  id: string;
  basisProfit: number;
  incentivePct: number;
  incentiveAmount: number;
  paidAmount: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PAID" | "REVERSED";
  createdAt: string;
  order: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    salesChannel: string;
    status: string;
    createdAt: string;
  };
  payouts: Array<{
    id: string;
    amount: number;
    paymentMethod: string;
    referenceNumber: string | null;
    paidAt: string;
  }>;
}

interface AssignedInquiryItem {
  id: string;
  quoteNumber: string;
  companyName: string;
  customerName: string;
  customerPhone: string;
  grandTotal: number;
  status: string;
  inquiryStatus: string;
  createdAt: string;
}

interface StaffDashboardData {
  executive: { id: string; name: string; role: string };
  performance: {
    totalSales: number;
    b2bSales: number;
    walkInSales: number;
    thisMonthSales: number;
    monthlyTarget: number;
    achievementPct: number;
    ordersCount: number;
    customersCount: number;
    eligibleProfit: number;
    incentiveEarned: number;
    incentiveApproved: number;
    incentivePaid: number;
    pendingIncentive: number;
  };
  incentives: StaffIncentiveItem[];
  assignedInquiries: AssignedInquiryItem[];
}

export default function StaffIncentivesPage() {
  const [data, setData] = useState<StaffDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMyIncentives = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff/incentives", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Unable to load your incentive dashboard.");
        return;
      }
      setData(json.data);
    } catch {
      setErrorMsg("Network error loading your dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadMyIncentives();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMyIncentives]);

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Loading your sales &amp; incentive dashboard...
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-3">
        <p className="text-sm font-semibold text-red-600">{errorMsg || "Access denied."}</p>
        <button
          onClick={() => void loadMyIncentives()}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { executive, performance, incentives, assignedInquiries } = data;

  return (
    <div className="p-5 sm:p-7 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            My Sales &amp; Incentive Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {executive.name} · {executive.role.replace(/_/g, " ")} (B2B &amp; Walk-in Attribution Only)
          </p>
        </div>
        <button
          onClick={() => void loadMyIncentives()}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1.5 self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Attributed Sales</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            ₹{performance.totalSales.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-400">
            B2B: ₹{performance.b2bSales.toLocaleString("en-IN")} · Walk-in: ₹
            {performance.walkInSales.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Monthly Target</span>
            <Target className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            ₹{performance.monthlyTarget.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] font-semibold text-indigo-700">
            This Month: ₹{performance.thisMonthSales.toLocaleString("en-IN")} ({performance.achievementPct}%)
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Eligible Profit &amp; Earned</span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">
            ₹{performance.incentiveEarned.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-400">
            Eligible Profit: ₹{performance.eligibleProfit.toLocaleString("en-IN")} · Approved: ₹
            {performance.incentiveApproved.toLocaleString("en-IN")}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Paid / Pending &amp; Customers</span>
            <Users className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            ₹{performance.incentivePaid.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] font-semibold text-amber-700">
            Pending: ₹{performance.pendingIncentive.toLocaleString("en-IN")} · {performance.ordersCount} Orders ({performance.customersCount} Clients)
          </div>
        </div>
      </div>

      {/* Assigned B2B Inquiries */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">My Assigned B2B Inquiries &amp; Quotations</h2>
          </div>
          <span className="text-xs text-slate-400">{assignedInquiries.length} assigned</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                <th className="py-3 px-4">Quote #</th>
                <th className="py-3 px-4">Organization &amp; Contact</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Inquiry Status</th>
                <th className="py-3 px-4">Quote Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {assignedInquiries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No B2B inquiries assigned to you yet.
                  </td>
                </tr>
              ) : (
                assignedInquiries.map((inq) => (
                  <tr key={inq.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-slate-900">{inq.quoteNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{inq.companyName}</div>
                      <div className="text-[10px] text-slate-400">
                        {inq.customerName} · {inq.customerPhone}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">
                      ₹{inq.grandTotal.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                        {inq.inquiryStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {inq.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Incentive Ledger */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">My Incentive Ledger</h2>
          </div>
          <span className="text-xs text-slate-400">{incentives.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4 text-right">Order Amount</th>
                <th className="py-3 px-4 text-right">Eligible Profit</th>
                <th className="py-3 px-4 text-right">Rate</th>
                <th className="py-3 px-4 text-right">Incentive</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {incentives.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No incentives recorded yet.
                  </td>
                </tr>
              ) : (
                incentives.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {inc.order.orderNumber}
                      <div className="text-[10px] font-normal text-slate-400">
                        {new Date(inc.order.createdAt).toLocaleDateString("en-IN")}
                      </div>
                    </td>
                    <td className="py-3 px-4">{inc.order.salesChannel}</td>
                    <td className="py-3 px-4 text-right font-semibold">
                      ₹{inc.order.totalAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">
                      ₹{inc.basisProfit.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">{inc.incentivePct}%</td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-700">
                      ₹{inc.incentiveAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">
                      ₹{inc.paidAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {inc.status === "PAID" && (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        )}
                        {inc.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
