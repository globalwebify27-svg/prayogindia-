"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { Award, AlertCircle, Eye, EyeOff } from "lucide-react";
import { PrayogLogo } from "@/components/PrayogLogo";
import { STORES, StoreId } from "@/data/storeConfig";

function BranchSalesLoginForm() {
  const router = useRouter();
  const params = useParams();
  const branchParam = (
    (params?.branch as string) || "ranchi"
  ).toLowerCase() as StoreId;
  const store = STORES[branchParam] || {
    id: branchParam,
    name: `${branchParam.toUpperCase()} Branch Store`,
    city: branchParam.toUpperCase(),
  };

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/staff/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message || "Invalid salesman user ID or password.");
        setLoading(false);
        return;
      }

      const userRole = data.user?.role;
      const userStoreCode = String(data.user?.storeCode || "").toLowerCase();

      if (
        userRole !== "SALES_EXECUTIVE" &&
        userRole !== "STORE_MANAGER" &&
        userRole !== "REGIONAL_MANAGER" &&
        userRole !== "SUPER_ADMIN"
      ) {
        await fetch("/api/staff/auth/logout", { method: "POST" }).catch(() => {});
        setError("Access Denied. Sales Executive credentials required.");
        setLoading(false);
        return;
      }

      if (
        userRole !== "SUPER_ADMIN" &&
        userRole !== "REGIONAL_MANAGER" &&
        userStoreCode &&
        userStoreCode !== branchParam
      ) {
        await fetch("/api/staff/auth/logout", { method: "POST" }).catch(() => {});
        setError(
          `This account is assigned to ${userStoreCode.toUpperCase()} store. Please log in at /${userStoreCode}/sales.`,
        );
        setLoading(false);
        return;
      }

      router.push(
        userRole === "SALES_EXECUTIVE"
          ? "/staff/incentives"
          : data.redirectTo || "/staff/incentives",
      );
    } catch {
      setError("Network error while authenticating salesman.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071920] flex items-center justify-center p-4 sm:p-8 font-sans selection:bg-[#F26522] selection:text-white relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-[#00AEEF]/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-[#F26522]/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-5xl relative z-10 py-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
          {/* Left Column: Store Brand Identity */}
          <div className="md:col-span-5 flex flex-col items-center justify-center text-center space-y-4 py-6 md:py-12">
            <div className="scale-110 sm:scale-125 lg:scale-135 transition-transform">
              <PrayogLogo size="lg" dark={true} />
            </div>

            <div className="inline-flex items-center gap-1.5 bg-slate-900/90 border border-slate-700/80 px-4 py-1.5 rounded-full text-xs font-bold text-[#FFC20E] mt-4 shadow-md">
              <Award className="w-3.5 h-3.5 text-[#FFC20E]" />
              <span className="uppercase tracking-wider">
                {store.city} · Salesman Portal
              </span>
            </div>

            <p className="text-[11px] text-slate-400 font-medium">
              Branch: <span className="font-bold text-slate-200">{store.name}</span>
            </p>
          </div>

          {/* Center Divider */}
          <div className="hidden md:flex md:col-span-1 justify-center items-center h-full">
            <div className="w-[1px] h-80 bg-slate-600/40" />
          </div>

          {/* Right Column: Login Form */}
          <div className="md:col-span-6 flex flex-col items-center md:items-start w-full max-w-md mx-auto md:mx-0">
            <div className="w-full text-center md:text-left mb-6 sm:mb-8">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-light text-white tracking-wide">
                Welcome
              </h1>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] text-slate-300 mt-2.5">
                {store.city} SALESMAN LOGIN &amp; INCENTIVE PORTAL.
              </p>
            </div>

            {error && (
              <div className="w-full mb-4 bg-red-500/10 border border-red-500/30 text-red-300 text-xs p-3 rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="w-full space-y-4">
              <div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={`SALESMAN USER ID (E.G. ${branchParam.toUpperCase()}_SALES)`}
                  className="w-full bg-white text-slate-900 px-4 py-3.5 rounded-lg text-xs font-semibold placeholder:text-slate-400 placeholder:font-bold placeholder:tracking-widest placeholder:uppercase normal-case focus:outline-none focus:ring-2 focus:ring-[#F26522] shadow-sm transition-all"
                />
              </div>

              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PASSWORD"
                  className="w-full bg-white text-slate-900 pl-4 pr-11 py-3.5 rounded-lg text-xs font-semibold placeholder:text-slate-400 placeholder:font-bold placeholder:tracking-widest placeholder:uppercase normal-case focus:outline-none focus:ring-2 focus:ring-[#F26522] shadow-sm transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded transition-colors cursor-pointer"
                  title={showPassword ? "Hide password" : "Show password"}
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
                      <span>AUTHENTICATING...</span>
                    </div>
                  ) : (
                    <span>LOGIN TO {store.city.toUpperCase()} SALES PORTAL</span>
                  )}
                </button>
              </div>

              <div className="text-center pt-2">
                <Link
                  href="/staff/forgot-password"
                  className="text-[10px] sm:text-[11px] font-bold tracking-[0.16em] text-slate-300 hover:text-white uppercase transition-colors"
                >
                  FORGOTTEN YOUR PASSWORD?
                </Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BranchSalesLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#071920] flex items-center justify-center text-white text-xs">
          Loading Salesman Portal...
        </div>
      }
    >
      <BranchSalesLoginForm />
    </Suspense>
  );
}
