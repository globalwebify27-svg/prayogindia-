"use client";

import React, { useState, useEffect } from "react";
import { Headset, MessageCircle, Mail, ExternalLink } from "lucide-react";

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
  user?: { id?: string; name?: string; email?: string; phone?: string | null };
  messages?: AdminTicketMessage[];
  updatedAt?: string;
}

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTicket, setActiveTicket] = useState<AdminSupportTicket | null>(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setLoading(true);
      fetch("/api/admin/support/tickets")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.data) {
            const list = data.data as AdminSupportTicket[];
            setTickets(list);
            if (list.length > 0) {
              setActiveTicket((prev) => prev ?? list[0]);
            }
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
        <h1 className="text-xl font-black text-slate-900 tracking-tight">
          Support Inquiries
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          View customer inquiries and reply directly via WhatsApp or Email.
        </p>
      </div>

      {/* Desk Interface Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Inquiry Queue */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 font-bold text-xs text-slate-700 flex items-center justify-between">
            <span className="inline-flex items-center gap-2">
              <Headset className="w-4 h-4 text-[#005CA9]" />
              Support Inquiries
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              {tickets.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading inquiries...
              </div>
            ) : tickets.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No inquiries yet
              </div>
            ) : (
              tickets.map((tkt) => (
                <button
                  key={tkt.id}
                  type="button"
                  onClick={() => setActiveTicket(tkt)}
                  className={`w-full text-left p-4 cursor-pointer transition-colors ${
                    activeTicket?.id === tkt.id
                      ? "bg-blue-50/70 border-l-4 border-[#005CA9]"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex justify-between items-center gap-2 mb-1">
                    <span className="font-bold text-xs text-slate-900">
                      #{tkt.ticketNumber || tkt.id}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {tkt.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {tkt.subject}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tkt.user?.name || "Customer"}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Selected Inquiry Details */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-5 flex flex-col">
          {!activeTicket ? (
            <div className="py-20 text-center text-xs text-slate-400">
              Select an inquiry from the list to view details.
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="border-b border-slate-100 pb-4 flex flex-wrap justify-between items-start gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-bold text-[#005CA9]">
                      {(activeTicket.category || "Support").replaceAll("_", " ")}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {activeTicket.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {activeTicket.subject}
                  </h2>
                </div>
                <span className="px-3 py-1 bg-slate-100 text-slate-700 font-bold text-xs rounded-full">
                  #{activeTicket.ticketNumber || activeTicket.id}
                </span>
              </div>

              {/* Customer Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-slate-50/70 border border-slate-200/70 rounded-xl p-3">
                  <span className="text-[11px] text-slate-500 block">Name</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {activeTicket.user?.name || "—"}
                  </span>
                </div>
                <div className="bg-slate-50/70 border border-slate-200/70 rounded-xl p-3">
                  <span className="text-[11px] text-slate-500 block">Phone</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {activeTicket.user?.phone || "—"}
                  </span>
                </div>
                <div className="bg-slate-50/70 border border-slate-200/70 rounded-xl p-3">
                  <span className="text-[11px] text-slate-500 block">Email</span>
                  <span className="font-bold text-slate-900 mt-0.5 block truncate">
                    {activeTicket.user?.email || "—"}
                  </span>
                </div>
              </div>

              {/* Customer Message */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-slate-700 block">
                  Customer Message
                </span>
                {(() => {
                  const customerMsgs = (activeTicket.messages || []).filter(
                    (m) => m.sender !== "Support Desk",
                  );
                  if (customerMsgs.length === 0) {
                    return (
                      <p className="text-xs text-slate-400 italic bg-slate-50 rounded-xl p-4">
                        No inquiry message provided.
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {customerMsgs.map((msg) => (
                        <div
                          key={msg.id}
                          className="bg-slate-50/70 border border-slate-200/70 rounded-xl p-4 text-xs text-slate-800"
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {msg.text || msg.message}
                          </p>
                          <span className="text-[11px] text-slate-400 mt-2 block">
                            {new Date(msg.createdAt).toLocaleString([], {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* External Reply Actions (WhatsApp & Email) */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-slate-500 font-medium">
                  Respond directly to {activeTicket.user?.name || "customer"} via WhatsApp or Email:
                </span>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {(() => {
                    const rawPhone = (activeTicket.user?.phone || "").replace(/\D/g, "");
                    const waPhone =
                      rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
                    const ticketRef = activeTicket.ticketNumber || activeTicket.id;
                    const waText = encodeURIComponent(
                      `Hello ${activeTicket.user?.name || ""}, regarding your Prayog India support ticket #${ticketRef} (${activeTicket.subject}): `,
                    );
                    const waUrl = waPhone
                      ? `https://wa.me/${waPhone}?text=${waText}`
                      : `https://wa.me/?text=${waText}`;
                    const emailSubject = encodeURIComponent(
                      `Re: Support Ticket #${ticketRef} - ${activeTicket.subject}`,
                    );
                    const emailBody = encodeURIComponent(
                      `Hello ${activeTicket.user?.name || ""},\n\nRegarding your support ticket #${ticketRef} (${activeTicket.subject}):\n\n`,
                    );
                    const mailtoUrl = activeTicket.user?.email
                      ? `mailto:${activeTicket.user.email}?subject=${emailSubject}&body=${emailBody}`
                      : "";

                    return (
                      <>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Reply via WhatsApp</span>
                          <ExternalLink className="w-3 h-3 opacity-80" />
                        </a>
                        {mailtoUrl ? (
                          <a
                            href={mailtoUrl}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#005CA9] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Reply via Email</span>
                            <ExternalLink className="w-3 h-3 opacity-80" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold cursor-not-allowed">
                            <Mail className="w-3.5 h-3.5" />
                            <span>No Email Available</span>
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
