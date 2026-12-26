"use client";

import React, { useState, useEffect } from "react";
import {
  UserCheck,
  Plus,
  Search,
  RefreshCw,
  X,
  KeyRound,
  CheckCircle2,
  Copy,
  Check,
  Mail,
  Phone,
  ShieldAlert,
  Power,
  ExternalLink,
  Link2,
} from "lucide-react";
import { PasswordGeneratorField } from "@/components/ui/PasswordGeneratorField";

interface StoreStaffRecord {
  id: string;
  name: string;
  username?: string;
  employeeId?: string;
  email?: string;
  phone?: string;
  role: string;
  status: string;
  setupPending?: boolean;
  assignedDevice?: string;
  createdAt?: string;
}

export default function StoreStaffPage() {
  const [staffList, setStaffList] = useState<StoreStaffRecord[]>([]);
  const [storeCode, setStoreCode] = useState("STORE");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Add Salesman / Invite Modal State
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"SALES_EXECUTIVE" | "KIOSK_USER">("SALES_EXECUTIVE");
  const [assignedDevice, setAssignedDevice] = useState("");
  const [onboardingMode, setOnboardingMode] = useState<"PASSWORD" | "INVITE">("PASSWORD");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [generatedLink, setGeneratedLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<{
    username: string;
    password?: string;
    loginUrl: string;
  } | null>(null);
  const [rotateTarget, setRotateTarget] = useState<StoreStaffRecord | null>(null);
  const [rotatePassword, setRotatePassword] = useState("");
  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState("");
  const [rotateNotice, setRotateNotice] = useState<{
    username: string;
    password: string;
    loginUrl: string;
  } | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/store/staff");
      const data = await res.json();
      if (data.success) {
        setStaffList(data.data || []);
        setStoreCode(data.store || "STORE");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void fetchStaff();
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCopyLink = (url: string) => {
    if (!url || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSuccessMsg("");
    setGeneratedLink("");
    setCreatedSecret(null);
    setSubmitting(true);

    try {
      const useInviteOnly = onboardingMode === "INVITE" || !password.trim();
      const res = await fetch("/api/store/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          employeeId,
          username: employeeId,
          phone,
          email,
          role,
          assignedDevice,
          storeId: storeCode !== "STORE" ? storeCode : undefined,
          inviteOnly: useInviteOnly,
          password: useInviteOnly ? undefined : password.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || "Failed to create sales manager account.");
        return;
      }

      setSuccessMsg(
        data.message ||
          (useInviteOnly
            ? "Salesman invitation created. Share the setup link below."
            : "Sales Manager created & activated. Share their ID & store POS login URL."),
      );
      if (data.setupUrl) {
        setGeneratedLink(data.setupUrl);
      } else {
        setCreatedSecret({
          username: data.data?.username || employeeId.trim().toLowerCase(),
          password: useInviteOnly ? undefined : password.trim(),
          loginUrl: `/${storeCode.toLowerCase()}/device`,
        });
      }
      setName("");
      setEmployeeId("");
      setPhone("");
      setEmail("");
      setPassword("");
      setAssignedDevice("");
      await fetchStaff();
    } catch (err: unknown) {
      setFormError((err instanceof Error ? err.message : String(err)) || "Network error.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (member: StoreStaffRecord) => {
    if (member.role === "STORE_MANAGER") return;
    const nextStatus = member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setUpdatingId(member.id);
    try {
      const res = await fetch(`/api/store/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchStaff();
      } else {
        alert(data.message || "Failed to update staff status.");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRotatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotateTarget) return;
    const trimmed = rotatePassword.trim();
    if (trimmed.length < 8) {
      setRotateError("Password must be at least 8 characters.");
      return;
    }

    setRotateError("");
    setRotating(true);
    try {
      const res = await fetch(`/api/store/staff/${rotateTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setRotateError(data.message || "Failed to update password.");
        return;
      }

      setRotateNotice({
        username: rotateTarget.username || rotateTarget.employeeId || rotateTarget.name,
        password: trimmed,
        loginUrl: `/${storeCode.toLowerCase()}/device`,
      });
      setRotateTarget(null);
      setRotatePassword("");
      await fetchStaff();
    } catch (err: unknown) {
      setRotateError((err instanceof Error ? err.message : String(err)) || "Network error.");
    } finally {
      setRotating(false);
    }
  };

  const handleSendResetLink = async (member: StoreStaffRecord) => {
    setUpdatingId(member.id);
    try {
      const res = await fetch(`/api/store/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendPasswordReset: true }),
      });
      const data = await res.json();
      if (data.success && data.setupUrl) {
        setGeneratedLink(data.setupUrl);
        setSuccessMsg(`Password setup/reset link generated for ${member.name}.`);
        setShowModal(true);
      } else {
        alert(data.message || "Failed to generate password link.");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const [roleFilter, setRoleFilter] = useState<"ALL" | "SALESMEN" | "MANAGERS">("ALL");

  const filtered = staffList.filter((s) => {
    if (roleFilter === "MANAGERS" && s.role !== "STORE_MANAGER") return false;
    if (roleFilter === "SALESMEN" && s.role === "STORE_MANAGER") return false;
    const q = search.toLowerCase().trim();
    return (
      !q ||
      s.name?.toLowerCase().includes(q) ||
      s.username?.toLowerCase().includes(q) ||
      s.email?.toLowerCase().includes(q) ||
      s.phone?.toLowerCase().includes(q) ||
      s.role?.toLowerCase().includes(q)
    );
  });

  const getRoleLabel = (r: string) => {
    if (r === "POS_CASHIER") return "POS Salesman";
    if (r === "KIOSK_USER") return "Kiosk Salesman";
    if (r === "SALES_EXECUTIVE") return "Sales Executive";
    if (r === "STORE_MANAGER") return "Store Manager";
    return r.replace(/_/g, " ");
  };

  const getInitials = (fullName: string) => {
    const parts = (fullName || "S").trim().split(/\s+/);
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "S";
  };

  return (
    <div className="space-y-5 font-sans max-w-6xl mx-auto">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Store Staff
          </h1>
          <span className="text-[11px] font-semibold text-[#2563EB] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
            {storeCode}
          </span>
          <span className="text-xs text-slate-400 font-medium">
            {staffList.length} member{staffList.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={`/walk-in/${storeCode.toLowerCase()}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-xl border border-slate-200 transition-colors"
            title={`Open /walk-in/${storeCode.toLowerCase()}`}
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Open Kiosk</span>
          </a>

          <button
            onClick={fetchStaff}
            disabled={loading}
            className="inline-flex items-center justify-center p-2 bg-white hover:bg-slate-50 text-slate-600 rounded-xl border border-slate-200 transition-colors cursor-pointer"
            title="Refresh staff list"
            aria-label="Refresh staff list"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            onClick={() => {
              setGeneratedLink("");
              setSuccessMsg("");
              setFormError("");
              setShowModal(true);
            }}
            className="inline-flex items-center gap-1.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-xl transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Staff</span>
          </button>
        </div>
      </div>

      {/* Unified Table Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        {/* Clean Toolbar */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, or phone..."
              className="w-full bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] transition-colors"
            />
          </div>

          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "SALESMEN", label: "Salesmen" },
                { key: "MANAGERS", label: "Managers" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRoleFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  roleFilter === tab.key
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-slate-400 font-semibold uppercase tracking-wider text-[10.5px] border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-4 whitespace-nowrap">Login ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Role</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                    Loading team members...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center space-y-1">
                    <p className="text-sm font-semibold text-slate-700">No staff found</p>
                    <p className="text-xs text-slate-400">
                      Try a different search or click &ldquo;Add Staff&rdquo; to onboard a salesman.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const isManager = s.role === "STORE_MANAGER";
                  const isPendingSetup = Boolean(s.setupPending);
                  const isActive = s.status === "ACTIVE" && !isPendingSetup;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              isManager
                                ? "bg-blue-100 text-[#2563EB]"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {getInitials(s.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate max-w-[260px]">
                              {s.name}
                            </div>
                            {(s.email || s.phone) && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400 mt-0.5">
                                {s.email && (
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="w-3 h-3" /> {s.email}
                                  </span>
                                )}
                                {s.phone && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Phone className="w-3 h-3" /> {s.phone}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono text-[11.5px] font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded-lg">
                          @{s.username}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                            isManager
                              ? "bg-blue-50 text-[#2563EB]"
                              : s.role === "POS_CASHIER"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-violet-50 text-violet-700"
                          }`}
                        >
                          {getRoleLabel(s.role)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isPendingSetup ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                            <ShieldAlert className="w-3 h-3" /> Pending Setup
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                            Inactive
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {!isManager ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setRotateTarget(s);
                                setRotatePassword("");
                              }}
                              disabled={updatingId === s.id}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                              title="Set new password"
                            >
                              <KeyRound className="w-3 h-3 text-slate-500" />
                              <span>Set Password</span>
                            </button>

                            <button
                              onClick={() => handleSendResetLink(s)}
                              disabled={updatingId === s.id}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                              title="Generate password setup/reset link"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>{isPendingSetup ? "Invite Link" : "Reset Link"}</span>
                            </button>

                            <button
                              onClick={() => handleToggleStatus(s)}
                              disabled={updatingId === s.id || isPendingSetup}
                              className={`p-1.5 rounded-lg border cursor-pointer transition-colors disabled:opacity-40 ${
                                s.status === "ACTIVE"
                                  ? "text-rose-600 bg-rose-50 hover:bg-rose-100 border-rose-200"
                                  : "text-emerald-600 bg-emerald-50 hover:bg-emerald-100 border-emerald-200"
                              }`}
                              title={s.status === "ACTIVE" ? "Deactivate account" : "Activate account"}
                              aria-label={s.status === "ACTIVE" ? "Deactivate account" : "Activate account"}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400">
                            Branch Admin
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Invite Salesman Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setShowModal(false)}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          />

          <div className="relative max-w-md w-full bg-white rounded-3xl p-6 sm:p-7 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-[#2563EB]">
                  {storeCode} Staff Onboarding
                </span>
                <h3 className="text-base font-black text-slate-900">
                  {generatedLink ? "Salesman Setup Link Ready" : `Invite Salesman to ${storeCode}`}
                </h3>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {generatedLink ? (
              <div className="space-y-4">
                <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl text-emerald-900 text-xs font-semibold flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Single-Use Password Setup URL
                  </label>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-mono text-[10px] text-slate-700 break-all">
                    {generatedLink}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    The salesman uses this secure link to set their own password. No plain-text password is ever stored or shared.
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleCopyLink(generatedLink)}
                    className="flex-1 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedLink ? "Copied Link" : "Copy Invite Link"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateStaff} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Employee ID / Username <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      placeholder="e.g. emp_rahul01"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono focus:bg-white focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Mobile Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="salesman@prayogindia.com"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Salesman Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as "SALES_EXECUTIVE" | "KIOSK_USER")}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="SALES_EXECUTIVE">Sales Executive</option>
                    <option value="KIOSK_USER">Kiosk Salesman — Store Tablet Mode</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Assigned Terminal / Counter
                  </label>
                  <input
                    type="text"
                    value={assignedDevice}
                    onChange={(e) => setAssignedDevice(e.target.value)}
                    placeholder={`e.g. ${storeCode} Billing Desk 1`}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                {/* Credential Provisioning Mode */}
                <div className="pt-1 space-y-2">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Login Credentials Setup
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOnboardingMode("PASSWORD")}
                      className={`py-2 px-3 rounded-xl border text-[11px] font-bold cursor-pointer ${
                        onboardingMode === "PASSWORD"
                          ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      Set ID &amp; Password Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnboardingMode("INVITE")}
                      className={`py-2 px-3 rounded-xl border text-[11px] font-bold cursor-pointer ${
                        onboardingMode === "INVITE"
                          ? "border-[#2563EB] bg-blue-50 text-[#2563EB]"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      Send Setup Invite Link
                    </button>
                  </div>

                  {onboardingMode === "PASSWORD" && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1 mt-1">
                        Salesman Password (Hashed via bcrypt){" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <PasswordGeneratorField
                        required={onboardingMode === "PASSWORD"}
                        value={password}
                        onChange={setPassword}
                        placeholder="Min 8 characters for immediate login"
                      />
                    </div>
                  )}
                </div>

                {formError && (
                  <div className="bg-red-50 border border-red-200 p-2.5 rounded-xl text-red-700 text-xs font-bold">
                    {formError}
                  </div>
                )}

                {successMsg && !generatedLink && (
                  <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-emerald-900 text-xs space-y-2">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{successMsg}</span>
                    </div>
                    {createdSecret && (
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5 font-mono text-[11px] space-y-1">
                        <div>
                          Login ID: <strong>@{createdSecret.username}</strong>
                        </div>
                        {createdSecret.password && (
                          <div>
                            Temp Password:{" "}
                            <strong>{createdSecret.password}</strong>{" "}
                            <span className="text-amber-700">(shown once)</span>
                          </div>
                        )}
                        <div>
                          Portal: <strong>{createdSecret.loginUrl}</strong> or{" "}
                          <strong>/walk-in/{storeCode.toLowerCase()}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>
                      {submitting
                        ? "Saving..."
                        : onboardingMode === "PASSWORD"
                          ? "Create Staff Account"
                          : "Send Staff Invite"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {rotateNotice && (
        <div className="fixed bottom-5 right-5 z-50 w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 font-semibold text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Password Updated (Shown Once)</span>
            </div>
            <button
              type="button"
              onClick={() => setRotateNotice(null)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 space-y-1">
            <div>
              Login ID: <span className="font-bold text-slate-900">@{rotateNotice.username}</span>
            </div>
            <div>
              New Password: <span className="font-bold text-slate-900">{rotateNotice.password}</span>
            </div>
            <div>
              Portal: <span className="font-bold text-slate-900">{rotateNotice.loginUrl}</span>
            </div>
          </div>
        </div>
      )}

      {rotateTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Set Salesman Password</h3>
                  <p className="text-[11px] text-slate-500">
                    {rotateTarget.name} (@{rotateTarget.username || rotateTarget.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRotateTarget(null);
                  setRotatePassword("");
                  setRotateError("");
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRotatePassword} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                  New Temporary Password
                </label>
                <PasswordGeneratorField
                  required
                  value={rotatePassword}
                  onChange={setRotatePassword}
                  placeholder="Min 8 characters"
                />
              </div>

              {rotateError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                  {rotateError}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={rotating}
                  className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl font-bold text-xs cursor-pointer"
                >
                  {rotating ? "Saving..." : "Update Hashed Password"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotateTarget(null);
                    setRotatePassword("");
                    setRotateError("");
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
