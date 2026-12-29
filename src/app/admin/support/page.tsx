"use client";

import React, { useState, useEffect } from "react";
import { Headset, MessageCircle, Mail, ExternalLink, Trash2 } from "lucide-react";

const STATUS_META: Record<string, { label: string; className: string }> = {
  OPEN: {
    label: "Open",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  IN_PROGRESS: {
    label: "In Progress",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  WAITING_FOR_CUSTOMER: {
    label: "Waiting",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  RESOLVED: {
    label: "Resolved",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  CLOSED: {
    label: "Closed",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

const STATUS_OPTIONS = Object.entries(STATUS_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}));

interface AdminTicketMessage {
  id: string;
  sender: string;
  message?: string;
  text?: string;
  createdAt: string;
}

interface AdminSupportTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  category?: string;
  priority?: string;
  user?: {
    id?: string;
    name?: string;
    email?: string;
    phone?: string | null;
  };
  messages?: AdminTicketMessage[];
  updatedAt?: string;
}

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminSupportTicket | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setLoading(true);
      fetch("/api/admin/support/tickets")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.data) {
            setTickets(data.data as AdminSupportTicket[]);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleStatusChange = async (ticketId: string, nextStatus: string) => {
    setUpdatingId(ticketId);
    try {
      const res = await fetch(`/api/admin/support/${encodeURIComponent(ticketId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, status: nextStatus } : t)),
        );
      }
    } catch {
      // ignore transient error
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/admin/support/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" },
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setTickets((prev) => prev.filter((t) => t.id !== deleteTarget.id));
        setDeleteTarget(null);
      }
    } catch {
      // ignore transient error
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight">
            Support Inquiries
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            View customer inquiries and reply directly via WhatsApp or Email.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
          <Headset className="w-4 h-4 text-[#005CA9]" />
          {tickets.length} Total
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Loading inquiries...
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No support inquiries yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {tickets.map((tkt) => {
              const customerMsgs = (tkt.messages || []).filter(
                (m) => m.sender !== "Support Desk",
              );
              const latestCustomerMsg =
                customerMsgs.length > 0
                  ? customerMsgs[customerMsgs.length - 1]
                  : null;
              const rawPhone = (tkt.user?.phone || "").replace(/\D/g, "");
              const waPhone =
                rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
              const ticketRef = tkt.ticketNumber || tkt.id;
              const waText = encodeURIComponent(
                `Hello ${tkt.user?.name || ""}, regarding your Prayog India support inquiry #${ticketRef} (${tkt.subject}): `,
              );
              const waUrl = waPhone
                ? `https://wa.me/${waPhone}?text=${waText}`
                : `https://wa.me/?text=${waText}`;
              const emailSubject = encodeURIComponent(
                `Re: Support Inquiry #${ticketRef} - ${tkt.subject}`,
              );
              const emailBody = encodeURIComponent(
                `Hello ${tkt.user?.name || ""},\n\nRegarding your support inquiry #${ticketRef} (${tkt.subject}):\n\n`,
              );
              const mailtoUrl = tkt.user?.email
                ? `mailto:${tkt.user.email}?subject=${emailSubject}&body=${emailBody}`
                : "";
              const statusMeta =
                STATUS_META[tkt.status] || {
                  label: tkt.status.replaceAll("_", " "),
                  className: "bg-slate-100 text-slate-700 border-slate-200",
                };

              return (
                <div
                  key={tkt.id}
                  className="p-5 hover:bg-slate-50/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs text-slate-900">
                        #{ticketRef}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      {tkt.category && (
                        <span className="text-[11px] font-semibold text-[#005CA9]">
                          {tkt.category.replaceAll("_", " ")}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">
                      {tkt.subject}
                    </h3>

                    {latestCustomerMsg && (
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {latestCustomerMsg.text || latestCustomerMsg.message}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                      <span className="font-semibold text-slate-700">
                        {tkt.user?.name || "Customer"}
                      </span>
                      {tkt.user?.phone && <span>{tkt.user.phone}</span>}
                      {tkt.user?.email && <span>{tkt.user.email}</span>}
                      {latestCustomerMsg?.createdAt && (
                        <span>
                          {new Date(latestCustomerMsg.createdAt).toLocaleString(
                            [],
                            {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            },
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <select
                      aria-label="Update inquiry status"
                      disabled={updatingId === tkt.id}
                      value={tkt.status}
                      onChange={(e) => void handleStatusChange(tkt.id, e.target.value)}
                      className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-slate-300 focus:border-[#005CA9] focus:outline-none cursor-pointer disabled:opacity-50"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                    {mailtoUrl ? (
                      <a
                        href={mailtoUrl}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#005CA9] hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email</span>
                        <ExternalLink className="w-3 h-3 opacity-80" />
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold cursor-not-allowed">
                        <Mail className="w-3.5 h-3.5" />
                        <span>No Email</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tkt)}
                      title="Delete inquiry"
                      aria-label="Delete inquiry"
                      className="h-9 w-9 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirm Delete Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-100">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Delete Support Inquiry?
              </h3>
              <p className="text-xs text-slate-500">
                Permanently remove <strong>#{deleteTarget.ticketNumber || deleteTarget.id}</strong> ({deleteTarget.subject})?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
