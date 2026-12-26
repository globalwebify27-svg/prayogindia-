"use client";

import React, { useEffect, useState } from "react";
import {
  Save,
  ExternalLink,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
} from "lucide-react";
import type { EditableServiceContent } from "@/lib/servicesContentStore";
import { compressImageOnClient } from "@/lib/clientImageCompressor";

type SectionTab = "hero" | "scope" | "roadmap" | "gallery" | "quote";

const SECTION_TABS: Array<{ key: SectionTab; label: string }> = [
  { key: "hero", label: "Hero & Metrics" },
  { key: "scope", label: "Scope & Deliverables" },
  { key: "roadmap", label: "Roadmap" },
  { key: "gallery", label: "Applications & Gallery" },
  { key: "quote", label: "Quote Form & Helpline" },
];

const inputClass =
  "w-full px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] focus:ring-2 focus:ring-[#005CA9]/15 rounded-xl text-sm text-slate-900 outline-none transition-all";
const labelClass =
  "block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5";

export default function AdminServicesContentPage() {
  const [services, setServices] = useState<EditableServiceContent[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<EditableServiceContent | null>(null);
  const [sectionTab, setSectionTab] = useState<SectionTab>("hero");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [newFeature, setNewFeature] = useState("");
  const [newApplication, setNewApplication] = useState("");
  const [newGalleryUrl, setNewGalleryUrl] = useState("");
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const handleCompressedImageUpload = async (
    file: File | undefined,
    fieldKey: "image" | "bannerImage" | "gallery",
    onUploaded: (url: string) => void,
  ) => {
    if (!file) return;
    const allowed = ["image/jpeg", "image/jpg", "image/png"];
    if (!allowed.includes(file.type.toLowerCase())) {
      showToast("error", "Please select a JPG or PNG image file.");
      return;
    }

    setUploadingField(fieldKey);
    try {
      let uploadFile: File = file;
      let clientSavedPct = 0;

      try {
        const comp = await compressImageOnClient(file, {
          maxWidth: 1600,
          maxHeight: 1600,
          quality: 0.8,
        });
        if (comp?.file) {
          uploadFile = comp.file;
          clientSavedPct = Math.round(comp.savingsPercentage || 0);
        }
      } catch {
        // Fallback to server-side Sharp compression
      }

      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("folder", "services");
      formData.append("format", "webp");

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      const uploaded = Array.isArray(json.data) ? json.data[0] : null;

      if (json.success && uploaded?.url) {
        onUploaded(uploaded.url);
        const savedPct = Math.max(
          clientSavedPct,
          Math.round(uploaded.savingsPercentage || 0),
        );
        const sizeKb = uploaded.bytes
          ? `${Math.max(1, Math.round(uploaded.bytes / 1024))} KB`
          : "";
        showToast(
          "success",
          `Image uploaded & compressed${sizeKb ? ` (${sizeKb})` : ""}${savedPct > 0 ? ` — saved ${savedPct}%` : ""}.`,
        );
      } else {
        showToast("error", json.message || "Failed to upload image.");
      }
    } catch {
      showToast("error", "Network error while uploading image.");
    } finally {
      setUploadingField(null);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/admin/services-content")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setServices(json.data);
          setSelectedId(json.data[0].id);
          setDraft(json.data[0]);
        } else {
          setToast({
            type: "error",
            message: json.message || "Failed to load service pages.",
          });
        }
      })
      .catch(() => {
        if (active) {
          setToast({
            type: "error",
            message: "Network error loading service content.",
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

  const selectService = (id: string) => {
    const found = services.find((s) => s.id === id);
    if (!found) return;
    setSelectedId(id);
    setDraft(found);
    setDirty(false);
  };

  const updateDraft = (
    updater: (prev: EditableServiceContent) => EditableServiceContent,
  ) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/services-content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setServices((prev) =>
          prev.map((s) => (s.id === json.data.id ? json.data : s)),
        );
        setDraft(json.data);
        setDirty(false);
        showToast(
          "success",
          json.message || "Service page updated and published live.",
        );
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
        <span>Loading Service Pages CMS...</span>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-center gap-3 text-rose-700 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{toast?.message || "Unable to load service pages."}</span>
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
            Service Pages Manager
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Edit all text, images, deliverables, roadmaps, and contact details
            for every service page.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {dirty && (
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-full">
              Unsaved changes
            </span>
          )}
          <a
            href={`/services/${draft.slug}`}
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

      {/* Service Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {services.map((s) => {
          const active = s.id === selectedId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => selectService(s.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? "bg-[#0A0A5C] text-white border-[#0A0A5C]"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {s.name}
            </button>
          );
        })}
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto bg-white p-1.5 rounded-2xl border border-slate-200">
        {SECTION_TABS.map((tab) => {
          const active = sectionTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSectionTab(tab.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Editor Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
        {sectionTab === "hero" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={labelClass}>Service Title</label>
                <input
                  className={inputClass}
                  value={draft.name}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Short Description (Hero)</label>
                <textarea
                  rows={2}
                  className={inputClass}
                  value={draft.shortDescription}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      shortDescription: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <label className={labelClass}>Card Image (JPG / PNG)</label>
                <div className="flex items-center gap-2">
                  <input
                    className={inputClass}
                    placeholder="Image URL or upload JPG / PNG"
                    value={draft.image}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, image: e.target.value }))
                    }
                  />
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold shrink-0 cursor-pointer transition-colors">
                    {uploadingField === "image" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingField === "image" ? "Uploading..." : "Upload"}</span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        handleCompressedImageUpload(f, "image", (url) =>
                          updateDraft((p) => ({ ...p, image: url })),
                        );
                      }}
                    />
                  </label>
                </div>
                {draft.image && (
                  <img
                    src={draft.image}
                    alt="Card preview"
                    className="h-24 w-40 object-cover rounded-xl border border-slate-200 bg-slate-50"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className={labelClass}>Hero Banner Image (JPG / PNG)</label>
                <div className="flex items-center gap-2">
                  <input
                    className={inputClass}
                    placeholder="Image URL or upload JPG / PNG"
                    value={draft.bannerImage}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, bannerImage: e.target.value }))
                    }
                  />
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold shrink-0 cursor-pointer transition-colors">
                    {uploadingField === "bannerImage" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {uploadingField === "bannerImage" ? "Uploading..." : "Upload"}
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        handleCompressedImageUpload(f, "bannerImage", (url) =>
                          updateDraft((p) => ({ ...p, bannerImage: url })),
                        );
                      }}
                    />
                  </label>
                </div>
                {draft.bannerImage && (
                  <img
                    src={draft.bannerImage}
                    alt="Hero banner preview"
                    className="h-24 w-40 object-cover rounded-xl border border-slate-200 bg-slate-50"
                  />
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Highlights ({draft.highlights.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      highlights: [...p.highlights, "New Highlight"],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Point</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {draft.highlights.map((h, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      className={inputClass}
                      value={h}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const next = [...p.highlights];
                          next[i] = e.target.value;
                          return { ...p, highlights: next };
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          highlights: p.highlights.filter((_, idx) => idx !== i),
                        }))
                      }
                      className="p-2 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                      title="Remove highlight"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Key Metrics Strip ({draft.metrics.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((p) => ({
                      ...p,
                      metrics: [
                        ...p.metrics,
                        { label: "Metric", value: "Value", sublabel: "Details" },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Point</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {draft.metrics.map((m, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        className={inputClass}
                        placeholder="Label"
                        value={m.label}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.metrics];
                            next[i] = { ...next[i], label: e.target.value };
                            return { ...p, metrics: next };
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            metrics: p.metrics.filter((_, idx) => idx !== i),
                          }))
                        }
                        className="p-2 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                        title="Remove metric"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        className={inputClass}
                        placeholder="Value"
                        value={m.value}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.metrics];
                            next[i] = { ...next[i], value: e.target.value };
                            return { ...p, metrics: next };
                          })
                        }
                      />
                      <input
                        className={inputClass}
                        placeholder="Sublabel"
                        value={m.sublabel}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.metrics];
                            next[i] = { ...next[i], sublabel: e.target.value };
                            return { ...p, metrics: next };
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {sectionTab === "scope" && (
          <div className="space-y-6">
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Scope Section Heading</label>
                <input
                  className={inputClass}
                  value={draft.scopeHeading}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, scopeHeading: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Full Service Description</label>
                <textarea
                  rows={4}
                  className={inputClass}
                  value={draft.description}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className={labelClass}>Compliance Guarantee Note</label>
                <textarea
                  rows={2}
                  className={inputClass}
                  value={draft.complianceNote}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      complianceNote: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div>
                <label className={labelClass}>Deliverables Heading</label>
                <input
                  className={inputClass}
                  value={draft.deliverablesHeading}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      deliverablesHeading: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                {draft.features.map((feat, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      className={inputClass}
                      value={feat}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const next = [...p.features];
                          next[idx] = e.target.value;
                          return { ...p, features: next };
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          features: p.features.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-2.5 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  className={inputClass}
                  placeholder="Add new deliverable item..."
                  value={newFeature}
                  onChange={(e) => setNewFeature(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFeature.trim()) return;
                    updateDraft((p) => ({
                      ...p,
                      features: [...p.features, newFeature.trim()],
                    }));
                    setNewFeature("");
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

        {sectionTab === "roadmap" && (
          <div className="space-y-5">
            <div className="flex items-end justify-between gap-4 flex-wrap">
              <div className="flex-1 min-w-[200px]">
                <label className={labelClass}>Roadmap Heading</label>
                <input
                  className={inputClass}
                  value={draft.roadmapHeading}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, roadmapHeading: e.target.value }))
                  }
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  updateDraft((p) => ({
                    ...p,
                    roadmapSteps: [
                      ...p.roadmapSteps,
                      {
                        step: String(p.roadmapSteps.length + 1).padStart(2, "0"),
                        title: "New Step",
                        desc: "",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Step</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {draft.roadmapSteps.map((st, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="grid grid-cols-5 gap-2">
                    <input
                      className={inputClass}
                      value={st.step}
                      onChange={(e) =>
                        updateDraft((p) => {
                          const next = [...p.roadmapSteps];
                          next[idx] = { ...next[idx], step: e.target.value };
                          return { ...p, roadmapSteps: next };
                        })
                      }
                    />
                    <div className="col-span-3">
                      <input
                        className={inputClass}
                        placeholder="Step title"
                        value={st.title}
                        onChange={(e) =>
                          updateDraft((p) => {
                            const next = [...p.roadmapSteps];
                            next[idx] = { ...next[idx], title: e.target.value };
                            return { ...p, roadmapSteps: next };
                          })
                        }
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          roadmapSteps: p.roadmapSteps.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-2 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer flex items-center justify-center"
                      title="Remove step"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    className={inputClass}
                    placeholder="Step description"
                    value={st.desc}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const next = [...p.roadmapSteps];
                        next[idx] = { ...next[idx], desc: e.target.value };
                        return { ...p, roadmapSteps: next };
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {sectionTab === "gallery" && (
          <div className="space-y-6">
            <div className="space-y-3">
              <div>
                <label className={labelClass}>Applications Heading</label>
                <input
                  className={inputClass}
                  value={draft.applicationsHeading}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      applicationsHeading: e.target.value,
                    }))
                  }
                />
              </div>
              {draft.applications.map((app, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    className={inputClass}
                    value={app}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const next = [...p.applications];
                        next[idx] = e.target.value;
                        return { ...p, applications: next };
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        applications: p.applications.filter(
                          (_, i) => i !== idx,
                        ),
                      }))
                    }
                    className="p-2.5 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <input
                  className={inputClass}
                  placeholder="Add applicable tier..."
                  value={newApplication}
                  onChange={(e) => setNewApplication(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newApplication.trim()) return;
                    updateDraft((p) => ({
                      ...p,
                      applications: [...p.applications, newApplication.trim()],
                    }));
                    setNewApplication("");
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div>
                <label className={labelClass}>Gallery Heading</label>
                <input
                  className={inputClass}
                  value={draft.galleryHeading}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      galleryHeading: e.target.value,
                    }))
                  }
                />
              </div>
              {draft.gallery.map((url, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  {url && (
                    <img
                      src={url}
                      alt={`Gallery ${idx + 1}`}
                      className="h-10 w-14 object-cover rounded-lg border border-slate-200 bg-slate-50 shrink-0"
                    />
                  )}
                  <input
                    className={inputClass}
                    value={url}
                    onChange={(e) =>
                      updateDraft((p) => {
                        const next = [...p.gallery];
                        next[idx] = e.target.value;
                        return { ...p, gallery: next };
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((p) => ({
                        ...p,
                        gallery: p.gallery.filter((_, i) => i !== idx),
                      }))
                    }
                    className="p-2.5 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <input
                  className={inputClass}
                  placeholder="Paste image URL or upload JPG / PNG..."
                  value={newGalleryUrl}
                  onChange={(e) => setNewGalleryUrl(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newGalleryUrl.trim()) return;
                    updateDraft((p) => ({
                      ...p,
                      gallery: [...p.gallery, newGalleryUrl.trim()],
                    }));
                    setNewGalleryUrl("");
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add URL</span>
                </button>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0A0A5C] hover:bg-[#005CA9] text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors">
                  {uploadingField === "gallery" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {uploadingField === "gallery"
                      ? "Uploading..."
                      : "Upload JPG/PNG"}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    className="hidden"
                    disabled={uploadingField !== null}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      handleCompressedImageUpload(f, "gallery", (url) =>
                        updateDraft((p) => ({
                          ...p,
                          gallery: [...p.gallery, url],
                        })),
                      );
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {sectionTab === "quote" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Quotation Form Heading</label>
              <input
                className={inputClass}
                value={draft.quoteHeading}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, quoteHeading: e.target.value }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Quotation Form Subtitle</label>
              <textarea
                rows={2}
                className={inputClass}
                value={draft.quoteSubtitle}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, quoteSubtitle: e.target.value }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>Helpline Phone</label>
              <input
                className={inputClass}
                value={draft.helplinePhone}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, helplinePhone: e.target.value }))
                }
              />
            </div>
            <div>
              <label className={labelClass}>
                WhatsApp Number (digits with country code)
              </label>
              <input
                className={inputClass}
                value={draft.whatsappNumber}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    whatsappNumber: e.target.value.replace(/\D/g, ""),
                  }))
                }
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Helpline Email</label>
              <input
                className={inputClass}
                value={draft.helplineEmail}
                onChange={(e) =>
                  updateDraft((p) => ({ ...p, helplineEmail: e.target.value }))
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
