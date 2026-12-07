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
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {tkt.status.replaceAll("_", " ")}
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
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
