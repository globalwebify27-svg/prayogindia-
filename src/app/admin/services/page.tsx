"use client";

import React, { useState, useEffect } from "react";
import {
  Wrench,
  Search,
  Phone,
  Mail,
  Calendar,
  RefreshCw,
  Eye,
  X,
  Cpu,
  Wind,
  Factory,
  BriefcaseBusiness,
  MessageSquare,
  User,
  Trash2,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";

function renderTextWithLinks(text: string): React.ReactNode {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[#005CA9] hover:text-[#003E7E] font-medium underline underline-offset-2 break-all"
        >
          <span>{part}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const SERVICE_TYPES = [
  {
    slug: "all",
    label: "All Enquiries",
    icon: Wrench,
    color: "text-slate-600",
  },
  {
    slug: "STEM_LAB_SETUP",
    label: "STEM Lab Setup",
    icon: Cpu,
    color: "text-blue-600",
  },
  {
    slug: "ROBOTICS_LAB_SETUP",
    label: "Robotics Lab",
    icon: Cpu,
    color: "text-purple-600",
  },
  {
    slug: "DRONE_LAB_SETUP",
    label: "Drone Lab",
    icon: Wind,
    color: "text-sky-600",
  },
  {
    slug: "INDUSTRIAL_PROJECTS",
    label: "Industrial Projects",
    icon: Factory,
    color: "text-orange-600",
  },
  {
    slug: "CONSULTANCY",
    label: "Consultancy",
    icon: BriefcaseBusiness,
    color: "text-emerald-600",
  },
];

const STATUS_OPTIONS = [
  {
    value: "NEW",
    label: "New",
    color: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    value: "CONTACTED",
    label: "Contacted",
    color: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    value: "IN_PROGRESS",
    label: "In Progress",
    color: "bg-purple-100 text-purple-800 border-purple-200",
  },
  {
    value: "CLOSED",
    label: "Closed",
    color: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
];

interface AdminServiceEnquiry {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  organization?: string;
  message?: string;
  notes?: string;
  status?: string;
  createdAt?: string;
  user?: { id?: string; name?: string | null; email?: string | null } | null;
  service?: { id?: string; name?: string; slug?: string } | null;
}

export default function AdminServicesPage() {
  const [enquiries, setEnquiries] = useState<AdminServiceEnquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedService, setSelectedService] = useState("all");
  const [selectedEnquiry, setSelectedEnquiry] = useState<AdminServiceEnquiry | null>(null);
  const [copiedField, setCopiedField] = useState<"phone" | "email" | null>(null);

  const handleCopyValue = (field: "phone" | "email", value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };
  const [localStatuses, setLocalStatuses] = useState<Record<string, string>>(
    {},
  );

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/services");
      const data = await res.json();
      if (data.success) {
        const rows = (data.data || []) as AdminServiceEnquiry[];
        setEnquiries(rows);
        const initialStatuses: Record<string, string> = {};
        rows.forEach((e) => {
          initialStatuses[e.id] = e.status || "NEW";
        });
        setLocalStatuses((prev) => ({ ...initialStatuses, ...prev }));
      }
    } catch {
      setEnquiries([]);
    } finally {
      setLoading(false);
    }
  };

  // Load all enquiries once on mount — tab switching filters instantaneously with zero flicker/shake
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void fetchData();
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const normalizeSlug = (slug?: string) =>
    (slug || "").toLowerCase().replace(/[-_]/g, "");

  const filteredEnquiries = enquiries.filter((e) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !searchQuery ||
      e.name?.toLowerCase().includes(q) ||
      e.email?.toLowerCase().includes(q) ||
      e.phone?.includes(q) ||
      e.message?.toLowerCase().includes(q) ||
      e.notes?.toLowerCase().includes(q) ||
      e.service?.name?.toLowerCase().includes(q);

    const matchesService =
      selectedService === "all" ||
      normalizeSlug(e.service?.slug) === normalizeSlug(selectedService);

    return matchesSearch && matchesService;
  });

  const getStatusForEnquiry = (id: string) => localStatuses[id] || "NEW";

  const getStatusConfig = (status: string) =>
    STATUS_OPTIONS.find((s) => s.value === status) || STATUS_OPTIONS[0];

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setLocalStatuses((prev) => ({ ...prev, [id]: newStatus }));
    try {
      await fetch("/api/admin/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: newStatus }),
      });
      setEnquiries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, status: newStatus } : e)),
      );
      if (selectedEnquiry && selectedEnquiry.id === id) {
        setSelectedEnquiry((prev) =>
          prev ? { ...prev, status: newStatus } : null,
        );
      }
    } catch (err) {
      console.error("Failed to update status on server:", err);
    }
  };

  const handleDeleteEnquiry = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this enquiry?")) return;
    try {
      const res = await fetch(`/api/admin/services?id=${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        setEnquiries((prev) => prev.filter((e) => e.id !== id));
        if (selectedEnquiry?.id === id) setSelectedEnquiry(null);
      }
    } catch (err) {
      console.error("Failed to delete enquiry:", err);
    }
  };

  const totalThisMonth = enquiries.filter((e) => {
    if (!e.createdAt) return false;
    const d = new Date(e.createdAt);
    const now = new Date();
    return (
      d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    );
  }).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Lab Setup Enquiry
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Manage B2B & institutional enquiries for STEM Labs, Robotics, Drone
            Labs, and consultancy services
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all shadow-2xs cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          {
            label: "Total Enquiries",
            value: enquiries.length,
            color: "bg-slate-50 border-slate-200",
            valueColor: "text-slate-900",
          },
          {
            label: "This Month",
            value: totalThisMonth,
            color: "bg-blue-50 border-blue-200",
            valueColor: "text-blue-800",
          },
          {
            label: "New / Unread",
            value: enquiries.filter((e) => getStatusForEnquiry(e.id) === "NEW")
              .length,
            color: "bg-amber-50 border-amber-200",
            valueColor: "text-amber-800",
          },
          {
            label: "Closed / Done",
            value: enquiries.filter(
              (e) => getStatusForEnquiry(e.id) === "CLOSED",
            ).length,
            color: "bg-emerald-50 border-emerald-200",
            valueColor: "text-emerald-800",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`rounded-2xl border p-4 ${stat.color} flex flex-col`}
          >
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              {stat.label}
            </span>
            <span className={`text-3xl font-black mt-1 ${stat.valueColor}`}>
              {stat.value}
            </span>
          </div>
        ))}
      </div>

      {/* Service Type Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {SERVICE_TYPES.map((svc) => {
          const Icon = svc.icon;
          const count =
            svc.slug === "all"
              ? enquiries.length
              : enquiries.filter(
                  (e) =>
                    normalizeSlug(e.service?.slug) === normalizeSlug(svc.slug),
                ).length;

          return (
            <button
              key={svc.slug}
              onClick={() => setSelectedService(svc.slug)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer border whitespace-nowrap ${
                selectedService === svc.slug
                  ? "bg-[#0B132B] text-white border-[#0B132B]"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {svc.slug !== "all" && (
                <Icon
                  className={`w-3.5 h-3.5 ${selectedService === svc.slug ? "text-[#00AEEF]" : svc.color}`}
                />
              )}
              <span>{svc.label}</span>
              {count > 0 && (
                <span
                  className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                    selectedService === svc.slug
                      ? "bg-[#00AEEF] text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, email, phone or message..."
          className="flex-1 bg-transparent text-xs font-bold text-slate-900 focus:outline-none placeholder:text-slate-400 placeholder:font-normal"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Enquiries Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-black uppercase text-[10px] tracking-wider">
              <tr>
                <th className="p-4">Customer</th>
                <th className="p-4">Service Type</th>
                <th className="p-4">Contact</th>
                <th className="p-4">Notes (Optional) / Message</th>
                <th className="p-4">Date</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-3 text-slate-400">
                      <RefreshCw className="w-6 h-6 animate-spin text-[#00AEEF]" />
                      <span className="text-xs">
                        Loading service enquiries...
                      </span>
                    </div>
                  </td>
                </tr>
              ) : filteredEnquiries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-3 text-slate-400">
                      <Wrench className="w-8 h-8 opacity-30" />
                      <span className="text-xs font-bold">
                        No service enquiries found
                      </span>
                      <span className="text-[11px]">
                        Enquiries submitted via the services pages will appear
                        here
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEnquiries.map((enq) => {
                  const status = getStatusForEnquiry(enq.id);
                  const statusConfig = getStatusConfig(status);
                  return (
                    <tr
                      key={enq.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      {/* Customer */}
                      <td className="p-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center font-black text-slate-600 text-sm shrink-0">
                            {(enq.name || "?")[0].toUpperCase()}
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900">
                              {enq.name}
                            </div>
                            {enq.user && (
                              <div className="text-[10px] text-[#00AEEF] font-bold">
                                Registered Customer
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Service Type */}
                      <td className="p-4">
                        <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg text-[11px] font-bold">
                          <Wrench className="w-3 h-3" />
                          {enq.service?.name || "—"}
                        </span>
                      </td>

                      {/* Contact */}
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-[11px] text-slate-700 font-bold">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          {enq.phone}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          {enq.email}
                        </div>
                      </td>

                      {/* Notes / Message Preview */}
                      <td className="p-4 max-w-xs">
                        <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                          {enq.notes || enq.message}
                        </p>
                      </td>

                      {/* Date */}
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 font-bold">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          {enq.createdAt
                            ? new Date(enq.createdAt).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "—"}
                        </div>
                      </td>

                      {/* Status Dropdown */}
                      <td className="p-4">
                        <select
                          value={status}
                          onChange={(e) =>
                            handleUpdateStatus(enq.id, e.target.value)
                          }
                          className={`border rounded-lg px-2 py-1 text-[11px] font-bold focus:outline-none cursor-pointer ${statusConfig.color}`}
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Action Buttons */}
                      <td className="p-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedEnquiry(enq)}
                            className="px-3 py-1.5 bg-[#0B132B] hover:bg-[#00AEEF] text-white rounded-xl font-bold text-[11px] transition-all inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          <button
                            onClick={() => handleDeleteEnquiry(enq.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-xl transition-all cursor-pointer"
                            title="Delete Enquiry"
                            aria-label="Delete Enquiry"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lab Setup Enquiry Detail Modal */}
      {selectedEnquiry && (() => {
        const currentStatus = getStatusForEnquiry(selectedEnquiry.id);
        const initials = (selectedEnquiry.name || "C")
          .replace(/[^a-zA-Z\s]/g, " ")
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || "")
          .join("") || "C";
        const submittedDate = selectedEnquiry.createdAt
          ? new Date(selectedEnquiry.createdAt).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })
          : "—";

        const currentStatusMeta =
          STATUS_OPTIONS.find((s) => s.value === currentStatus) || STATUS_OPTIONS[0];
        const reqText =
          selectedEnquiry.notes ||
          selectedEnquiry.message ||
          "No additional requirements provided.";

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              onClick={() => setSelectedEnquiry(null)}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs animate-in fade-in"
            />
            <div className="relative max-w-xl w-full bg-white rounded-2xl shadow-2xl border border-slate-200/80 ring-1 ring-slate-900/5 z-10 overflow-hidden animate-in zoom-in-95 max-h-[90vh] flex flex-col">
              {/* Clean Header */}
              <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4 bg-white">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#003E7E] to-[#0A0A5C] text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider">
                        Lab Setup Enquiry
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${currentStatusMeta.color}`}
                      >
                        {currentStatusMeta.label}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 tracking-tight truncate mt-0.5">
                      {selectedEnquiry.name}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedEnquiry.service?.name || "Lab Setup"} · Submitted{" "}
                      {submittedDate}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedEnquiry(null)}
                  className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer p-1.5 shrink-0"
                  aria-label="Close modal"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-5 overflow-y-auto">
                {/* Clean Contact Grid with Copy Actions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50">
                  <div className="p-3.5 space-y-1 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                        Phone
                      </span>
                      <a
                        href={`tel:${selectedEnquiry.phone}`}
                        className="inline-flex items-center gap-2 text-sm font-medium text-slate-900 hover:text-[#005CA9] transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-400 stroke-[1.75]" />
                        <span>{selectedEnquiry.phone}</span>
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyValue("phone", selectedEnquiry.phone || "")}
                      title="Copy phone number"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedField === "phone" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="p-3.5 space-y-1 min-w-0 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                        Email
                      </span>
                      <a
                        href={`mailto:${selectedEnquiry.email}`}
                        className="inline-flex items-center gap-2 text-sm font-medium text-slate-900 hover:text-[#005CA9] transition-colors max-w-full"
                      >
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[1.75]" />
                        <span className="truncate">{selectedEnquiry.email}</span>
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyValue("email", selectedEnquiry.email || "")}
                      title="Copy email address"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedField === "email" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Requirements / Notes (with clickable links) */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400 stroke-[1.75]" />
                    <span>Customer Requirements</span>
                  </span>
                  <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {renderTextWithLinks(reqText)}
                  </div>
                </div>

                {/* Requirement Summary (if distinct from Notes) */}
                {selectedEnquiry.notes &&
                  selectedEnquiry.message &&
                  selectedEnquiry.notes !== selectedEnquiry.message && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                        Original Message
                      </span>
                      <p className="text-xs text-slate-600 leading-relaxed bg-white border border-slate-200/70 rounded-xl p-3">
                        {selectedEnquiry.message}
                      </p>
                    </div>
                  )}

                {/* Linked Account */}
                {selectedEnquiry.user && (
                  <div className="bg-blue-50/60 border border-blue-100 px-3.5 py-2.5 rounded-xl flex items-center gap-2.5">
                    <User className="w-4 h-4 text-[#005CA9] shrink-0" />
                    <div className="text-xs min-w-0">
                      <span className="font-semibold text-slate-900">
                        {selectedEnquiry.user.name}
                      </span>
                      <span className="text-slate-500 ml-1.5 truncate">
                        ({selectedEnquiry.user.email})
                      </span>
                    </div>
                  </div>
                )}

                {/* Segmented Status Selector */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block">
                    Enquiry Status
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                    {STATUS_OPTIONS.map((s) => {
                      const active = currentStatus === s.value;
                      return (
                        <button
                          key={s.value}
                          onClick={() =>
                            handleUpdateStatus(selectedEnquiry.id, s.value)
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                            active
                              ? `${s.color} shadow-xs`
                              : "border-transparent text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Clean Footer Actions */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <a
                    href={`tel:${selectedEnquiry.phone}`}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#0A0A5C] hover:bg-[#005CA9] text-white px-4 py-2 rounded-xl font-semibold text-xs transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Now</span>
                  </a>
                  <a
                    href={`mailto:${selectedEnquiry.email}`}
                    className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 px-4 py-2 rounded-xl font-semibold text-xs transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Reply</span>
                  </a>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleDeleteEnquiry(selectedEnquiry.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                    title="Delete Enquiry"
                    aria-label="Delete Enquiry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setSelectedEnquiry(null)}
                    className="px-3.5 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
