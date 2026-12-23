"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck, AlertCircle } from "lucide-react";

interface EmailOtpVerifierProps {
  email: string;
  onVerified: (token: string, verifiedEmail: string) => void;
  onReset: () => void;
  isVerified: boolean;
  verifiedEmail?: string | null;
  className?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function EmailOtpVerifier({
  email,
  onVerified,
  onReset,
  isVerified,
  verifiedEmail,
  className = "",
}: EmailOtpVerifierProps) {
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devTestOtp, setDevTestOtp] = useState<string | null>(null);

  const normalizedEmail = email.trim().toLowerCase();
  const isCurrentEmailVerified =
    isVerified &&
    Boolean(verifiedEmail) &&
    verifiedEmail?.trim().toLowerCase() === normalizedEmail;

  // Reset verification if user edits the email after sending/verifying OTP
  useEffect(() => {
    if (
      (isVerified || otpSent || error) &&
      verifiedEmail &&
      verifiedEmail.trim().toLowerCase() !== normalizedEmail
    ) {
      setOtpSent(false);
      setOtpCode("");
      setError(null);
      setDevTestOtp(null);
      onReset();
    }
  }, [normalizedEmail, isVerified, verifiedEmail, otpSent, error, onReset]);

  const handleSendOtp = async () => {
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError("Please enter a valid email address first.");
      return;
    }

    setSending(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/email/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = await res.json();

      if (data.success) {
        setOtpSent(true);
        if (typeof data.testOtp === "string" && data.testOtp.length > 0) {
          setDevTestOtp(data.testOtp);
          setOtpCode(data.testOtp);
        } else {
          setDevTestOtp(null);
        }
      } else {
        setError(data.message || "Failed to send verification code.");
      }
    } catch {
      setError("Network error while sending verification code.");
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanCode = otpCode.trim();
    if (cleanCode.length < 4) {
      setError("Enter the verification code sent to your email.");
      return;
    }

    setVerifying(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/email/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, code: cleanCode }),
      });
      const data = await res.json();

      if (data.success && typeof data.emailVerificationToken === "string") {
        setOtpSent(false);
        setOtpCode("");
        setError(null);
        onVerified(data.emailVerificationToken, normalizedEmail);
      } else {
        setError(data.message || "Invalid or expired verification code.");
      }
    } catch {
      setError("Network error while verifying code.");
    } finally {
      setVerifying(false);
    }
  };

  if (isCurrentEmailVerified) {
    return (
      <div
        className={`mt-1.5 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        <span>Email verified via OTP</span>
      </div>
    );
  }

  return (
    <div className={`mt-1.5 space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-[#005CA9]" />
          <span>OTP verification required for quotation</span>
        </span>
        <button
          type="button"
          onClick={handleSendOtp}
          disabled={sending || !EMAIL_RE.test(normalizedEmail)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 disabled:opacity-50 text-[#005CA9] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
        >
          {sending ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Sending...</span>
            </>
          ) : (
            <span>{otpSent ? "Resend OTP" : "Verify Email"}</span>
          )}
        </button>
      </div>

      {otpSent && (
        <div className="p-2.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) =>
                setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="Enter OTP"
              className="flex-1 min-w-0 px-3 py-1.5 bg-white border border-slate-200 focus:border-[#005CA9] focus:ring-2 focus:ring-[#005CA9]/15 rounded-lg text-xs font-bold tracking-[0.2em] text-slate-900 outline-none"
            />
            <button
              type="button"
              onClick={handleVerifyOtp}
              disabled={verifying || otpCode.trim().length < 4}
              className="px-3 py-1.5 rounded-lg bg-[#0A0A5C] hover:bg-[#005CA9] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
            >
              {verifying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span>Confirm</span>
              )}
            </button>
          </div>
          {devTestOtp && (
            <p className="text-[10.5px] font-semibold text-sky-700">
              Test OTP auto-filled: {devTestOtp}
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
