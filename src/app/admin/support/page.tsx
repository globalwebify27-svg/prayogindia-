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
      {/* Header Bar */}
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-xl font-black text-slate-900 tracking-tight">
          Customer Support Operations Desk
        </h1>
        <p className="text-xs text-slate-500 font-medium">
          Respond to customer technical support inquiries and hardware lab
          tickets
        </p>
      </div>

      {/* Desk Interface Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Ticket List Queue */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="p-4 bg-slate-50 border-b border-slate-200 font-extrabold text-xs text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Headset className="w-4 h-4 text-[#00AEEF]" /> Support Ticket Queue
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Loading support desk tickets...
              </div>
            ) : tickets.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No support tickets found
              </div>
            ) : (
              tickets.map((tkt) => (
                <div
                  key={tkt.id}
                  onClick={() => setActiveTicket(tkt)}
                  className={`p-4 cursor-pointer transition-colors ${
                    activeTicket?.id === tkt.id
                      ? "bg-[#E0F7FC] border-l-4 border-[#00AEEF]"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-extrabold text-xs text-slate-900">
                      {tkt.ticketNumber || tkt.id}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-blue-100 text-blue-800">
                      {tkt.status}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-800 truncate mb-1">
                    {tkt.subject}
                  </h4>
                  <span className="text-[10px] text-slate-500 font-semibold">
                    {tkt.user?.name || "Customer"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Active Conversation Detail Panel */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-6 min-h-[500px] flex flex-col">
          {!activeTicket ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              Select a ticket from the queue to view thread details
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="border-b border-slate-100 pb-4 flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-[#00AEEF] tracking-wider block">
                    {activeTicket.category || "TECHNICAL_SUPPORT"}
                  </span>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {activeTicket.subject}
                  </h2>
                  <span className="text-xs text-slate-500 font-semibold">
                    Customer: {activeTicket.user?.name} (
                    {activeTicket.user?.email})
                  </span>
                </div>
                <span className="px-3 py-1 bg-slate-100 text-slate-800 font-extrabold text-xs rounded-full">
                  #{activeTicket.ticketNumber || activeTicket.id}
                </span>
              </div>

              {/* Customer Inquiry Details */}
              <div className="flex-1 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Customer
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">
                      {activeTicket.user?.name || "—"}
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Email
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block truncate">
                      {activeTicket.user?.email || "—"}
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Mobile / Phone
                    </span>
                    <span className="text-xs font-bold text-slate-900 mt-0.5 block">
                      {activeTicket.user?.phone || "—"}
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Customer Inquiry Message
                    </span>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      {activeTicket.status}
                    </span>
                  </div>
                  {(() => {
                    const customerMsgs = (activeTicket.messages || []).filter(
                      (m) => m.sender !== "Support Desk",
                    );
                    if (customerMsgs.length === 0) {
                      return (
                        <p className="text-xs text-slate-400 italic">
                          No inquiry message provided.
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-2">
                        {customerMsgs.map((msg) => (
                          <div
                            key={msg.id}
                            className="bg-white border border-slate-200/70 rounded-xl p-3 text-xs text-slate-800"
                          >
                            <p className="whitespace-pre-wrap leading-relaxed font-medium">
                              {msg.text || msg.message}
                            </p>
                            <span className="text-[10px] text-slate-400 mt-1.5 block">
                              Submitted{" "}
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
