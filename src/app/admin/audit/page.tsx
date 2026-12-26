"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  Download,
  Search,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  ShieldAlert,
  Clock,
  AlertCircle,
  SlidersHorizontal,
} from "lucide-react";

interface AuditLogRecord {
  id: string;
  actionCategory: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  actorEmail: string | null;
  storeId: string | null;
  store?: {
    id: string;
    name: string;
    code: string;
    city: string;
  } | null;
  previousValue: string | null;
  newValue: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

type QuickFilterId =
  | "ALL"
  | "FAILED_PAYMENTS"
  | "PAYMENT_FINANCE"
  | "ORDER_FULFILLMENT"
  | "AUTH"
  | "INVENTORY"
  | "USER_MANAGEMENT"
  | "SYSTEM_SECURITY";

const QUICK_FILTERS: Array<{ id: QuickFilterId; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "FAILED_PAYMENTS", label: "Failed Payments" },
  { id: "PAYMENT_FINANCE", label: "Payments" },
  { id: "ORDER_FULFILLMENT", label: "Orders" },
  { id: "INVENTORY", label: "Inventory" },
  { id: "AUTH", label: "Auth" },
  { id: "USER_MANAGEMENT", label: "Staff" },
  { id: "SYSTEM_SECURITY", label: "Security" },
];

function isFailureAction(action: string): boolean {
  const upper = action.toUpperCase();
  return (
    upper.includes("FAIL") ||
    upper.includes("REJECT") ||
    upper.includes("INVALID") ||
    upper.includes("ERROR") ||
    upper.includes("DENIED")
  );
}

function getStatusTone(category: string, action: string): {
  dot: string;
  text: string;
  bg: string;
} {
  if (isFailureAction(action)) {
    return {
      dot: "bg-rose-500",
      text: "text-rose-700",
      bg: "bg-rose-50",
    };
  }
  switch (category) {
    case "PAYMENT_FINANCE":
      return {
        dot: "bg-emerald-500",
        text: "text-emerald-700",
        bg: "bg-emerald-50",
      };
    case "SYSTEM_SECURITY":
      return {
        dot: "bg-amber-500",
        text: "text-amber-700",
        bg: "bg-amber-50",
      };
    case "AUTH":
      return {
        dot: "bg-indigo-500",
        text: "text-indigo-700",
        bg: "bg-indigo-50",
      };
    case "ORDER_FULFILLMENT":
      return {
        dot: "bg-blue-500",
        text: "text-blue-700",
        bg: "bg-blue-50",
      };
    case "INVENTORY":
      return {
        dot: "bg-violet-500",
        text: "text-violet-700",
        bg: "bg-violet-50",
      };
    default:
      return {
        dot: "bg-slate-400",
        text: "text-slate-700",
        bg: "bg-slate-100",
      };
  }
}

