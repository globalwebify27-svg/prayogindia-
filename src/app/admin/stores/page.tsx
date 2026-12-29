"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  Mail,
  MapPin,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Tablet,
  UserCheck,
  X,
} from "lucide-react";

interface AssignedManager {
  id: string;
  name: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  status: string;
  setupPending?: boolean;
}

interface StoreRecord {
  id: string;
  code: string;
  name: string;
  type?: string;
  isCentralHub?: boolean;
  address: string;
  city: string;
  state: string;
  pincode: string;
  contactPhone: string;
  contactEmail?: string;
  operatingHours?: string;
  imageUrl?: string | null;
  mapUrl?: string | null;
  status: string;
  storeManager?: string;
  assignedManager?: AssignedManager | null;
  staffCount?: number;
  salesmenCount?: number;
  totalStockUnits?: number;
  skuCount?: number;
  monthlyWalkInRevenue?: number;
  totalOrders?: number;
  loginUrls?: {
    manager: string;
    pos: string;
    device: string;
  };
  authorizedDevices?: Array<{
    id: string;
    deviceName: string;
    deviceModel?: string;
    token: string;
    status: string;
    lastActiveAt?: string;
  }>;
}

interface StoreDetailData extends StoreRecord {
  staff?: Array<{
    id: string;
    name: string;
    username: string;
    email?: string | null;
    phone?: string | null;
    role: string;
    status: string;
    setupPending?: boolean;
  }>;
  metrics?: {
    totalStockUnits: number;
    skuCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalOrders: number;
    totalSalesRevenue: number;
  };
  recentOrders?: Array<{
    id: string;
    orderNumber: string;
    totalAmount: number;
    createdAt: string;
  }>;
}

function statusPillClasses(status: string) {
  if (status === "Operational") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Inactive") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
}

