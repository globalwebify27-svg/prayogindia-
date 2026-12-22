"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { PrayogLogo } from "@/components/PrayogLogo";

interface StaffPortalLoginFormProps {
  badgeIcon: React.ReactNode;
  badgeText: string;
  branchSubtext?: React.ReactNode;
  subtitle: string;
  username: string;
  onUsernameChange: (value: string) => void;
  usernamePlaceholder: string;
  password: string;
  onPasswordChange: (value: string) => void;
  passwordPlaceholder?: string;
  submitLabel: string;
  loadingLabel?: string;
  loading: boolean;
  error: string;
  onSubmit: (e: React.FormEvent) => void;
  forgotPasswordHref?: string;
  onForgotPasswordClick?: () => void;
  children?: React.ReactNode;
}

/**
 * Shared SuperAdmin-themed two-column split login portal used across
 * SuperAdmin, Store Manager, Sales Executive, and In-Store Kiosk portals.
 */
export function StaffPortalLoginForm({
  badgeIcon,
  badgeText,
  branchSubtext,
  subtitle,
  username,
  onUsernameChange,
  usernamePlaceholder,
  password,
  onPasswordChange,
  passwordPlaceholder = "PASSWORD",
  submitLabel,
  loadingLabel = "AUTHENTICATING...",
  loading,
  error,
  onSubmit,
  forgotPasswordHref,
  onForgotPasswordClick,
  children,
}: StaffPortalLoginFormProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="min-h-screen bg-[#071920] flex items-center justify-center p-4 sm:p-8 font-sans selection:bg-[#F26522] selection:text-white relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-[#00AEEF]/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-[#F26522]/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-5xl relative z-10 py-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
          {/* Left Column: Brand Identity */}
          <div className="md:col-span-5 flex flex-col items-center justify-center text-center space-y-4 py-6 md:py-12">
            <div className="scale-110 sm:scale-125 lg:scale-135 transition-transform">
              <PrayogLogo size="lg" dark={true} />
            </div>

            <div className="inline-flex items-center gap-1.5 bg-slate-900/90 border border-slate-700/80 px-4 py-1.5 rounded-full text-xs font-bold text-[#FFC20E] mt-4 shadow-md">
              {badgeIcon}
              <span className="uppercase tracking-wider">{badgeText}</span>
            </div>

            {branchSubtext && (
              <p className="text-[11px] text-slate-400 font-medium">{branchSubtext}</p>
            )}
          </div>

          {/* Center Divider */}
          <div className="hidden md:flex md:col-span-1 justify-center items-center h-full">
            <div className="w-[1px] h-80 bg-slate-600/40" />
          </div>

          {/* Right Column: Welcome & Login Form */}
          <div className="md:col-span-6 flex flex-col items-center md:items-start w-full max-w-md mx-auto md:mx-0">
            <div className="w-full text-center md:text-left mb-6 sm:mb-8">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-light text-white tracking-wide">
                Welcome
              </h1>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] text-slate-300 mt-2.5">
                {subtitle}
              </p>
            </div>

            {error && (
              <div className="w-full mb-4 bg-red-500/10 border border-red-500/30 text-red-300 text-xs p-3 rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={onSubmit} className="w-full space-y-4">
              <div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => onUsernameChange(e.target.value)}
                  placeholder={usernamePlaceholder}
                  className="w-full bg-white text-slate-900 px-4 py-3.5 rounded-lg text-xs font-semibold placeholder:text-slate-400 placeholder:font-bold placeholder:tracking-widest placeholder:uppercase normal-case focus:outline-none focus:ring-2 focus:ring-[#F26522] shadow-sm transition-all"
                />
              </div>

              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => onPasswordChange(e.target.value)}
                  placeholder={passwordPlaceholder}
                  className="w-full bg-white text-slate-900 pl-4 pr-11 py-3.5 rounded-lg text-xs font-semibold placeholder:text-slate-400 placeholder:font-bold placeholder:tracking-widest placeholder:uppercase normal-case focus:outline-none focus:ring-2 focus:ring-[#F26522] shadow-sm transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded transition-colors cursor-pointer"
                  title={showPassword ? "Hide password" : "Show password"}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 text-slate-600" />
                  ) : (
                    <Eye className="w-4 h-4 text-slate-500" />
                  )}
                </button>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#F26522] hover:bg-[#D94F12] text-white font-bold text-xs uppercase tracking-widest py-3.5 rounded-lg shadow-lg shadow-[#F26522]/20 transition-all cursor-pointer disabled:opacity-50 active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>{loadingLabel}</span>
                    </div>
                  ) : (
                    <span>{submitLabel}</span>
                  )}
                </button>
              </div>

              <div className="text-center pt-2">
                {forgotPasswordHref ? (
                  <Link
                    href={forgotPasswordHref}
                    className="text-[10px] sm:text-[11px] font-bold tracking-[0.16em] text-slate-300 hover:text-white uppercase transition-colors"
                  >
                    FORGOTTEN YOUR PASSWORD?
                  </Link>
                ) : onForgotPasswordClick ? (
                  <button
                    type="button"
                    onClick={onForgotPasswordClick}
                    className="text-[10px] sm:text-[11px] font-bold tracking-[0.16em] text-slate-300 hover:text-white uppercase transition-colors cursor-pointer"
                  >
                    FORGOTTEN YOUR PASSWORD?
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        </div>
      </div>

      {children}
    </div>
  );
}
