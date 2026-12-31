"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  FileText,
  Plus,
  Search,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  User,
  Phone,
  Mail,
  Building2,
  Printer,
  X,
  Lock,
} from "lucide-react";
import { B2BQueryForm } from "@/components/b2b/B2BQueryForm";
import { RequestStockFreezeModal } from "@/components/b2b/RequestStockFreezeModal";
import {
  openPrintableQuotationPdf,
  stripQuotationMetaNotes,
} from "@/lib/printQuotationPdf";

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
  salesExecutive?: {
    id: string;
    name: string;
    username: string;
    role: string;
  } | null;
  items: Array<{
    id?: string;
    productName: string;
    productSku: string;
    quantity: number;
    unitPrice: number;
    discountPct: number;
    total: number;
  }>;
  proformaInvoices?: Array<{
    proformaNumber: string;
    status: string;
  }>;
  invoices?: Array<{
    invoiceNumber: string;
    status: string;
  }>;
  order?: {
    orderNumber: string;
    status: string;
  } | null;
}

const STATUS_STYLE: Record<string, string> = {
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

export default function StoreQuotationsPage() {
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [freezeQuote, setFreezeQuote] = useState<QuotationRow | null>(null);

  const loadQuotations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/quotations?status=all&scope=store&limit=100", {
        cache: "no-store",
      });
      const json = await res.json();
      if (json?.success && Array.isArray(json.data?.items)) {
        setQuotations(json.data.items);
      }
    } catch {
      // Keep current list on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuotations();
  }, [loadQuotations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quoteNumber.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        (item.customerName || "").toLowerCase().includes(q) ||
        (item.customerPhone || "").includes(q) ||
        (item.salesExecutive?.name || "").toLowerCase().includes(q)
      );
    });
  }, [quotations, statusFilter, search]);

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { all: quotations.length };
    for (const q of quotations) {
      map[q.status] = (map[q.status] || 0) + 1;
    }
    return map;
  }, [quotations]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Branch B2B Queries
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track every B2B enquiry &amp; quotation raised by your branch team with full item details and status.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadQuotations()}
            disabled={loading}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="h-9 px-4 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New B2B Query</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-xl border border-slate-200/90 p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 opacity-70 tabular-nums">
                {statusCounts[tab.key] || 0}
              </span>
            </button>
          ))}
        </div>

        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quote #, company, phone, or salesman..."
            className="w-full h-9 pl-9 pr-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] rounded-lg text-xs text-slate-900 focus:outline-none"
          />
        </div>
      </div>

      {/* List */}
      {loading && quotations.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Loading branch B2B queries...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            No B2B queries found
          </p>
          <p className="text-xs text-slate-500">
            Queries submitted by your salesmen or managers will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => {
            const isOpen = expandedId === q.id;
            const badgeCls =
              STATUS_STYLE[q.status] ||
              "bg-slate-100 text-slate-700 border-slate-200";
            return (
              <div
                key={q.id}
                className="bg-white rounded-xl border border-slate-200/90 overflow-hidden shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : q.id)}
                  className="w-full px-4 py-3.5 text-left flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900">
                        {q.quoteNumber}
                      </span>
                      <span
                        className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${badgeCls}`}
                      >
                        {formatStatus(q.status)}
                      </span>
                      {q.salesExecutive && (
                        <span
                          className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                            q.salesExecutive.role === "STORE_MANAGER"
                              ? "bg-blue-50 text-blue-800 border-blue-200/80"
                              : "bg-slate-100 text-slate-700 border-slate-200/80"
                          }`}
                        >
                          <User className="w-3 h-3 opacity-70" />
                          <span>
                            {q.salesExecutive.role === "STORE_MANAGER"
                              ? "Manager: "
                              : "Salesman: "}
                            {q.salesExecutive.name} (@{q.salesExecutive.username})
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {q.companyName}
                      <span className="text-xs font-normal text-slate-500 ml-2">
                        • {q.items?.length || 0} {q.items?.length === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        ₹{Number(q.grandTotal || 0).toLocaleString("en-IN")}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(q.createdAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-4 text-xs">
                    {/* Customer & Contact Info */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-slate-200/80 rounded-lg p-3">
                      <div className="space-y-1">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Client
                        </div>
                        <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          {q.companyName} ({q.institutionType})
                        </div>
                        {q.customerName && (
                          <div className="text-slate-600">Attn: {q.customerName}</div>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Contact
                        </div>
                        <div className="text-slate-700 inline-flex items-center gap-1.5 font-mono">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {q.customerPhone}
                        </div>
                        <div className="text-slate-700 inline-flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          {q.customerEmail}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Document Status
                        </div>
                        {q.proformaInvoices && q.proformaInvoices[0] && (
                          <div className="text-slate-700">
                            PI: <strong className="font-mono">{q.proformaInvoices[0].proformaNumber}</strong> ({q.proformaInvoices[0].status})
                          </div>
                        )}
                        {q.invoices && q.invoices[0] && (
                          <div className="text-slate-700">
                            Invoice: <strong className="font-mono">{q.invoices[0].invoiceNumber}</strong> ({q.invoices[0].status})
                          </div>
                        )}
                        {q.order && (
                          <div className="text-emerald-700 font-semibold">
                            Order: #{q.order.orderNumber} ({q.order.status})
                          </div>
                        )}
                        {!q.proformaInvoices?.[0] && !q.invoices?.[0] && !q.order && (
                          <div className="text-slate-500">
                            Valid until {new Date(q.validUntil).toLocaleDateString("en-IN")}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Items Table */}
                    <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase text-slate-500 font-semibold">
                          <tr>
                            <th className="py-2 px-3">Product</th>
                            <th className="py-2 px-3">SKU</th>
                            <th className="py-2 px-3 text-right">Rate</th>
                            <th className="py-2 px-3 text-center">Qty</th>
                            <th className="py-2 px-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {q.items?.map((it, idx) => (
                            <tr key={idx}>
                              <td className="py-2 px-3 font-medium text-slate-900">
                                {it.productName}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500">
                                {it.productSku}
                              </td>
                              <td className="py-2 px-3 text-right font-mono">
                                ₹{Number(it.unitPrice || 0).toLocaleString("en-IN")}
                              </td>
                              <td className="py-2 px-3 text-center font-mono">
                                {it.quantity}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                                ₹{Number(it.total || 0).toLocaleString("en-IN")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {stripQuotationMetaNotes(q.notes) && (
                      <div className="text-slate-600 bg-white border border-slate-200/80 rounded-lg p-3">
                        <span className="font-semibold text-slate-800">Notes: </span>
                        {stripQuotationMetaNotes(q.notes)}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                      {q.status !== "CONVERTED" && q.status !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => setFreezeQuote(q)}
                          className="h-8 px-3 rounded-lg bg-white hover:bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Request Stock Freeze</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openPrintableQuotationPdf(q)}
                        className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print / Save PDF</span>
                      </button>
                    </div>

                    {q.adminNotes && (
                      <div className="text-blue-900 bg-blue-50/70 border border-blue-200/80 rounded-lg p-3">
                        <span className="font-semibold">Admin Update: </span>
                        {q.adminNotes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create B2B Query Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  New Quotation
                </h2>
                <p className="text-xs text-slate-500">
                  Enter client details, line items, and commercial terms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
            <B2BQueryForm
              submitLabel="Save Quotation Draft"
              onSuccess={() => {
                setShowCreateModal(false);
                void loadQuotations();
              }}
              onCancel={() => setShowCreateModal(false)}
            />
          </div>
        </div>
      )}

      {freezeQuote && (
        <RequestStockFreezeModal
          quotation={{
            id: freezeQuote.id,
            quoteNumber: freezeQuote.quoteNumber,
            companyName: freezeQuote.companyName,
            storeId: (freezeQuote as unknown as { storeId?: string }).storeId,
            items: (freezeQuote.items || []).map((it) => ({
              id: (it as unknown as { id?: string }).id,
              productId: (it as unknown as { productId?: string | null }).productId,
              productName: it.productName,
              productSku: it.productSku,
              quantity: it.quantity,
            })),
          }}
          onClose={() => setFreezeQuote(null)}
          onSubmitted={() => {
            void loadQuotations();
          }}
        />
      )}
    </div>
  );
}
