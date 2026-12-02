"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Store,
} from "lucide-react";
import { PrayogLogo } from "@/components/PrayogLogo";

interface InviteMetadata {
  purpose: "INVITE" | "RESET_PASSWORD";
  name: string;
  username: string;
  email: string | null;
  role: string;
  storeCode: string | null;
  storeName: string | null;
}

function SetupPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [checking, setChecking] = useState(Boolean(token));
  const [meta, setMeta] = useState<InviteMetadata | null>(null);
  const [tokenError, setTokenError] = useState(
    !token ? "Missing setup token. Please open the complete invitation link." : "",
  );

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [doneResult, setDoneResult] = useState<{
    loginPath: string;
    storeStatus?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    fetch(`/api/staff/auth/setup-password?token=${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          setMeta(json.data);
        } else {
          setTokenError(json.message || "Invalid or expired link.");
        }
      })
      .catch(() => setTokenError("Could not verify invitation link."))
      .finally(() => setChecking(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError("");

    if (password.length < 8) {
      setSubmitError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/staff/auth/setup-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSubmitError(data.message || "Failed to set password.");
      } else {
        setDoneResult({
          loginPath: data.loginPath || "/login-staff",
          storeStatus: data.storeStatus,
        });
      }
    } catch {
      setSubmitError("Network error while saving password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071920] flex items-center justify-center p-4 sm:p-8 font-sans relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-[480px] h-[480px] bg-[#00AEEF]/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[480px] h-[480px] bg-[#F26522]/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10 space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <PrayogLogo size="md" showSubtitle={false} />
          <div className="inline-flex items-center gap-1.5 bg-blue-50 text-[#2563EB] px-3 py-1 rounded-full text-[11px] font-bold border border-blue-200/80">
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {meta?.purpose === "RESET_PASSWORD"
                ? "Staff Password Reset"
                : "Store Staff Account Setup"}
            </span>
          </div>
        </div>

        {checking ? (
          <div className="py-10 text-center text-xs text-slate-500 font-medium">
            Verifying security token...
          </div>
        ) : tokenError ? (
          <div className="space-y-4">
            <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-2xl text-xs font-medium flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{tokenError}</span>
            </div>
            <Link
              href="/staff/forgot-password"
              className="block w-full text-center bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-3 rounded-xl transition-colors"
            >
              Request New Password Reset Link
            </Link>
          </div>
        ) : doneResult ? (
          <div className="space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">Password Saved</h2>
              <p className="text-xs text-slate-500 mt-1">
                Your account (@{meta?.username}) is now active.
              </p>
              {doneResult.storeStatus && doneResult.storeStatus !== "Operational" && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5 mt-3 font-medium">
                  Store status is currently <strong>{doneResult.storeStatus}</strong>. Contact Super Admin to activate store operations if needed.
                </p>
              )}
            </div>
            <Link
              href={doneResult.loginPath}
              className="block w-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold py-3 rounded-xl transition-colors"
            >
              Continue to Sign In
            </Link>
          </div>
        ) : meta ? (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-1.5">
              <div className="font-bold text-slate-900 text-sm">{meta.name}</div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200 font-semibold">
                  @{meta.username}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#2563EB]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {meta.role.replace(/_/g, " ")}
                </span>
                {meta.storeName && (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <Store className="w-3.5 h-3.5 text-slate-400" />
                    {meta.storeName}
                  </span>
                )}
              </div>
            </div>

            {submitError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                New Password (min. 8 characters)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3.5 pr-10 py-2.5 font-semibold text-slate-900 focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Confirm Password
              </label>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 font-semibold text-slate-900 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold py-3 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Saving Password..." : "Set Password & Activate"}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

export default function StaffSetupPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#071920] flex items-center justify-center text-white text-xs">
          Loading...
        </div>
      }
    >
      <SetupPasswordContent />
    </Suspense>
  );
}
