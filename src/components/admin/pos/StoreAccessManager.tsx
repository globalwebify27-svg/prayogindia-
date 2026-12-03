"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Store,
  Plus,
  Power,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  ExternalLink,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Sparkles,
  UserCheck,
} from "lucide-react";

export interface ManagedStoreItem {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  pincode: string;
  contactPhone: string;
  contactEmail?: string;
  operatingHours?: string;
  status: string;
  storeManager?: string;
  assignedManager?: {
    id: string;
    name: string;
    username: string;
    email?: string | null;
    phone?: string | null;
    status: string;
    setupPending?: boolean;
  } | null;
  staffCount?: number;
  salesmenCount?: number;
  totalStockUnits?: number;
  monthlyWalkInRevenue?: number;
  totalOrders?: number;
  loginUrls?: {
    manager: string;
    pos: string;
    device: string;
  };
}

interface StoreAccessManagerProps {
  onStoresUpdated?: (
    stores: Array<{ code: string; name: string; city: string; status: string }>,
  ) => void;
  initialOpenCreate?: boolean;
}

function generateStrongPassword(length = 12): string {
  const charset =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(length);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, (n) => charset[n % charset.length]).join("");
  }
  return "PrgStore#2026";
}

export const StoreAccessManager: React.FC<StoreAccessManagerProps> = ({
  onStoresUpdated,
  initialOpenCreate = false,
}) => {
  const [stores, setStores] = useState<ManagedStoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    message: string;
    oneTimeSecret?: {
      storeCode: string;
      username?: string;
      password?: string;
      setupUrl?: string;
      managerUrl?: string;
    };
  } | null>(null);

  // Create Store Modal State
  const [showCreateModal, setShowCreateModal] = useState(initialOpenCreate);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [operatingHours, setOperatingHours] = useState("10:00 AM - 8:00 PM");
  const [managerName, setManagerName] = useState("");
  const [managerUsername, setManagerUsername] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [managerPhone, setManagerPhone] = useState("");
  const [credentialMode, setCredentialMode] = useState<"invite" | "password">(
    "password",
  );
  const [managerPassword, setManagerPassword] = useState("");
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  // Rotate Manager Credentials Modal State
  const [rotateTarget, setRotateTarget] = useState<ManagedStoreItem | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [showRotatePwd, setShowRotatePwd] = useState(false);
  const [rotating, setRotating] = useState(false);

  const loadStores = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/stores");
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        setStores(json.data);
        onStoresUpdated?.(
          (json.data as ManagedStoreItem[]).map((s) => ({
            code: s.code,
            name: s.name,
            city: s.city || s.code,
            status: s.status || "Operational",
          })),
        );
      }
    } catch {
      setBanner({
        type: "error",
        message: "Could not load offline stores from server.",
      });
    } finally {
      setLoading(false);
    }
  }, [onStoresUpdated]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void loadStores();
    });
    return () => cancelAnimationFrame(rafId);
  }, [loadStores]);

  const copyValue = (key: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const handleToggleAccess = async (store: ManagedStoreItem) => {
    const nextStatus =
      store.status === "Operational" ? "Inactive" : "Operational";
    setTogglingId(store.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/stores/${store.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setBanner({
          type: "error",
          message: json?.message || "Failed to toggle store access.",
        });
        return;
      }
      setBanner({
        type: "success",
        message: `${store.name} (${store.code}) access set to ${nextStatus}.`,
      });
      await loadStores();
    } catch {
      setBanner({
        type: "error",
        message: "Network error while toggling store access.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    if (credentialMode === "password" && managerPassword.trim().length < 8) {
      setBanner({
        type: "error",
        message: "Manager password must be at least 8 characters.",
      });
      return;
    }

    setCreating(true);
    try {
      const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const usedPassword =
        credentialMode === "password" ? managerPassword.trim() : undefined;
      const usedUsername =
        managerUsername.trim() || `${cleanCode.toLowerCase()}_manager`;

      const res = await fetch("/api/admin/stores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleanCode,
          name: name.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
          contactPhone: contactPhone.trim(),
          contactEmail: contactEmail.trim(),
          operatingHours: operatingHours.trim(),
          activateImmediately: true,
          managerName: managerName.trim() || undefined,
          managerUsername: managerName.trim() ? usedUsername : undefined,
          managerEmail: managerEmail.trim() || undefined,
          managerPhone: managerPhone.trim() || undefined,
          managerPassword: usedPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setBanner({
          type: "error",
          message: json?.message || "Failed to create offline store.",
        });
        return;
      }

      setShowCreateModal(false);
      setBanner({
        type: "success",
        message:
          json.message ||
          `Offline store ${cleanCode} created & secured with bcrypt credentials.`,
        oneTimeSecret: {
          storeCode: cleanCode,
          username: managerName.trim() ? usedUsername : undefined,
          password: usedPassword,
          setupUrl: json.data?.managerInvite?.setupUrl,
          managerUrl: `/${cleanCode.toLowerCase()}/storemanager`,
        },
      });

      setCode("");
      setName("");
      setAddress("");
      setCity("");
      setStateName("");
      setPincode("");
      setContactPhone("");
      setContactEmail("");
      setManagerName("");
      setManagerUsername("");
      setManagerEmail("");
      setManagerPhone("");
      setManagerPassword("");
      await loadStores();
    } catch {
      setBanner({
        type: "error",
        message: "Network error creating offline store.",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRotatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotateTarget) return;
    const pwd = newPassword.trim();
    if (pwd.length < 8) {
      setBanner({
        type: "error",
        message: "New password must be at least 8 characters.",
      });
      return;
    }

    setRotating(true);
    try {
      const res = await fetch(`/api/admin/stores/${rotateTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ managerPassword: pwd }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setBanner({
          type: "error",
          message: json?.message || "Failed to rotate manager credentials.",
        });
        return;
      }

      setBanner({
        type: "success",
        message: `Credentials rotated for ${rotateTarget.name} (${rotateTarget.code}). Stored hashed via bcrypt.`,
        oneTimeSecret: {
          storeCode: rotateTarget.code,
          username: rotateTarget.assignedManager?.username,
          password: pwd,
          managerUrl:
            rotateTarget.loginUrls?.manager ||
            `/${rotateTarget.code.toLowerCase()}/storemanager`,
        },
      });
      setRotateTarget(null);
      setNewPassword("");
      await loadStores();
    } catch {
      setBanner({
        type: "error",
        message: "Network error rotating manager password.",
      });
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-50 text-[#005CA9] border border-blue-200 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> Super Admin Store Access Control
            </span>
          </div>
          <h2 className="text-lg font-black text-slate-900 mt-1">
            Offline Stores, Access Toggle &amp; Credential Vault
          </h2>
          <p className="text-xs text-slate-500">
            Create physical stores, toggle branch login/POS access in real time,
            and manage bcrypt-hashed manager credentials without exposing plain passwords.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStores()}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 rounded-xl bg-[#005CA9] hover:bg-[#004680] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Offline Store</span>
          </button>
        </div>
      </div>

      {/* Status & One-Time Secret Banner */}
      {banner && (
        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-rose-50 border-rose-200 text-rose-950"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold">
              {banner.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {banner.oneTimeSecret && (
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-black uppercase text-[10px] tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  One-Time Credential Handover — Shown Once Only
                </span>
                {banner.oneTimeSecret.managerUrl && (
                  <a
                    href={banner.oneTimeSecret.managerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-bold text-[#005CA9] hover:underline flex items-center gap-1"
                  >
                    <span>Open Manager Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                {banner.oneTimeSecret.username && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
                    <span>
                      Username: <strong>{banner.oneTimeSecret.username}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("u", banner.oneTimeSecret?.username || "")
                      }
                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      {copiedKey === "u" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {banner.oneTimeSecret.password && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
                    <span>
                      Temp Password:{" "}
                      <strong>{banner.oneTimeSecret.password}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("p", banner.oneTimeSecret?.password || "")
                      }
                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      {copiedKey === "p" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {banner.oneTimeSecret.setupUrl && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-mono">
                    Invite Link: {banner.oneTimeSecret.setupUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue("invite", banner.oneTimeSecret?.setupUrl || "")
                    }
                    className="shrink-0 font-bold text-[#005CA9] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === "invite" ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Link
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stores Grid */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-xs font-bold text-slate-400">
          Loading offline stores &amp; security posture...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stores.map((st) => {
            const isOperational = st.status === "Operational";
            const slug = st.code.toLowerCase();
            return (
              <div
                key={st.id}
                className={`bg-white border rounded-3xl p-5 space-y-4 transition-all shadow-2xs ${
                  isOperational ? "border-slate-200" : "border-rose-200 bg-rose-50/20"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-lg bg-slate-900 text-white">
                        {st.code}
                      </span>
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                          isOperational
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {isOperational ? "Access Enabled" : st.status}
                      </span>
                    </div>
                    <h3 className="text-base font-black text-slate-900 mt-1.5">
                      {st.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {st.city}
                      {st.state ? `, ${st.state}` : ""} · {st.operatingHours || "10:00 AM - 8:00 PM"}
                    </p>
                  </div>

                  {/* Store Access Toggle Button */}
                  <button
                    type="button"
                    disabled={togglingId === st.id}
                    onClick={() => void handleToggleAccess(st)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                      isOperational
                        ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700"
                    } disabled:opacity-50`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>
                      {togglingId === st.id
                        ? "Updating..."
                        : isOperational
                          ? "Disable Access"
                          : "Enable Access"}
                    </span>
                  </button>
                </div>

                {/* Safe Credentials Box (No Plaintext Passwords Ever Shown) */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-slate-700">
                      <UserCheck className="w-3.5 h-3.5 text-[#005CA9]" />
                      <span>
                        Manager:{" "}
                        {st.assignedManager?.name ||
                          st.storeManager ||
                          "Unassigned"}
                      </span>
                      {st.assignedManager?.username && (
                        <span className="font-mono text-[11px] bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-700">
                          @{st.assignedManager.username}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <Lock className="w-2.5 h-2.5" />
                      {st.assignedManager?.setupPending
                        ? "Invite Pending"
                        : "bcrypt Hashed"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <div className="flex items-center gap-2 text-[11px]">
                      <a
                        href={st.loginUrls?.manager || `/${slug}/storemanager`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:border-[#005CA9] inline-flex items-center gap-1"
                      >
                        <Store className="w-3 h-3" />
                        <span>Manager Portal</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                      </a>
                      <a
                        href={st.loginUrls?.pos || `/walk-in/${slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:border-[#005CA9] inline-flex items-center gap-1"
                      >
                        <span>POS Kiosk</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                      </a>
                    </div>

                    {st.assignedManager && (
                      <button
                        type="button"
                        onClick={() => {
                          setRotateTarget(st);
                          setNewPassword("");
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>Rotate Password</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Offline Store Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto border border-slate-200 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Create New Offline Store
                </h3>
                <p className="text-xs text-slate-500">
                  Creates branch record, isolated inventory ledger, and secured
                  Store Manager credentials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStore} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Store Code *
                  </label>
                  <input
                    required
                    placeholder="KOLKATA"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    className="w-full border border-slate-200 rounded-xl p-2.5 font-mono font-bold uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Store Name *
                  </label>
                  <input
                    required
                    placeholder="Prayog India Kolkata Hub"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Street Address *
                </label>
                <input
                  required
                  placeholder="Sector V, Salt Lake"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl p-2.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    City *
                  </label>
                  <input
                    required
                    placeholder="Kolkata"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    State *
                  </label>
                  <input
                    required
                    placeholder="West Bengal"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    PIN Code *
                  </label>
                  <input
                    required
                    placeholder="700091"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    placeholder="+91 9876543210"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Store Email
                  </label>
                  <input
                    type="email"
                    placeholder="kolkata@prayogindia.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Timings
                  </label>
                  <input
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
              </div>

              {/* Store Manager Credentials Section */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-black text-slate-900 uppercase text-[11px] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#005CA9]" /> Store
                    Manager Credentials (Hashed via bcrypt)
                  </span>

                  <div className="flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setCredentialMode("password")}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                        credentialMode === "password"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Set Initial Password
                    </button>
                    <button
                      type="button"
                      onClick={() => setCredentialMode("invite")}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                        credentialMode === "invite"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600"
                      }`}
                    >
                      Send Setup Invite Link
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Manager Full Name (e.g. Rahul Roy)"
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    className="border border-slate-200 bg-white rounded-xl p-2.5"
                  />
                  <input
                    placeholder="Manager Username (auto if blank)"
                    value={managerUsername}
                    onChange={(e) => setManagerUsername(e.target.value)}
                    className="border border-slate-200 bg-white rounded-xl p-2.5 font-mono"
                  />
                  <input
                    type="email"
                    placeholder="Manager Email"
                    value={managerEmail}
                    onChange={(e) => setManagerEmail(e.target.value)}
                    className="border border-slate-200 bg-white rounded-xl p-2.5"
                  />
                  <input
                    placeholder="Manager Phone"
                    value={managerPhone}
                    onChange={(e) => setManagerPhone(e.target.value)}
                    className="border border-slate-200 bg-white rounded-xl p-2.5"
                  />
                </div>

                {credentialMode === "password" && (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showCreatePwd ? "text" : "password"}
                        minLength={8}
                        placeholder="Minimum 8-character password (hashed safely)"
                        value={managerPassword}
                        onChange={(e) => setManagerPassword(e.target.value)}
                        className="w-full border border-slate-200 bg-white rounded-xl p-2.5 pr-9 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePwd((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showCreatePwd ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setManagerPassword(generateStrongPassword());
                        setShowCreatePwd(true);
                      }}
                      className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-[#005CA9] font-bold text-[11px] text-[#005CA9] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Generate Strong</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 rounded-xl bg-[#005CA9] hover:bg-[#004680] text-white font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {creating ? "Creating Store..." : "Create & Activate Store"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rotate Password Modal */}
      {rotateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Rotate Store Manager Credentials
                </h3>
                <p className="text-xs text-slate-500">
                  {rotateTarget.name} ({rotateTarget.code}) · @
                  {rotateTarget.assignedManager?.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRotateTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRotatePassword} className="space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    required
                    minLength={8}
                    type={showRotatePwd ? "text" : "password"}
                    placeholder="New password (min 8 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl p-2.5 pr-9 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRotatePwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showRotatePwd ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword(generateStrongPassword());
                    setShowRotatePwd(true);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 font-bold text-[#005CA9] shrink-0 cursor-pointer"
                >
                  Generate
                </button>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRotateTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rotating}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {rotating ? "Saving..." : "Update Hashed Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
