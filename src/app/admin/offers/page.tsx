"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  PromoCoupon,
  CustomerTypeScope,
  DiscountType,
} from "@/data/promoData";
import { Edit2, Plus, Search, Tag, Trash2, X } from "lucide-react";

const SCOPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "All", label: "All" },
  { value: "B2B-only", label: "B2B" },
  { value: "B2C-only", label: "B2C" },
  { value: "Walk-in-only", label: "Walk-in" },
  { value: "Registered-customer", label: "Registered" },
  { value: "New-customer", label: "New Users" },
];

const SCOPE_BADGE: Record<CustomerTypeScope, { label: string; classes: string }> = {
  "B2B-only": {
    label: "B2B",
    classes: "bg-purple-50 text-purple-700 border-purple-200",
  },
  "B2C-only": {
    label: "B2C",
    classes: "bg-blue-50 text-blue-700 border-blue-200",
  },
  "Walk-in-only": {
    label: "Walk-in POS",
    classes: "bg-amber-50 text-amber-700 border-amber-200",
  },
  "Registered-customer": {
    label: "Registered",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  "New-customer": {
    label: "New Users",
    classes: "bg-pink-50 text-pink-700 border-pink-200",
  },
  All: {
    label: "All Customers",
    classes: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

const DEFAULT_COUPON_FORM: Omit<PromoCoupon, "id" | "usageCount"> = {
  code: "",
  description: "",
  discountType: "percentage",
  discountValue: 10,
  minOrderValue: 1000,
  maxDiscountAmount: 1000,
  customerTypeScope: "All",
  applicableCategory: "All",
  usageLimitGlobal: 500,
  usageLimitPerUser: 1,
  restrictedUserEmails: [],
  expiryDate: "",
  isActive: true,
};

export default function AdminOffersPage() {
  const [coupons, setCoupons] = useState<PromoCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterScope, setFilterScope] = useState<string>("All");

  useEffect(() => {
    fetch("/api/admin/offers", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          setCoupons(data.data);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Omit<PromoCoupon, "id" | "usageCount">>(
    DEFAULT_COUPON_FORM,
  );
  const [restrictedEmailInput, setRestrictedEmailInput] = useState("");

  const openNewModal = () => {
    setEditingId(null);
    setFormError(null);
    setFormData({
      ...DEFAULT_COUPON_FORM,
      expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    });
    setRestrictedEmailInput("");
    setShowModal(true);
  };

  const openEditModal = (coupon: PromoCoupon) => {
    setEditingId(coupon.id);
    setFormError(null);
    setFormData({
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minOrderValue: coupon.minOrderValue,
      maxDiscountAmount: coupon.maxDiscountAmount,
      customerTypeScope: coupon.customerTypeScope,
      applicableCategory: coupon.applicableCategory || "All",
      usageLimitGlobal: coupon.usageLimitGlobal,
      usageLimitPerUser: coupon.usageLimitPerUser,
      restrictedUserEmails: coupon.restrictedUserEmails || [],
      expiryDate: coupon.expiryDate,
      isActive: coupon.isActive,
    });
    setRestrictedEmailInput(
      coupon.restrictedUserEmails ? coupon.restrictedUserEmails.join(", ") : "",
    );
    setShowModal(true);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.code.trim() || saving) return;

    setSaving(true);
    setFormError(null);

    const emailsArray = restrictedEmailInput
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    const payload = {
      ...(editingId ? { id: editingId } : {}),
      ...formData,
      code: formData.code.toUpperCase().trim(),
      restrictedUserEmails: emailsArray,
    };

    try {
      const res = await fetch("/api/admin/offers", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || "Failed to save coupon.");
        return;
      }

      const saved: PromoCoupon = data.data;
      if (editingId) {
        setCoupons((prev) => prev.map((c) => (c.id === editingId ? saved : c)));
      } else {
        setCoupons((prev) => [saved, ...prev]);
      }
      setShowModal(false);
    } catch {
      setFormError("Network error while saving coupon.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    if (!confirm("Delete this coupon?")) return;
    try {
      const res = await fetch("/api/admin/offers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCoupons((prev) => prev.filter((c) => c.id !== id));
      }
    } catch {
      // Ignore
    }
  };

  const toggleCouponStatus = async (id: string) => {
    const target = coupons.find((c) => c.id === id);
    if (!target) return;
    const nextStatus = !target.isActive;

    setCoupons((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isActive: nextStatus } : c)),
    );

    try {
      const res = await fetch("/api/admin/offers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isActive: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setCoupons((prev) =>
          prev.map((c) => (c.id === id ? { ...c, isActive: !nextStatus } : c)),
        );
      }
    } catch {
      setCoupons((prev) =>
        prev.map((c) => (c.id === id ? { ...c, isActive: !nextStatus } : c)),
      );
    }
  };

  const activeCount = useMemo(() => coupons.filter((c) => c.isActive).length, [coupons]);

  const filteredCoupons = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return coupons.filter((c) => {
      const matchesSearch =
        !q || c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
      const matchesScope = filterScope === "All" || c.customerTypeScope === filterScope;
      return matchesSearch && matchesScope;
    });
  }, [coupons, searchQuery, filterScope]);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Clean Compact Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Offers &amp; Coupons
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {coupons.length} coupons • {activeCount} active
            </p>
          </div>
        </div>

        <button
          onClick={openNewModal}
          className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs w-fit"
        >
          <Plus className="w-4 h-4" />
          <span>New Coupon</span>
        </button>
      </div>

      {/* Search & Scope Filter Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search coupon code or description..."
            className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-2 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70 overflow-x-auto scrollbar-none">
          {SCOPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilterScope(opt.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                filterScope === opt.value
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Coupons Grid */}
      {loading && coupons.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-400 font-medium">
          Loading coupons...
        </div>
      ) : filteredCoupons.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-400 font-medium">
          No matching coupons found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCoupons.map((coupon) => {
            const scopeMeta = SCOPE_BADGE[coupon.customerTypeScope] || SCOPE_BADGE.All;
            return (
              <div
                key={coupon.id}
                className={`bg-white border rounded-2xl p-5 shadow-2xs space-y-4 transition-all ${
                  coupon.isActive
                    ? "border-slate-200/80 hover:border-slate-300"
                    : "border-rose-200 opacity-65 bg-slate-50/50"
                }`}
              >
                {/* Header: Code, Status, Actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-slate-900 tracking-wide bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200/80">
                        {coupon.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleCouponStatus(coupon.id)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                          coupon.isActive
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {coupon.isActive ? "Active" : "Disabled"}
                      </button>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${scopeMeta.classes}`}
                      >
                        {scopeMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium line-clamp-2">
                      {coupon.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(coupon)}
                      className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
                      title="Edit coupon"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCoupon(coupon.id)}
                      className="p-1.5 hover:bg-rose-50 rounded-lg text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                      title="Delete coupon"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Discount Summary */}
                <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Discount</div>
                    <div className="text-base font-black text-slate-900">
                      {coupon.discountType === "percentage"
                        ? `${coupon.discountValue}% OFF`
                        : `₹${coupon.discountValue} OFF`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Max Cap</div>
                    <div className="text-sm font-bold text-emerald-700">
                      ₹{coupon.maxDiscountAmount.toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>

                {/* Compact Details */}
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs pt-1 border-t border-slate-100">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Min Order</span>
                    <span className="font-bold text-slate-800">
                      ₹{coupon.minOrderValue.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Category</span>
                    <span className="font-bold text-slate-800 truncate block">
                      {coupon.applicableCategory || "All"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Used</span>
                    <span className="font-bold text-slate-800">
                      {coupon.usageCount} / {coupon.usageLimitGlobal} ({coupon.usageLimitPerUser}/user)
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Expires</span>
                    <span className="font-bold text-slate-800">{coupon.expiryDate}</span>
                  </div>
                </div>

                {coupon.restrictedUserEmails && coupon.restrictedUserEmails.length > 0 && (
                  <div className="text-[11px] text-purple-700 font-semibold">
                    Restricted to {coupon.restrictedUserEmails.length} email(s)
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Coupon Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setShowModal(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-xl w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? "Edit Coupon" : "New Coupon"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCoupon} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Coupon Code *</label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) =>
                      setFormData({ ...formData, code: e.target.value.toUpperCase() })
                    }
                    placeholder="e.g. B2BINSTITUTE20"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-slate-900 uppercase focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Description *</label>
                  <input
                    type="text"
                    required
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="e.g. 20% Off for Verified Labs"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Audience</label>
                  <select
                    value={formData.customerTypeScope}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        customerTypeScope: e.target.value as CustomerTypeScope,
                      })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900 focus:outline-none"
                  >
                    <option value="All">All Customers</option>
                    <option value="B2B-only">B2B (Institutions &amp; Labs)</option>
                    <option value="B2C-only">B2C (Retail)</option>
                    <option value="Walk-in-only">Walk-in (POS)</option>
                    <option value="Registered-customer">Registered Users</option>
                    <option value="New-customer">New Users (1st Order)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={formData.applicableCategory}
                    onChange={(e) =>
                      setFormData({ ...formData, applicableCategory: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900 focus:outline-none"
                  >
                    <option value="All">All Categories</option>
                    <option value="Microcontroller Boards">Microcontroller Boards</option>
                    <option value="Sensors & Modules">Sensors &amp; Modules</option>
                    <option value="Robotics & Drone Hardware">Robotics &amp; Drone Hardware</option>
                    <option value="Power, Batteries & Chargers">Power, Batteries &amp; Chargers</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Specific Product SKU <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={formData.applicableSku || ""}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      applicableSku: e.target.value.toUpperCase().trim(),
                    })
                  }
                  placeholder="Leave blank for all products"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900 uppercase focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Type</label>
                  <select
                    value={formData.discountType}
                    onChange={(e) =>
                      setFormData({ ...formData, discountType: e.target.value as DiscountType })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900 focus:outline-none"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {formData.discountType === "percentage" ? "Discount (%)" : "Discount (₹)"}
                  </label>
                  <input
                    type="number"
                    required
                    value={formData.discountValue}
                    onChange={(e) =>
                      setFormData({ ...formData, discountValue: Number(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Max Cap (₹)</label>
                  <input
                    type="number"
                    required
                    value={formData.maxDiscountAmount}
                    onChange={(e) =>
                      setFormData({ ...formData, maxDiscountAmount: Number(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    required
                    value={formData.minOrderValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minOrderValue: Number(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total Limit</label>
                  <input
                    type="number"
                    required
                    value={formData.usageLimitGlobal}
                    onChange={(e) =>
                      setFormData({ ...formData, usageLimitGlobal: Number(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Per User</label>
                  <input
                    type="number"
                    required
                    value={formData.usageLimitPerUser}
                    onChange={(e) =>
                      setFormData({ ...formData, usageLimitPerUser: Number(e.target.value) })
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.expiryDate}
                    onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Allowed Emails <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={restrictedEmailInput}
                    onChange={(e) => setRestrictedEmailInput(e.target.value)}
                    placeholder="user1@lab.in, dean@mit.edu"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-3 py-2 rounded-xl">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={saving}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Update Coupon"
                      : "Create Coupon"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