function formatActionLabel(action: string): string {
  return action
    .replace(/^ADMIN_/, "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCategoryLabel(category: string): string {
  return category
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}

function formatJsonBlock(raw: string | Record<string, unknown> | null): string {
  if (!raw) return "";
  if (typeof raw === "object") {
    try {
      return JSON.stringify(raw, null, 2);
    } catch {
      return String(raw);
    }
  }
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "SY";
}

function isUuidLike(val: string | null): boolean {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val) || val.length > 22;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterId>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = useState({
    failedPaymentsCount: 0,
    securityCount: 0,
    todayCount: 0,
  });
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [search]);

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(limit));
    if (quickFilter === "FAILED_PAYMENTS") {
      params.set("failedOnly", "true");
    } else if (quickFilter !== "ALL") {
      params.set("category", quickFilter);
    }
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    return params;
  }, [page, limit, quickFilter, debouncedSearch, startDate, endDate]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = buildQueryParams();
      const res = await fetch(`/api/admin/audit?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to load audit logs.");
        setLogs([]);
        return;
      }
      setLogs(Array.isArray(data.logs) ? data.logs : []);
      setPagination({
        total: data.pagination?.total ?? 0,
        totalPages: Math.max(1, data.pagination?.totalPages ?? 1),
      });
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch {
      setError("Network error while loading audit logs.");
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (quickFilter !== "ALL" && quickFilter !== "FAILED_PAYMENTS") {
      params.set("category", quickFilter);
    }
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    window.open(`/api/admin/audit/export?${params.toString()}`, "_blank");
  };

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
  };

  const hasActiveFilters = Boolean(startDate || endDate || search);

  return (
    <div className="space-y-4 font-sans max-w-7xl mx-auto">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Audit Logs
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track payment failures, orders, inventory, auth, and security activity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-8.5 px-3 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 rounded-lg text-xs font-medium cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-8.5 px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-medium cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Subtle Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => {
            setQuickFilter(quickFilter === "FAILED_PAYMENTS" ? "ALL" : "FAILED_PAYMENTS");
            setPage(1);
          }}
          className={`flex items-center justify-between bg-white rounded-xl px-4 py-3 border text-left transition-all cursor-pointer ${
            quickFilter === "FAILED_PAYMENTS"
              ? "border-rose-300 bg-rose-50/30 shadow-xs"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Failed Payments
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {summary.failedPaymentsCount}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setQuickFilter(quickFilter === "SYSTEM_SECURITY" ? "ALL" : "SYSTEM_SECURITY");
            setPage(1);
          }}
          className={`flex items-center justify-between bg-white rounded-xl px-4 py-3 border text-left transition-all cursor-pointer ${
            quickFilter === "SYSTEM_SECURITY"
              ? "border-amber-300 bg-amber-50/30 shadow-xs"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Security Events
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {summary.securityCount}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setQuickFilter("ALL");
            setPage(1);
          }}
          className={`flex items-center justify-between bg-white rounded-xl px-4 py-3 border text-left transition-all cursor-pointer ${
            quickFilter === "ALL"
              ? "border-slate-300 shadow-xs"
              : "border-slate-200/80 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="text-[11px] font-medium text-slate-500">
              Events Today
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {summary.todayCount}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        {/* Clean Underline Tabs + Compact Search Row */}
        <div className="border-b border-slate-100">
          <div className="px-4 flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-slate-100">
            {QUICK_FILTERS.map((f) => {
              const active = quickFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setQuickFilter(f.id);
                    setPage(1);
                  }}
                  className={`relative py-2.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? f.id === "FAILED_PAYMENTS"
                        ? "text-rose-600"
                        : "text-slate-900"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {f.id === "FAILED_PAYMENTS" && (
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    )}
                    {f.label}
                  </span>
                  {active && (
                    <span
                      className={`absolute left-0 right-0 bottom-0 h-[2px] rounded-full ${
                        f.id === "FAILED_PAYMENTS" ? "bg-rose-500" : "bg-slate-900"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="px-4 py-2.5 flex flex-wrap items-center gap-2 bg-slate-50/40">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order #, action, actor, or error..."
                className="w-full h-8 bg-white border border-slate-200 rounded-lg pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowDateFilter((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                showDateFilter || startDate || endDate
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Date Range</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                  setSearch("");
                  setPage(1);
                }}
                className="h-8 px-2 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Reset
              </button>
            )}

            {showDateFilter && (
              <div className="w-full sm:w-auto flex items-center gap-1.5 pt-1 sm:pt-0">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Start date"
                  className="h-8 bg-white border border-slate-200 rounded-lg px-2 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                />
                <span className="text-[11px] text-slate-400">–</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setPage(1);
                  }}
                  aria-label="End date"
                  className="h-8 bg-white border border-slate-200 rounded-lg px-2 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                />
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="m-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400 border-b border-slate-100 bg-white">
                <th className="py-2.5 px-4 whitespace-nowrap">Time</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Event</th>
                <th className="py-2.5 px-4">Summary</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Actor</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Store</th>
                <th className="py-2.5 px-4 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-400 text-xs">
                    Loading logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-400 text-xs">
                    No matching logs found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const tone = getStatusTone(log.actionCategory, log.action);
                  const failed = isFailureAction(log.action);
                  const isSelected = selectedLog?.id === log.id;
                  const shortRef = !isUuidLike(log.entityId) ? log.entityId : null;

                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className={`group transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-blue-50/50"
                          : failed
                            ? "bg-rose-50/20 hover:bg-rose-50/40"
                            : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums align-top">
                        <div className="font-medium text-slate-800">
                          {formatRelativeTime(log.createdAt)}
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {new Date(log.createdAt).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium ${tone.bg} ${tone.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                          {formatActionLabel(log.action)}
                        </span>
                        <div className="text-[10.5px] text-slate-400 mt-1 pl-0.5">
                          {formatCategoryLabel(log.actionCategory)}
                        </div>
                      </td>

                      <td className="py-3 px-4 max-w-md align-top">
                        <div className="font-medium text-slate-900 leading-snug line-clamp-1">
                          {log.description}
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <span>{log.entityType}</span>
                          {shortRef && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-slate-500">{shortRef}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[9.5px] font-semibold flex items-center justify-center shrink-0">
                            {getInitials(log.actorName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 leading-tight">
                              {log.actorName}
                            </div>
                            <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                              {log.actorRole.replace(/_/g, " ")}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        {log.store?.code ? (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-[10.5px] font-medium text-slate-600">
                            {log.store.code}
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-slate-400">Global</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 transition-colors inline-block" />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination */}
        <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 bg-slate-50/40">
          <span className="tabular-nums">
            {pagination.total} event{pagination.total === 1 ? "" : "s"} · Page {page} of{" "}
            {pagination.totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Right-Side Slide-Over Log Inspector Drawer */}
      {selectedLog && (() => {
        const tone = getStatusTone(selectedLog.actionCategory, selectedLog.action);
        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              onClick={() => setSelectedLog(null)}
              className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
            />
            <div className="relative z-10 w-full max-w-md h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col">
              {/* Drawer Header */}
              <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-medium ${tone.bg} ${tone.text}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                    {formatActionLabel(selectedLog.action)}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 mt-2 leading-snug">
                    {selectedLog.description}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {new Date(selectedLog.createdAt).toLocaleString("en-IN")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
                  aria-label="Close details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs">
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-slate-50/50">
                    <span className="text-slate-500">Log ID</span>
                    <button
                      type="button"
                      onClick={() => handleCopy("id", selectedLog.id)}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      <span className="truncate max-w-[190px]">{selectedLog.id}</span>
                      {copiedKey === "id" ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                    </button>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Category</span>
                    <span className="font-medium text-slate-800">
                      {formatCategoryLabel(selectedLog.actionCategory)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Actor</span>
                    <span className="font-medium text-slate-800 text-right">
                      {selectedLog.actorName}
                      <span className="block text-[10.5px] font-normal text-slate-400">
                        {selectedLog.actorRole.replace(/_/g, " ")}
                        {selectedLog.actorEmail ? ` · ${selectedLog.actorEmail}` : ""}
                      </span>
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Entity</span>
                    <span className="font-medium text-slate-800 text-right">
                      {selectedLog.entityType}
                      {selectedLog.entityId && (
                        <span className="block font-mono text-[10.5px] font-normal text-slate-400 break-all">
                          {selectedLog.entityId}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">Store</span>
                    <span className="font-medium text-slate-800">
                      {selectedLog.store?.name || "Global / Central"}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500">IP Address</span>
                    <span className="font-mono text-[11px] text-slate-700">
                      {selectedLog.ipAddress || "—"}
                    </span>
                  </div>
                </div>

                {selectedLog.userAgent && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      User Agent
                    </div>
                    <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2.5 break-words">
                      {selectedLog.userAgent}
                    </p>
                  </div>
                )}

                {selectedLog.previousValue && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Previous Value
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy("prev", formatJsonBlock(selectedLog.previousValue))}
                        className="text-[10.5px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === "prev" ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === "prev" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="bg-slate-950 text-slate-200 rounded-xl p-3 overflow-x-auto text-[11px] font-mono leading-relaxed">
                      {formatJsonBlock(selectedLog.previousValue)}
                    </pre>
                  </div>
                )}

                {selectedLog.newValue && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Payload / Error Details
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy("new", formatJsonBlock(selectedLog.newValue))}
                        className="text-[10.5px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === "new" ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === "new" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="bg-slate-950 text-emerald-200 rounded-xl p-3 overflow-x-auto text-[11px] font-mono leading-relaxed">
                      {formatJsonBlock(selectedLog.newValue)}
                    </pre>
                  </div>
                )}

                {selectedLog.metadata && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Metadata
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy("meta", formatJsonBlock(selectedLog.metadata))}
                        className="text-[10.5px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === "meta" ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === "meta" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="bg-slate-950 text-sky-200 rounded-xl p-3 overflow-x-auto text-[11px] font-mono leading-relaxed">
                      {formatJsonBlock(selectedLog.metadata)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
