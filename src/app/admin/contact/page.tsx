"use client";

import React, { useEffect, useState } from "react";
import {
  Save,
  ExternalLink,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Phone,
  MapPin,
  HelpCircle,
  FileText,
  ShieldCheck,
} from "lucide-react";
import type {
  ContactPageContent,
  TrustIconKey,
} from "@/lib/contactContentStore";

type TabKey = "header" | "contact" | "trust" | "hubs" | "faq";

const TABS: Array<{
  key: TabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "header", label: "Header & Form", Icon: FileText },
  { key: "contact", label: "Contact & WhatsApp", Icon: Phone },
  { key: "trust", label: "Trust Strip", Icon: ShieldCheck },
  { key: "hubs", label: "Experience Centers", Icon: MapPin },
  { key: "faq", label: "FAQ", Icon: HelpCircle },
];

const inputClass =
  "w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] focus:ring-2 focus:ring-[#005CA9]/15 rounded-xl text-sm text-slate-900 outline-none transition-all";
const labelClass =
  "block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5";

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const copy = [...arr];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export default function AdminContactPage() {
  const [content, setContent] = useState<ContactPageContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("header");
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [newDomain, setNewDomain] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/contact-content")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.success && json.data) {
          setContent(json.data);
        } else {
          setToast({
            type: "error",
            message: json.message || "Failed to load contact content.",
          });
        }
      })
      .catch(() => {
        if (active) {
          setToast({
            type: "error",
            message: "Network error loading contact page content.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const updateContent = (
    updater: (prev: ContactPageContent) => ContactPageContent,
  ) => {
    setContent((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!content) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/contact-content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(content),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setContent(json.data);
        setDirty(false);
        showToast("success", "Contact page changes saved and published live.");
      } else {
        showToast("error", json.message || "Failed to save changes.");
      }
    } catch {
      showToast("error", "Network error while saving changes.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-slate-500 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Contact Page CMS...</span>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-center gap-3 text-rose-700 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{toast?.message || "Unable to load Contact Page content."}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Contact Page Manager
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Edit all text, contact details, Experience Centers, and FAQs shown on{" "}
            <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              /contact
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {dirty && (
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-full">
              Unsaved changes
            </span>
          )}
          <a
            href="/contact"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View Live Page</span>
          </a>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A0A5C] hover:bg-[#005CA9] disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto bg-white p-1.5 rounded-2xl border border-slate-200">
        {TABS.map(({ key, label, Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? "bg-[#0A0A5C] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
        {/* 1. Header & Form */}
        {activeTab === "header" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Status Badge</label>
                <input
                  className={inputClass}
                  value={content.header.statusBadge}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      header: { ...p.header, statusBadge: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Status Hours Text</label>
                <input
                  className={inputClass}
                  value={content.header.statusHours}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      header: { ...p.header, statusHours: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Form Heading</label>
                <input
                  className={inputClass}
                  value={content.header.title}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      header: { ...p.header, title: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Submit Button Label</label>
                <input
                  className={inputClass}
                  value={content.header.submitButtonLabel}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      header: {
                        ...p.header,
                        submitButtonLabel: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Form Subtitle</label>
                <textarea
                  rows={2}
                  className={inputClass}
                  value={content.header.subtitle}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      header: { ...p.header, subtitle: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Inquiry Domains (Dropdown Options)
              </h3>
              <div className="space-y-2">
                {content.inquiryDomains.map((domain, idx) => (
                  <div key={`${domain}-${idx}`} className="flex items-center gap-2">
                    <input
                      className={inputClass}
                      value={domain}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.inquiryDomains];
                          next[idx] = e.target.value;
                          return { ...p, inquiryDomains: next };
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          inquiryDomains: p.inquiryDomains.filter(
                            (_, i) => i !== idx,
                          ),
                        }))
                      }
                      className="p-2.5 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Remove option"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  className={inputClass}
                  placeholder="Add new inquiry domain..."
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newDomain.trim()) {
                      e.preventDefault();
                      updateContent((p) => ({
                        ...p,
                        inquiryDomains: [
                          ...p.inquiryDomains,
                          newDomain.trim(),
                        ],
                      }));
                      setNewDomain("");
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newDomain.trim()) return;
                    updateContent((p) => ({
                      ...p,
                      inquiryDomains: [...p.inquiryDomains, newDomain.trim()],
                    }));
                    setNewDomain("");
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2. Contact & WhatsApp */}
        {activeTab === "contact" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Sidebar Panel Heading</label>
              <input
                className={inputClass}
                value={content.contactInfo.title}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: { ...p.contactInfo, title: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Phone Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.phoneLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      phoneLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Phone Number</label>
              <input
                className={inputClass}
                value={content.contactInfo.phone}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: { ...p.contactInfo, phone: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Email Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.emailLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      emailLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Support Email</label>
              <input
                className={inputClass}
                value={content.contactInfo.email}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: { ...p.contactInfo, email: e.target.value },
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Address Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.addressLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      addressLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Primary Address</label>
              <textarea
                rows={2}
                className={inputClass}
                value={content.contactInfo.primaryAddress}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      primaryAddress: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Secondary Address (Optional)</label>
              <input
                className={inputClass}
                value={content.contactInfo.secondaryAddress}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      secondaryAddress: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Support Hours Note</label>
              <textarea
                rows={2}
                className={inputClass}
                value={content.contactInfo.supportHoursNote}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      supportHoursNote: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>
                WhatsApp Number (digits with country code)
              </label>
              <input
                className={inputClass}
                value={content.contactInfo.whatsappNumber}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      whatsappNumber: e.target.value.replace(/\D/g, ""),
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>WhatsApp Button Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.whatsappLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      whatsappLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Default WhatsApp Message</label>
              <input
                className={inputClass}
                value={content.contactInfo.whatsappPrefill}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      whatsappPrefill: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Existing Customer Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.existingCustomerLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      existingCustomerLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Support Tickets Link Label</label>
              <input
                className={inputClass}
                value={content.contactInfo.supportLinkLabel}
                onChange={(e) =>
                  updateContent((p) => ({
                    ...p,
                    contactInfo: {
                      ...p.contactInfo,
                      supportLinkLabel: e.target.value,
                    },
                  }))
                }
              />
            </div>
          </div>
        )}

        {/* 3. Trust Strip */}
        {activeTab === "trust" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Highlights displayed in the horizontal strip below the contact card.
              </p>
              <button
                type="button"
                onClick={() =>
                  updateContent((p) => ({
                    ...p,
                    trustHighlights: [
                      ...p.trustHighlights,
                      {
                        id: `trust-${Date.now()}`,
                        icon: "zap",
                        title: "New Highlight",
                        description: "Short supporting description.",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Highlight</span>
              </button>
            </div>

            {content.trustHighlights.map((item, idx) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Highlight #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateContent((p) => ({
                        ...p,
                        trustHighlights: p.trustHighlights.filter(
                          (_, i) => i !== idx,
                        ),
                      }))
                    }
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Icon</label>
                    <select
                      className={inputClass}
                      value={item.icon}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.trustHighlights];
                          next[idx] = {
                            ...next[idx],
                            icon: e.target.value as TrustIconKey,
                          };
                          return { ...p, trustHighlights: next };
                        })
                      }
                    >
                      <option value="zap">Lightning (Response)</option>
                      <option value="shield">Shield (Genuine)</option>
                      <option value="building">Building (Hubs)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Title</label>
                    <input
                      className={inputClass}
                      value={item.title}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.trustHighlights];
                          next[idx] = { ...next[idx], title: e.target.value };
                          return { ...p, trustHighlights: next };
                        })
                      }
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className={labelClass}>Description</label>
                    <input
                      className={inputClass}
                      value={item.description}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.trustHighlights];
                          next[idx] = {
                            ...next[idx],
                            description: e.target.value,
                          };
                          return { ...p, trustHighlights: next };
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4. Experience Centers */}
        {activeTab === "hubs" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-slate-100 pb-5">
              <div>
                <label className={labelClass}>Section Title</label>
                <input
                  className={inputClass}
                  value={content.hubsSection.title}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      hubsSection: { ...p.hubsSection, title: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Explore Link Text</label>
                <input
                  className={inputClass}
                  value={content.hubsSection.exploreLinkLabel}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      hubsSection: {
                        ...p.hubsSection,
                        exploreLinkLabel: e.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Section Subtitle</label>
                <input
                  className={inputClass}
                  value={content.hubsSection.subtitle}
                  onChange={(e) =>
                    updateContent((p) => ({
                      ...p,
                      hubsSection: {
                        ...p.hubsSection,
                        subtitle: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Centers &amp; Hubs ({content.hubs.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  updateContent((p) => ({
                    ...p,
                    hubs: [
                      ...p.hubs,
                      {
                        id: `hub-${Date.now()}`,
                        city: "New City",
                        role: "Regional Experience Center",
                        badge: "Walk-in Store",
                        address: "",
                        phone: "+91 87097 89641",
                        hours: "Mon – Sat: 9:30 AM – 7:00 PM",
                        mapUrl: "",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Center</span>
              </button>
            </div>

            {content.hubs.map((hub, idx) => (
              <div
                key={hub.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {hub.city || `Center #${idx + 1}`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          hubs: moveItem(p.hubs, idx, idx - 1),
                        }))
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === content.hubs.length - 1}
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          hubs: moveItem(p.hubs, idx, idx + 1),
                        }))
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          hubs: p.hubs.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>City</label>
                    <input
                      className={inputClass}
                      value={hub.city}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], city: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Badge</label>
                    <input
                      className={inputClass}
                      value={hub.badge}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], badge: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Role / Subtitle</label>
                    <input
                      className={inputClass}
                      value={hub.role}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], role: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className={labelClass}>Full Address</label>
                    <input
                      className={inputClass}
                      value={hub.address}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], address: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Phone</label>
                    <input
                      className={inputClass}
                      value={hub.phone}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], phone: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Opening Hours</label>
                    <input
                      className={inputClass}
                      value={hub.hours}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], hours: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Google Maps URL</label>
                    <input
                      className={inputClass}
                      value={hub.mapUrl}
                      onChange={(e) =>
                        updateContent((p) => {
                          const next = [...p.hubs];
                          next[idx] = { ...next[idx], mapUrl: e.target.value };
                          return { ...p, hubs: next };
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 5. FAQ */}
        {activeTab === "faq" && (
          <div className="space-y-5">
            <div className="flex items-end justify-between gap-4 flex-wrap border-b border-slate-100 pb-4">
              <div className="flex-1 min-w-[200px] max-w-sm">
                <label className={labelClass}>FAQ Section Heading</label>
                <input
                  className={inputClass}
                  value={content.faqTitle}
                  onChange={(e) =>
                    updateContent((p) => ({ ...p, faqTitle: e.target.value }))
                  }
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  updateContent((p) => ({
                    ...p,
                    faqs: [
                      ...p.faqs,
                      {
                        id: `faq-${Date.now()}`,
                        question: "New question?",
                        answer: "",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add FAQ</span>
              </button>
            </div>

            {content.faqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Question #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          faqs: moveItem(p.faqs, idx, idx - 1),
                        }))
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === content.faqs.length - 1}
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          faqs: moveItem(p.faqs, idx, idx + 1),
                        }))
                      }
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateContent((p) => ({
                          ...p,
                          faqs: p.faqs.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Question</label>
                  <input
                    className={inputClass}
                    value={faq.question}
                    onChange={(e) =>
                      updateContent((p) => {
                        const next = [...p.faqs];
                        next[idx] = { ...next[idx], question: e.target.value };
                        return { ...p, faqs: next };
                      })
                    }
                  />
                </div>
                <div>
                  <label className={labelClass}>Answer</label>
                  <textarea
                    rows={3}
                    className={inputClass}
                    value={faq.answer}
                    onChange={(e) =>
                      updateContent((p) => {
                        const next = [...p.faqs];
                        next[idx] = { ...next[idx], answer: e.target.value };
                        return { ...p, faqs: next };
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
