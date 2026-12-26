"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  CheckCircle2,
  XCircle,
  Plus,
  RefreshCw,
  DollarSign,
  Sliders,
  Users,
  FileText,
  Download,
  UserPlus,
  Trash2,
} from "lucide-react";
import {
  AssignExecutiveModal,
  CreateIncentiveRuleModal,
  IncentiveRuleTypeOption,
  RecordPayoutModal,
} from "@/components/admin/incentives/IncentiveModals";
import {
  TablePagination,
  paginateRows,
} from "@/components/admin/TablePagination";

interface IncentiveRuleRow {
  id: string;
  name: string;
  ruleType:
    | "PERCENTAGE"
    | "FIXED_AMOUNT"
    | "CATEGORY_WISE"
    | "PRODUCT_WISE"
    | "ROLE_WISE"
    | "SLAB_TIERED";
  percentage: number | null;
  fixedAmount: number | null;
  targetRole: string | null;
  priority: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  category?: { id: string; name: string } | null;
  product?: { id: string; name: string; sku: string } | null;
  staffUser?: { id: string; name: string; role: string } | null;
}

interface ExecutiveStatRow {
  id: string;
  name: string;
  role: string;
  storeName: string;
  monthlyTarget: number;
  achievedSales: number;
  execProfit: number;
  earnedIncentive: number;
  paidIncentive: number;
  pendingIncentive: number;
  ordersCount: number;
  customersCount: number;
  profitMarginPct?: number;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  date: string;
  status: string;
  paymentStatus: string;
  channel: string;
  channelLabel?: string;
  isDirectOnline?: boolean;
  salesExecutiveId: string | null;
  executiveName: string;
  clientName: string;
  sellingPrice: number;
  purchaseCost: number;
  shippingCost: number;
  additionalExpenses: number;
  netProfit: number;
  profitMarginPct: number;
  incentiveAmount: number;
  paidIncentive: number;
  category: string;
}

interface IncentiveRecordRow {
  id: string;
  basisProfit: number;
  incentivePct: number;
  incentiveAmount: number;
  paidAmount: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PARTIALLY_PAID" | "PAID" | "REVERSED";
  createdAt: string;
  rejectedReason?: string | null;
  reversedReason?: string | null;
  order: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    status: string;
    user?: { name?: string | null } | null;
  };
  staffUser: { id: string; name: string; role: string };
  rule?: { id: string; name: string; ruleType: string } | null;
  payouts: Array<{
    id: string;
    amount: number;
    paymentMethod: string;
    referenceNumber: string | null;
    paidAt: string;
  }>;
}

interface IncentivesPayload {
  summary: {
    totalRevenue: number;
    totalCost: number;
    totalShipping: number;
    totalProfit: number;
    averageMarginPct: number;
    earnedIncentive: number;
    paidIncentive: number;
    pendingIncentive: number;
  };
  executiveStats: ExecutiveStatRow[];
  orders: OrderRow[];
  rules: IncentiveRuleRow[];
  incentiveRecords: IncentiveRecordRow[];
  stores?: Array<{ id: string; name: string; code: string }>;
  isStoreLocked?: boolean;
}

