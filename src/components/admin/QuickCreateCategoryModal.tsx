"use client";

import React, { useState, useEffect } from "react";
import { X, Upload, Loader2, Plus } from "lucide-react";

interface QuickCreateCategoryModalProps {
  isOpen: boolean;
  mode: "category" | "subcategory";
  initialName?: string;
  parentCategory?: { id?: string | null; name: string; slug: string } | null;
  onClose: () => void;
  onCreated: (created: { name: string; slug: string; mode: "category" | "subcategory" }) => Promise<void> | void;
}

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export const QuickCreateCategoryModal: React.FC<QuickCreateCategoryModalProps> = ({
  isOpen,
  mode,
  initialName = "",
  parentCategory,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState(initialName);
  const [slug, setSlug] = useState(toSlug(initialName));
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName);
    setSlug(toSlug(initialName));
    setSlugTouched(false);
    setDescription("");
    setImageUrl("");
    setUploadNote(null);
    setError(null);
  }, [isOpen, initialName, mode]);

  if (!isOpen) return null;

  const handleUploadImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setUploadNote(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "categories");
      fd.append("format", "webp");

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      const uploaded = Array.isArray(json?.data) ? json.data[0] : null;
      if (!res.ok || !json?.success || !uploaded?.url) {
        setError(json?.message || "Failed to upload image.");
        return;
      }
      setImageUrl(String(uploaded.url));
      const kb = Math.max(1, Math.round((Number(uploaded.bytes) || 0) / 1024));
      const savedPct = Number(uploaded.savingsPercentage) || 0;
      setUploadNote(
        savedPct > 0
          ? `Compressed to WebP (${kb} KB · ${savedPct}% smaller)`
          : `Uploaded as WebP (${kb} KB)`,
      );
    } catch {
      setError("Network error uploading image.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanSlug = toSlug(slug || cleanName);
    if (!cleanName || !cleanSlug) {
      setError("Please enter a valid name.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload =
        mode === "subcategory"
          ? {
              name: cleanName,
              slug: cleanSlug,
              description: description.trim(),
              image: imageUrl.trim(),
              parentId: parentCategory?.id || null,
              parentName: parentCategory?.name || null,
              parentSlug: parentCategory?.slug || null,
            }
          : {
              name: cleanName,
              slug: cleanSlug,
              description: description.trim(),
              image: imageUrl.trim(),
            };

      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if ((res.ok && json?.success) || res.status === 409) {
        await onCreated({ name: cleanName, slug: cleanSlug, mode });
        onClose();
        return;
      }
      setError(json?.message || `Failed to create ${mode}.`);
    } catch {
      setError(`Network error creating ${mode}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        onClick={() => !saving && onClose()}
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {mode === "category" ? "Create New Category" : "Create New Subcategory"}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {mode === "subcategory" && parentCategory?.name
                ? `Under parent category: ${parentCategory.name}`
                : "Will appear immediately in Add Product & Storefront."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {mode === "category" ? "Category Name" : "Subcategory Name"}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (!slugTouched) setSlug(toSlug(val));
                }}
                placeholder={mode === "category" ? "e.g. 3D Printers" : "e.g. Filaments"}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none text-slate-900"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                URL Slug
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(toSlug(e.target.value));
                }}
                placeholder="auto-generated"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none font-mono text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description shown on browse page..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none text-slate-900 resize-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-semibold text-slate-700">
                Image (optional)
              </label>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-[11px] font-semibold cursor-pointer transition-colors">
                {uploading ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Compressing...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3 h-3" />
                    <span>Upload PNG / JPG</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                  disabled={uploading}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleUploadImage(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              {imageUrl.trim() && (
                <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl.trim()}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  setUploadNote(null);
                }}
                placeholder="Upload image or paste URL"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none font-mono text-slate-900"
              />
            </div>
            {uploadNote && (
              <p className="text-[11px] font-medium text-emerald-600 mt-1">
                {uploadNote}
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{mode === "category" ? "Create Category" : "Create Subcategory"}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
