"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Plus,
  Search,
  RefreshCw,
  FileText,
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  Eye,
  Clock,
  CheckCircle2,
  Send,
} from "lucide-react";
import { B2BQueryForm } from "@/components/b2b/B2BQueryForm";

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
  shippingCharge: number;
  grandTotal: number;
  notes?: string | null;
  adminNotes?: string | null;
  createdAt: string;
  validUntil: string;
  items: Array<{
    id?: string;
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

const STATUS_BADGE: Record<string, string> = {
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

function formatStatus(status: string): string {
  if (status === "REQUESTED") return "New Enquiry";
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
}

export default function WalkInB2BPage() {
  const params = useParams();
  const storeId = String(params?.storeId || "patna");

  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedQuote, setSelectedQuote] = useState<QuotationRow | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const loadQuotations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/quotations?status=all&limit=100", {
        cache: "no-store",
      });
      const json = await res.json();
      if (json?.success && Array.isArray(json.data?.items)) {
        setQuotations(json.data.items);
      }
    } catch {
      // Keep current list on transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuotations();
  }, [loadQuotations]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: quotations.length };
    for (const q of quotations) {
      map[q.status] = (map[q.status] || 0) + 1;
    }
    return map;
  }, [quotations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quoteNumber.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        (item.customerName || "").toLowerCase().includes(q) ||
        (item.customerPhone || "").includes(q)
      );
    });
  }, [quotations, statusFilter, search]);

  const cleanNotes = (raw?: string | null) =>
    raw ? raw.replace(/\n?<!--ITEM_DESCS:[\s\S]*?-->/g, "").trim() : "";

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0B1F4B] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={`/walk-in/${storeId}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded-lg transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Store</span>
            </Link>
            <div className="h-5 w-px bg-white/20 hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-white truncate">
                B2B Queries &amp; Quotations
              </h1>
            </div>
            <span className="hidden sm:inline-flex text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-blue-100 shrink-0">
              {storeId.toUpperCase()} Branch
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadQuotations()}
              disabled={loading}
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New B2B Query</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-xl border border-slate-200/90 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-slate-600" />
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                Total Queries
              </p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {quotations.length}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                New Enquiries
              </p>
              <p className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
                {counts.REQUESTED || 0}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200/70 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                Sent / Revised
              </p>
              <p className="text-xl font-bold text-blue-700 tabular-nums mt-0.5">
                {(counts.SENT || 0) + (counts.REVISED || 0)}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                Converted
              </p>
              <p className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {(counts.CONVERTED || 0) + (counts.ACCEPTED || 0)}
              </p>
            </div>
          </div>
        </div>

        {/* Table Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs">
          {/* Status Tabs + Search */}
          <div className="p-3.5 sm:px-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { key: "all", label: "All" },
                { key: "REQUESTED", label: "New Enquiries" },
                { key: "DRAFT", label: "Draft" },
                { key: "SENT", label: "Sent" },
                { key: "REVISED", label: "Revised" },
                { key: "ACCEPTED", label: "Accepted" },
                { key: "CONVERTED", label: "Converted" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    statusFilter === tab.key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                  <span className="ml-1.5 opacity-65 tabular-nums">
                    {counts[tab.key] || 0}
                  </span>
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search quote #, company, phone..."
                className="w-full h-9 pl-9 pr-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] rounded-lg text-xs text-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {loading && quotations.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              Loading your B2B queries...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <FileText className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                No B2B queries found
              </p>
              <p className="text-xs text-slate-500">
                Click &ldquo;New B2B Query&rdquo; to submit an institutional enquiry for your branch manager and Super Admin.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-500 font-semibold">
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
                  {filtered.map((q) => {
                    const badgeCls =
                      STATUS_BADGE[q.status] ||
                      "bg-slate-100 text-slate-700 border-slate-200";
                    return (
                      <tr
                        key={q.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {q.quoteNumber}
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-semibold text-slate-900 truncate">
                            {q.companyName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {q.customerName ? `${q.customerName} · ` : ""}
                            {q.customerPhone}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {q.items?.length || 0}{" "}
                          {q.items?.length === 1 ? "item" : "items"}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeCls}`}
                          >
                            {formatStatus(q.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap tabular-nums">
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
                            className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View Details</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Full Detail Modal */}
      {selectedQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
          onClick={() => setSelectedQuote(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-slate-900 font-mono">
                    {selectedQuote.quoteNumber}
                  </h2>
                  <span
                    className={`text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border ${
                      STATUS_BADGE[selectedQuote.status] ||
                      "bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {formatStatus(selectedQuote.status)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Created{" "}
                  {new Date(selectedQuote.createdAt).toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedQuote(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Client & Document Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/70 border border-slate-200/80 rounded-xl p-4">
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Client Details
                  </div>
                  <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                    <Building2 className="w-4 h-4 text-slate-400" />
                    {selectedQuote.companyName}
                  </div>
                  <div className="text-slate-600">
                    {selectedQuote.institutionType}
                    {selectedQuote.customerName
                      ? ` · Attn: ${selectedQuote.customerName}`
                      : ""}
                  </div>
                  <div className="text-slate-700 flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {selectedQuote.customerPhone}
                  </div>
                  <div className="text-slate-700 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {selectedQuote.customerEmail}
                  </div>
                  {(selectedQuote.shippingAddress ||
                    selectedQuote.billingAddress) && (
                    <div className="text-slate-600 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>
                        {selectedQuote.shippingAddress ||
                          selectedQuote.billingAddress}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 sm:text-right">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Lifecycle &amp; Documents
                  </div>
                  <div className="text-slate-700">
                    Valid Until:{" "}
                    <strong className="font-mono">
                      {new Date(selectedQuote.validUntil).toLocaleDateString(
                        "en-IN",
                      )}
                    </strong>
                  </div>
                  {selectedQuote.proformaInvoices?.[0] && (
                    <div className="text-slate-700">
                      Proforma:{" "}
                      <strong className="font-mono">
                        {selectedQuote.proformaInvoices[0].proformaNumber}
                      </strong>{" "}
                      ({selectedQuote.proformaInvoices[0].status})
                    </div>
                  )}
                  {selectedQuote.invoices?.[0] && (
                    <div className="text-slate-700">
                      Tax Invoice:{" "}
                      <strong className="font-mono">
                        {selectedQuote.invoices[0].invoiceNumber}
                      </strong>{" "}
                      ({selectedQuote.invoices[0].status})
                    </div>
                  )}
                  {selectedQuote.order && (
                    <div className="text-emerald-700 font-bold">
                      Order #{selectedQuote.order.orderNumber} (
                      {selectedQuote.order.status})
                    </div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-center">Disc</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedQuote.items?.map((it, i) => (
                      <tr key={i}>
                        <td className="py-2.5 px-3 font-mono text-slate-400">
                          {i + 1}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {it.productName}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {it.productSku}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          ₹{Number(it.unitPrice || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {it.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-emerald-700">
                          {it.discountPct ? `${it.discountPct}%` : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                          ₹{Number(it.total || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="flex justify-end">
                <div className="w-full sm:w-72 space-y-1.5 text-xs bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      ₹{Number(selectedQuote.subtotal || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {selectedQuote.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="font-mono">
                        −₹{Number(selectedQuote.discountAmount).toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>GST ({selectedQuote.taxRate || 18}%)</span>
                    <span className="font-mono">
                      ₹{Number(selectedQuote.taxAmount || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 text-sm border-t border-slate-200 pt-1.5">
                    <span>Grand Total</span>
                    <span className="font-mono">
                      ₹{Number(selectedQuote.grandTotal || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>

              {cleanNotes(selectedQuote.notes) && (
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-slate-700">
                  <span className="font-semibold text-slate-900">Notes: </span>
                  {cleanNotes(selectedQuote.notes)}
                </div>
              )}

              {selectedQuote.adminNotes && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-blue-900">
                  <span className="font-semibold">
                    Store Manager / Admin Update:{" "}
                  </span>
                  {selectedQuote.adminNotes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create New B2B Query Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  New B2B Query
                </h2>
                <p className="text-[11px] text-slate-500">
                  Sent directly to your Store Manager and Super Admin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <B2BQueryForm
              storeId={storeId}
              onSuccess={() => {
                setShowCreateModal(false);
                void loadQuotations();
              }}
              onCancel={() => setShowCreateModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