export default function AdminIncentivesPage() {
  const [activeTab, setActiveTab] = useState<
    "overview" | "executives" | "rules" | "payouts"
  >("overview");
  const [data, setData] = useState<IncentivesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Filters
  const [storeFilter, setStoreFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("EXECUTIVE_ELIGIBLE");
  const [executiveId, setExecutiveId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(10);

  // New Rule Form
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] =
    useState<IncentiveRuleTypeOption>("ROLE_WISE");
  const [rulePct, setRulePct] = useState("5");
  const [ruleFixed, setRuleFixed] = useState("");
  const [ruleRole, setRuleRole] = useState("SALES_EXECUTIVE");
  const [rulePriority, setRulePriority] = useState("10");

  // Assign Executive Modal
  const [assignOrderId, setAssignOrderId] = useState<string | null>(null);
  const [assignExecId, setAssignExecId] = useState("");

  // Record Payout Modal
  const [payoutTarget, setPayoutTarget] = useState<IncentiveRecordRow | null>(
    null,
  );
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<IncentiveRuleRow | null>(null);
  const [deletingRule, setDeletingRule] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("BANK_TRANSFER");
  const [payoutRef, setPayoutRef] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (storeFilter !== "ALL") params.set("storeId", storeFilter);
      if (channelFilter !== "ALL") params.set("channel", channelFilter);
      if (executiveId !== "ALL") params.set("executiveId", executiveId);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/admin/incentives?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Failed to load incentive management data.");
        return;
      }
      setData(json.data);
      setOrdersPage(1);
    } catch {
      setErrorMsg("Network error loading incentive data.");
    } finally {
      setLoading(false);
    }
  }, [storeFilter, channelFilter, executiveId, statusFilter, startDate, endDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const postAction = async (payload: Record<string, unknown>, msg: string) => {
    setErrorMsg(null);
    setActionMsg(null);
    const res = await fetch("/api/admin/incentives", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setErrorMsg(json.message || "Action failed.");
      return false;
    }
    setActionMsg(msg);
    await loadData();
    return true;
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await postAction(
      {
        action: "CREATE_RULE",
        name: ruleName.trim() || `${ruleType} Rule`,
        ruleType,
        percentage: ruleType === "FIXED_AMOUNT" ? null : Number(rulePct),
        fixedAmount: ruleType === "FIXED_AMOUNT" ? Number(ruleFixed) : null,
        targetRole: ruleType === "ROLE_WISE" ? ruleRole : null,
        priority: Number(rulePriority) || 10,
      },
      "Incentive rule created.",
    );
    if (ok) {
      setShowRuleModal(false);
      setRuleName("");
    }
  };

  const handleConfirmDeleteRule = async () => {
    if (!deleteRuleTarget) return;
    setDeletingRule(true);
    setErrorMsg(null);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/admin/incentives?id=${encodeURIComponent(deleteRuleTarget.id)}`,
        { method: "DELETE" },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Failed to delete rule.");
        return;
      }
      setActionMsg(json.message || "Incentive rule deleted.");
      setDeleteRuleTarget(null);
      await loadData();
    } catch {
      setErrorMsg("Network error deleting rule.");
    } finally {
      setDeletingRule(false);
    }
  };

  const handleToggleRule = async (rule: IncentiveRuleRow) => {
    const res = await fetch("/api/admin/incentives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rule.id, isActive: !rule.isActive }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setErrorMsg(json.message || "Failed to update rule.");
      return;
    }
    await loadData();
  };

  const handleAssignExecutive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignOrderId || !assignExecId) return;
    const ok = await postAction(
      {
        action: "ASSIGN_EXECUTIVE",
        orderId: assignOrderId,
        staffUserId: assignExecId,
      },
      "Executive assigned & profit-based incentive recalculated.",
    );
    if (ok) {
      setAssignOrderId(null);
      setAssignExecId("");
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTarget) return;
    const ok = await postAction(
      {
        action: "RECORD_PAYOUT",
        incentiveId: payoutTarget.id,
        amount: Number(payoutAmount),
        paymentMethod: payoutMethod,
        referenceNumber: payoutRef.trim() || null,
      },
      "Payout recorded successfully.",
    );
    if (ok) {
      setPayoutTarget(null);
      setPayoutAmount("");
      setPayoutRef("");
    }
  };

  const exportCsv = () => {
    if (!data?.incentiveRecords.length) return;
    const header = [
      "Order #",
      "Executive",
      "Rule",
      "Basis Net Profit",
      "Rate %",
      "Earned",
      "Paid",
      "Pending",
      "Status",
    ];
    const rows = data.incentiveRecords.map((r) => [
      r.order.orderNumber,
      r.staffUser.name,
      r.rule?.name || "-",
      r.basisProfit,
      r.incentivePct,
      r.incentiveAmount,
      r.paidAmount,
      Math.max(0, r.incentiveAmount - r.paidAmount),
      r.status,
    ]);
    const csv = [header, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `executive-incentives-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Executive Incentives &amp; Payouts
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live database profit-based commissions, configurable rules, approvals &amp; payouts.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => void loadData()}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={exportCsv}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => setShowRuleModal(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Rule
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}
      {actionMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium px-4 py-3 rounded-xl">
          {actionMsg}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold uppercase text-slate-400">
            Eligible Revenue
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            ₹{(summary?.totalRevenue ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Net Profit: ₹{(summary?.totalProfit ?? 0).toLocaleString("en-IN")} (
            {summary?.averageMarginPct ?? 0}%)
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold uppercase text-slate-400">
            Total Incentive Earned
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">
            ₹{(summary?.earnedIncentive ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Calculated strictly on Net Profit
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold uppercase text-slate-400">
            Paid Incentives
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            ₹{(summary?.paidIncentive ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Settled via recorded payouts
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold uppercase text-slate-400">
            Pending Payout
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            ₹{(summary?.pendingIncentive ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Earned − Paid
          </div>
        </div>
      </div>

      {/* Clean Separated Tabs + Contextual Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {/* Row 1: Single-line Underline Tabs */}
        <div className="flex items-center gap-1 px-3 border-b border-slate-100 overflow-x-auto">
          {[
            { id: "overview", label: "Orders", icon: TrendingUp },
            { id: "executives", label: "Profit Leaderboard", icon: Users },
            { id: "payouts", label: "Payouts", icon: FileText },
            { id: "rules", label: "Rules", icon: Sliders },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`px-3.5 py-3 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  active
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Row 2: Simple Contextual Filters */}
        <div className="px-4 py-3 bg-slate-50/50 flex items-center gap-2 flex-wrap">
          {!data?.isStoreLocked && (data?.stores?.length || 0) > 0 && (
            <select
              aria-label="Filter by store"
              value={storeFilter}
              onChange={(e) => {
                setStoreFilter(e.target.value);
                setExecutiveId("ALL");
              }}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">All Stores</option>
              {data!.stores!.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code}
                </option>
              ))}
            </select>
          )}
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="EXECUTIVE_ELIGIBLE">POS, B2B &amp; Assigned</option>
            <option value="ALL">All Orders</option>
            <option value="WALK_IN">Walk-in POS</option>
            <option value="B2B">B2B Orders</option>
            <option value="ONLINE">Online</option>
          </select>
          {activeTab !== "executives" && activeTab !== "rules" && (
            <select
              value={executiveId}
              onChange={(e) => setExecutiveId(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Salesmen</option>
              {data?.executiveStats.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          )}
          {activeTab === "payouts" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid</option>
              <option value="REJECTED">Rejected</option>
              <option value="REVERSED">Reversed</option>
            </select>
          )}
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      {/* Tab 1: Order Attribution */}
      {activeTab === "overview" && (() => {
        const paginatedOrders = paginateRows(
          data?.orders || [],
          ordersPage,
          ordersPageSize,
        );
        return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Client &amp; Channel</th>
                  <th className="py-3 px-4">Executive</th>
                  <th className="py-3 px-4 text-right">Selling</th>
                  <th className="py-3 px-4 text-right">Net Profit</th>
                  <th className="py-3 px-4 text-right">Incentive</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedOrders.slice.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {ord.orderNumber}
                      <div className="text-[10px] font-normal text-slate-400">
                        {ord.date} · {ord.status}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {ord.clientName}
                      <div className="text-[10px] text-slate-400">
                        {ord.channelLabel || ord.channel}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {ord.isDirectOnline ? (
                        <span className="text-slate-400">{ord.executiveName}</span>
                      ) : (
                        ord.executiveName
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">
                      ₹{ord.sellingPrice.toLocaleString("en-IN")}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        ord.netProfit < 0 ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      ₹{ord.netProfit.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-slate-900">
                      ₹{ord.incentiveAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {ord.isDirectOnline ? (
                        <span className="text-[10px] px-2 py-1 rounded-full bg-slate-100 text-slate-500 font-medium">
                          Direct · No Salesman
                        </span>
                      ) : (
                        <button
                          onClick={() => {
                            setAssignOrderId(ord.id);
                            setAssignExecId(ord.salesExecutiveId || "");
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          {ord.salesExecutiveId ? "Reassign" : "Assign"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            currentPage={paginatedOrders.currentPage}
            totalPages={paginatedOrders.totalPages}
            totalItems={paginatedOrders.totalItems}
            startIndex={paginatedOrders.startIndex}
            endIndex={paginatedOrders.endIndex}
            pageSize={ordersPageSize}
            onPageChange={setOrdersPage}
            onPageSizeChange={(size) => {
              setOrdersPageSize(size);
              setOrdersPage(1);
            }}
            className="px-4 py-3"
          />
        </div>
        );
      })()}

      {/* Tab 2: Salesman Net Profit Leaderboard */}
      {activeTab === "executives" && (() => {
        const ranked = [...(data?.executiveStats || [])].sort(
          (a, b) => b.execProfit - a.execProfit || b.achievedSales - a.achievedSales,
        );
        const topProfit = Math.max(1, ranked[0]?.execProfit || 0);

        return (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="text-xs font-bold text-slate-800">
                Salesman Leaderboard <span className="text-slate-400 font-medium">· Ranked by Net Profit</span>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                {ranked.length} {ranked.length === 1 ? "salesman" : "salesmen"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase text-slate-500 font-semibold">
                    <th className="py-3 px-4 w-14">Rank</th>
                    <th className="py-3 px-4">Salesman</th>
                    <th className="py-3 px-4 text-right">Orders</th>
                    <th className="py-3 px-4 text-right">Sales</th>
                    <th className="py-3 px-4 text-right">Net Profit</th>
                    <th className="py-3 px-4 w-32">Share</th>
                    <th className="py-3 px-4 text-right">Margin</th>
                    <th className="py-3 px-4 text-right">Incentive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {ranked.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        No salesmen performance data found for the selected filter.
                      </td>
                    </tr>
                  ) : (
                    ranked.map((ex, idx) => {
                      const rank = idx + 1;
                      const margin =
                        typeof ex.profitMarginPct === "number"
                          ? ex.profitMarginPct
                          : ex.achievedSales > 0
                            ? Math.round((ex.execProfit / ex.achievedSales) * 1000) / 10
                            : 0;
                      const barPct =
                        ex.execProfit > 0
                          ? Math.min(100, Math.round((ex.execProfit / topProfit) * 100))
                          : 0;
                      const rankClass =
                        rank === 1
                          ? "bg-amber-100 text-amber-800 border-amber-300"
                          : rank === 2
                            ? "bg-slate-200 text-slate-700 border-slate-300"
                            : rank === 3
                              ? "bg-orange-100 text-orange-800 border-orange-300"
                              : "bg-slate-50 text-slate-500 border-slate-200";

                      return (
                        <tr key={ex.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center justify-center w-7 h-7 rounded-full border text-[11px] font-bold ${rankClass}`}
                            >
                              #{rank}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{ex.name}</div>
                            <div className="text-[10.5px] text-slate-400">
                              {ex.role.replace(/_/g, " ")} · {ex.storeName}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-slate-700">
                            {ex.ordersCount}
                          </td>
                          <td className="py-3 px-4 text-right font-semibold text-slate-800">
                            ₹{ex.achievedSales.toLocaleString("en-IN")}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-bold ${
                              ex.execProfit < 0
                                ? "text-rose-600"
                                : ex.execProfit === 0
                                  ? "text-slate-400"
                                  : "text-emerald-600"
                            }`}
                          >
                            ₹{ex.execProfit.toLocaleString("en-IN")}
                          </td>
                          <td className="py-3 px-4">
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  rank === 1 ? "bg-emerald-500" : "bg-[#2563EB]"
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                                margin < 0
                                  ? "bg-rose-50 text-rose-700"
                                  : margin > 0
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {margin}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="font-semibold text-slate-900">
                              ₹{ex.earnedIncentive.toLocaleString("en-IN")}
                            </div>
                            {ex.pendingIncentive > 0 && (
                              <div className="text-[10px] text-amber-600 font-medium">
                                Pending ₹{ex.pendingIncentive.toLocaleString("en-IN")}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Tab 3: Approvals & Payouts */}
      {activeTab === "payouts" && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                  <th className="py-3 px-4">Order &amp; Rule</th>
                  <th className="py-3 px-4">Executive</th>
                  <th className="py-3 px-4 text-right">Basis Profit</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Incentive</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.incentiveRecords || []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No incentive records found. Assign an executive to a paid/delivered order with an active rule.
                    </td>
                  </tr>
                ) : (
                  (data?.incentiveRecords || []).map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {rec.order.orderNumber}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {rec.rule?.name || "Rule Snapshot"}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">{rec.staffUser.name}</td>
                      <td className="py-3 px-4 text-right">
                        ₹{rec.basisProfit.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right">{rec.incentivePct}%</td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700">
                        ₹{rec.incentiveAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right">
                        ₹{rec.paidAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {rec.status === "PENDING" && (
                          <>
                            <button
                              onClick={() =>
                                void postAction(
                                  { action: "APPROVE_INCENTIVE", incentiveId: rec.id },
                                  "Incentive approved.",
                                )
                              }
                              className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Approve
                            </button>
                            <button
                              onClick={() =>
                                void postAction(
                                  { action: "REJECT_INCENTIVE", incentiveId: rec.id },
                                  "Incentive rejected.",
                                )
                              }
                              className="px-2 py-1 rounded bg-red-50 text-red-700 font-semibold hover:bg-red-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              Reject
                            </button>
                          </>
                        )}
                        {(rec.status === "APPROVED" ||
                          rec.status === "PARTIALLY_PAID" ||
                          rec.status === "PENDING") && (
                          <button
                            onClick={() => {
                              setPayoutTarget(rec);
                              setPayoutAmount(
                                String(Math.max(0, rec.incentiveAmount - rec.paidAmount)),
                              );
                            }}
                            className="px-2 py-1 rounded bg-slate-900 text-white font-semibold hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <DollarSign className="w-3 h-3" />
                            Pay
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Incentive Rules */}
      {activeTab === "rules" && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                  <th className="py-3 px-4">Rule Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Scope</th>
                  <th className="py-3 px-4 text-right">Rate / Amount</th>
                  <th className="py-3 px-4 text-right">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.rules || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No incentive rules configured yet. Click &ldquo;New Rule&rdquo; to create one.
                    </td>
                  </tr>
                ) : (
                  (data?.rules || []).map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">{r.name}</td>
                      <td className="py-3 px-4">{r.ruleType}</td>
                      <td className="py-3 px-4 text-slate-500">
                        {r.product?.name ||
                          r.category?.name ||
                          r.staffUser?.name ||
                          r.targetRole ||
                          "All Eligible Orders"}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {r.ruleType === "FIXED_AMOUNT"
                          ? `₹${r.fixedAmount ?? 0}`
                          : `${r.percentage ?? 0}% of Profit`}
                      </td>
                      <td className="py-3 px-4 text-right">{r.priority}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {r.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => void handleToggleRule(r)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            {r.isActive ? "Deactivate" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteRuleTarget(r)}
                            title="Delete rule"
                            aria-label="Delete rule"
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 bg-rose-50 hover:bg-rose-100 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CreateIncentiveRuleModal
        open={showRuleModal}
        ruleName={ruleName}
        setRuleName={setRuleName}
        ruleType={ruleType}
        setRuleType={setRuleType}
        rulePct={rulePct}
        setRulePct={setRulePct}
        ruleFixed={ruleFixed}
        setRuleFixed={setRuleFixed}
        ruleRole={ruleRole}
        setRuleRole={setRuleRole}
        rulePriority={rulePriority}
        setRulePriority={setRulePriority}
        onClose={() => setShowRuleModal(false)}
        onSubmit={handleCreateRule}
      />

      <AssignExecutiveModal
        orderId={assignOrderId}
        executiveId={assignExecId}
        setExecutiveId={setAssignExecId}
        executives={data?.executiveStats || []}
        onClose={() => setAssignOrderId(null)}
        onSubmit={handleAssignExecutive}
      />

      <RecordPayoutModal
        target={payoutTarget}
        amount={payoutAmount}
        setAmount={setPayoutAmount}
        method={payoutMethod}
        setMethod={setPayoutMethod}
        reference={payoutRef}
        setReference={setPayoutRef}
        onClose={() => setPayoutTarget(null)}
        onSubmit={handleRecordPayout}
      />
      {/* Delete Rule In-App Confirmation Modal */}
      {deleteRuleTarget && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => !deletingRule && setDeleteRuleTarget(null)}
          />
          <div className="relative z-10 w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-100">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Delete Incentive Rule?
              </h3>
              <p className="text-xs text-slate-500">
                Permanently remove <strong>&ldquo;{deleteRuleTarget.name}&rdquo;</strong> ({deleteRuleTarget.targetRole || deleteRuleTarget.ruleType})?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={deletingRule}
                onClick={() => setDeleteRuleTarget(null)}
                className="py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRule}
                onClick={() => void handleConfirmDeleteRule()}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deletingRule ? "Deleting..." : "Delete Rule"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