export default function AdminStoresPage() {
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
    setupUrl?: string;
    loginUrls?: { manager: string; pos: string };
  } | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Create Store Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newCity, setNewCity] = useState("");
  const [newState, setNewState] = useState("");
  const [newPincode, setNewPincode] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newHours, setNewHours] = useState("10:00 AM - 8:00 PM");
  const [newMgrName, setNewMgrName] = useState("");
  const [newMgrEmail, setNewMgrEmail] = useState("");
  const [newMgrPhone, setNewMgrPhone] = useState("");
  const [newMgrUsername, setNewMgrUsername] = useState("");
  const [newMgrPassword, setNewMgrPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Edit Store Modal
  const [editingStore, setEditingStore] = useState<StoreRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const [editMapUrl, setEditMapUrl] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editState, setEditState] = useState("");
  const [editPincode, setEditPincode] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editHours, setEditHours] = useState("");
  const [editStatus, setEditStatus] = useState("Operational");
  const [inviteMgrName, setInviteMgrName] = useState("");
  const [inviteMgrEmail, setInviteMgrEmail] = useState("");
  const [inviteMgrPhone, setInviteMgrPhone] = useState("");
  const [inviteMgrUsername, setInviteMgrUsername] = useState("");
  const [editError, setEditError] = useState("");

  // Detail Modal
  const [detailStore, setDetailStore] = useState<StoreDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const fetchStores = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/stores");
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setStores(data.data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void fetchStores();
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const copyValue = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/stores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newCode.trim().toUpperCase(),
          name: newName.trim(),
          address: newAddress.trim(),
          city: newCity.trim(),
          state: newState.trim(),
          pincode: newPincode.trim(),
          contactPhone: newPhone.trim(),
          contactEmail: newEmail.trim(),
          operatingHours: newHours.trim(),
          managerName: newMgrName.trim() || undefined,
          managerEmail: newMgrEmail.trim() || undefined,
          managerPhone: newMgrPhone.trim() || undefined,
          managerUsername: newMgrUsername.trim() || undefined,
          managerPassword: newMgrPassword.trim() || undefined,
          activateImmediately: Boolean(newMgrPassword.trim()),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || "Failed to create store.");
      } else {
        setShowCreateModal(false);
        setNewName("");
        setNewCode("");
        setNewAddress("");
        setNewCity("");
        setNewState("");
        setNewPincode("");
        setNewPhone("");
        setNewEmail("");
        setNewMgrName("");
        setNewMgrEmail("");
        setNewMgrPhone("");
        setNewMgrUsername("");
        setNewMgrPassword("");
        setFeedback({
          type: "success",
          message: `Store "${data.data.name}" (${data.data.code}) created with status "${data.data.status}".`,
          setupUrl: data.data?.managerInvite?.setupUrl,
          loginUrls: data.data?.loginUrls,
        });
        await fetchStores();
      }
    } catch {
      setFormError("Network error while creating store.");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (store: StoreRecord) => {
    setEditingStore(store);
    setEditName(store.name);
    setEditType(store.type || "");
    setEditImageUrl(store.imageUrl || "");
    setEditMapUrl(store.mapUrl || "");
    setEditAddress(store.address);
    setEditCity(store.city);
    setEditState(store.state);
    setEditPincode(store.pincode);
    setEditPhone(store.contactPhone || "");
    setEditEmail(store.contactEmail || "");
    setEditHours(store.operatingHours || "10:00 AM - 8:00 PM");
    setEditStatus(store.status || "Operational");
    setInviteMgrName("");
    setInviteMgrEmail("");
    setInviteMgrPhone("");
    setInviteMgrUsername("");
    setEditError("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore) return;
    setEditError("");
    setSubmitting(true);

    try {
      const res = await fetch(`/api/admin/stores/${editingStore.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          type: editType.trim(),
          imageUrl: editImageUrl.trim(),
          mapUrl: editMapUrl.trim(),
          address: editAddress.trim(),
          city: editCity.trim(),
          state: editState.trim(),
          pincode: editPincode.trim(),
          contactPhone: editPhone.trim(),
          contactEmail: editEmail.trim(),
          operatingHours: editHours.trim(),
          status: editStatus,
          ...(inviteMgrName.trim()
            ? {
                managerName: inviteMgrName.trim(),
                managerEmail: inviteMgrEmail.trim() || undefined,
                managerPhone: inviteMgrPhone.trim() || undefined,
                managerUsername: inviteMgrUsername.trim() || undefined,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setEditError(data.message || "Failed to update store.");
      } else {
        setEditingStore(null);
        setFeedback({
          type: "success",
          message: `Updated ${data.data.name} (${data.data.code}).`,
          setupUrl: data.data?.managerInvite?.setupUrl,
        });
        await fetchStores();
      }
    } catch {
      setEditError("Network error while saving store.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStoreStatus = async (store: StoreRecord) => {
    const nextStatus = store.status === "Operational" ? "Inactive" : "Operational";
    try {
      const res = await fetch(`/api/admin/stores/${store.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          message: data.message || "Could not change store status.",
        });
      } else {
        setFeedback({
          type: "success",
          message: `${store.name} is now ${nextStatus}.`,
        });
        await fetchStores();
      }
    } catch {
      setFeedback({ type: "error", message: "Network error updating store status." });
    }
  };

  const handleViewDetails = async (store: StoreRecord) => {
    setDetailStore(store);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/admin/stores/${store.id}`);
      const data = await res.json();
      if (data.success && data.data) {
        setDetailStore(data.data);
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  const activeCount = stores.filter((s) => s.status === "Operational").length;
  const totalNetworkUnits = stores.reduce(
    (sum, s) => sum + Number(s.totalStockUnits || 0),
    0,
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Compact Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Physical Stores
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {stores.length} stores • {activeCount} operational •{" "}
              {totalNetworkUnits.toLocaleString("en-IN")} units in stock
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchStores}
            disabled={loading}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => {
              setFormError("");
              setShowCreateModal(true);
            }}
            className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Create Store</span>
          </button>
        </div>
      </div>

      {/* Feedback / Manager Invite Link Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border p-4 text-xs space-y-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 font-semibold">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {feedback.setupUrl && (
            <div className="bg-white border border-emerald-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-700">
                  Single-Use Manager Password Setup Link
                </div>
                <div className="font-mono text-[11px] text-slate-600 truncate">
                  {feedback.setupUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyValue(feedback.setupUrl!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold text-[11px] shrink-0 cursor-pointer"
              >
                {copiedText === feedback.setupUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Invite Link</span>
                  </>
                )}
              </button>
            </div>
          )}

          {feedback.loginUrls && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-200 font-mono">
                Manager Login: {feedback.loginUrls.manager}
              </span>
              <span className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-200 font-mono">
                POS Interface: {feedback.loginUrls.pos}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Stores Grid */}
      {loading && stores.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 animate-pulse"
            >
              <div className="h-5 bg-slate-100 rounded w-1/3" />
              <div className="h-4 bg-slate-100 rounded w-2/3" />
              <div className="h-20 bg-slate-50 rounded-xl" />
            </div>
          ))}
        </div>
      ) : stores.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="font-bold text-slate-700 text-sm">No Stores Found</div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Create your first physical store location to assign managers, track local stock, and enable POS billing.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {stores.map((store) => {
            const codeSlug = store.code.toLowerCase();
            return (
              <div
                key={store.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {store.code}
                        </span>
                        {store.isCentralHub && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200">
                            Central Hub
                          </span>
                        )}
                      </div>
                      <h2 className="font-black text-slate-900 text-base mt-1.5 truncate">
                        {store.name}
                      </h2>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${statusPillClasses(
                        store.status,
                      )}`}
                    >
                      {store.status}
                    </span>
                  </div>

                  {/* Address & Contact */}
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0 mt-0.5" />
                      <span className="line-clamp-2">
                        {store.address}, {store.city}, {store.state} - {store.pincode}
                      </span>
                    </div>
                    {store.contactPhone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono font-semibold text-slate-700">
                          {store.contactPhone}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-800">
                        {store.assignedManager?.name || store.storeManager || "Unassigned"}
                      </span>
                      {store.assignedManager?.setupPending && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          Pending Setup
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Inventory & Revenue Summary */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        Store Stock
                      </div>
                      <div className="text-sm font-black text-slate-900 mt-0.5">
                        {(store.totalStockUnits ?? 0).toLocaleString("en-IN")} units
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {store.skuCount ?? 0} SKUs
                      </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        Walk-in Sales
                      </div>
                      <div className="text-sm font-black text-emerald-700 mt-0.5">
                        ₹{Math.round(store.monthlyWalkInRevenue ?? 0).toLocaleString("en-IN")}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {store.totalOrders ?? 0} orders
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => handleViewDetails(store)}
                      className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(store)}
                      className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStoreStatus(store)}
                      className={`px-2.5 py-1.5 border rounded-lg font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                        store.status === "Operational"
                          ? "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700"
                          : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>
                        {store.status === "Operational" ? "Deactivate" : "Activate"}
                      </span>
                    </button>
                  </div>

                  <Link
                    href={store.loginUrls?.pos || `/walk-in/${codeSlug}`}
                    target="_blank"
                    className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Tablet className="w-3.5 h-3.5" />
                    <span>Open {store.code} POS Interface</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE STORE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !submitting && setShowCreateModal(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-xl w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Create Physical Store</h3>
              <button
                onClick={() => !submitting && setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateStore} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Store Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Prayog India Kolkata Hub"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Store Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                    placeholder="KOLKATA"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-slate-900 uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Store Address *
                </label>
                <input
                  type="text"
                  required
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Street, building, sector"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    placeholder="Kolkata"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">State *</label>
                  <input
                    type="text"
                    required
                    value={newState}
                    onChange={(e) => setNewState(e.target.value)}
                    placeholder="West Bengal"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PIN Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={newPincode}
                    onChange={(e) => setNewPincode(e.target.value)}
                    placeholder="700001"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+91 98000 00000"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Store Email
                  </label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="kolkata@prayogindia.com"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hours</label>
                  <input
                    type="text"
                    value={newHours}
                    onChange={(e) => setNewHours(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              {/* Invite Store Manager */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="font-bold text-slate-800">
                  Invite Store Manager{" "}
                  <span className="font-normal text-slate-400">
                    (Manager sets their own password via single-use invite link)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manager Full Name
                    </label>
                    <input
                      type="text"
                      value={newMgrName}
                      onChange={(e) => setNewMgrName(e.target.value)}
                      placeholder="e.g. Ankit Verma"
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manager Email
                    </label>
                    <input
                      type="email"
                      value={newMgrEmail}
                      onChange={(e) => setNewMgrEmail(e.target.value)}
                      placeholder="ankit@prayogindia.com"
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manager Username
                    </label>
                    <input
                      type="text"
                      value={newMgrUsername}
                      onChange={(e) => setNewMgrUsername(e.target.value)}
                      placeholder={`${(newCode || "store").toLowerCase()}_manager`}
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manager Phone
                    </label>
                    <input
                      type="tel"
                      value={newMgrPhone}
                      onChange={(e) => setNewMgrPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Manager Password{" "}
                      <span className="font-normal text-slate-400">
                        (Set directly for immediate Store Owner login, or leave blank to generate invite link)
                      </span>
                    </label>
                    <input
                      type="password"
                      minLength={6}
                      value={newMgrPassword}
                      onChange={(e) => setNewMgrPassword(e.target.value)}
                      placeholder="Min 6 characters (optional)"
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Create Store"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT STORE MODAL */}
      {editingStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !submitting && setEditingStore(null)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-xl w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Edit Store · {editingStore.code}
              </h3>
              <button
                onClick={() => !submitting && setEditingStore(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl font-medium">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Store Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  >
                    <option value="Operational">Operational</option>
                    <option value="Pending Setup">Pending Setup</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  required
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    required
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    required
                    value={editState}
                    onChange={(e) => setEditState(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PIN Code</label>
                  <input
                    type="text"
                    required
                    value={editPincode}
                    onChange={(e) => setEditPincode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hours</label>
                  <input
                    type="text"
                    value={editHours}
                    onChange={(e) => setEditHours(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="font-bold text-slate-800">
                  Public Storefront Display{" "}
                  <span className="font-normal text-slate-400">(/walk-in page)</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Badge / Store Type
                  </label>
                  <input
                    type="text"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    placeholder="e.g. Robotics & Electronics"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Banner Image URL
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      value={editImageUrl}
                      onChange={(e) => setEditImageUrl(e.target.value)}
                      placeholder="https://... or /images/..."
                      className="flex-1 bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                    />
                    {editImageUrl.trim() && (
                      <img
                        src={editImageUrl.trim()}
                        alt="Store preview"
                        className="w-16 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Google Maps / Location Link
                  </label>
                  <input
                    type="url"
                    value={editMapUrl}
                    onChange={(e) => setEditMapUrl(e.target.value)}
                    placeholder="https://maps.google.com/..."
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="font-bold text-slate-800">
                  Invite New Store Manager{" "}
                  <span className="font-normal text-slate-400">(optional)</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={inviteMgrName}
                    onChange={(e) => setInviteMgrName(e.target.value)}
                    placeholder="Manager Full Name"
                    className="bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                  <input
                    type="email"
                    value={inviteMgrEmail}
                    onChange={(e) => setInviteMgrEmail(e.target.value)}
                    placeholder="Manager Email"
                    className="bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                  <input
                    type="text"
                    value={inviteMgrUsername}
                    onChange={(e) => setInviteMgrUsername(e.target.value)}
                    placeholder="Username (auto if empty)"
                    className="bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900"
                  />
                  <input
                    type="tel"
                    value={inviteMgrPhone}
                    onChange={(e) => setInviteMgrPhone(e.target.value)}
                    placeholder="Phone"
                    className="bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEditingStore(null)}
                  className="px-4 py-2 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW STORE DETAILS MODAL */}
      {detailStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setDetailStore(null)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-2xl w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                    {detailStore.code}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    ID: {detailStore.id}
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  {detailStore.name}
                </h3>
              </div>
              <button
                onClick={() => setDetailStore(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingDetail ? (
              <div className="py-8 text-center text-slate-400">Loading store details...</div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Status</div>
                    <div className="font-bold text-slate-900 mt-0.5">{detailStore.status}</div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Units</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {detailStore.metrics?.totalStockUnits ?? detailStore.totalStockUnits ?? 0}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Low Stock</div>
                    <div className="font-bold text-amber-700 mt-0.5">
                      {detailStore.metrics?.lowStockCount ?? 0}
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Revenue</div>
                    <div className="font-bold text-emerald-700 mt-0.5">
                      ₹
                      {Math.round(
                        detailStore.metrics?.totalSalesRevenue ??
                          detailStore.monthlyWalkInRevenue ??
                          0,
                      ).toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>

                {/* Access URLs */}
                <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-slate-700">Dedicated Store Access Routes</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                    <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span>Manager: /{detailStore.code.toLowerCase()}/storemanager</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(`/${detailStore.code.toLowerCase()}/storemanager`)
                        }
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span>POS / Salesman: /walk-in/{detailStore.code.toLowerCase()}</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(`/walk-in/${detailStore.code.toLowerCase()}`)
                        }
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Staff List */}
                <div className="space-y-2">
                  <div className="font-bold text-slate-800">
                    Assigned Staff ({detailStore.staff?.length ?? 0})
                  </div>
                  {detailStore.staff && detailStore.staff.length > 0 ? (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {detailStore.staff.map((st) => (
                        <div
                          key={st.id}
                          className="p-2.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-900">{st.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              @{st.username} {st.email ? `• ${st.email}` : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {st.role.replace(/_/g, " ")}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                st.setupPending
                                  ? "bg-amber-50 text-amber-700"
                                  : st.status === "ACTIVE"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {st.setupPending ? "Pending Setup" : st.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-slate-400 italic">No staff assigned yet.</div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {detailStore.operatingHours || "10:00 AM - 8:00 PM"}
                  </span>
                  {detailStore.contactEmail && (
                    <span className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      {detailStore.contactEmail}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
