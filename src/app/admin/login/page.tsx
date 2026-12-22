"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { StaffPortalLoginForm } from "@/components/auth/StaffPortalLoginForm";

function SuperAdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get("redirect");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);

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
        setError(data.message || "Invalid administrator username or password.");
        setLoading(false);
        return;
      }

      if (data.user?.role !== "SUPER_ADMIN") {
        if (data.user?.role === "STORE_MANAGER" && data.user?.storeCode) {
          setError(
            `Store Managers must login at their branch portal: domain/${data.user.storeCode.toLowerCase()}/storemanager`,
          );
        } else if (data.user?.role === "KIOSK_USER" && data.user?.storeCode) {
          setError(
            `Kiosk devices must activate at: domain/${data.user.storeCode.toLowerCase()}/device`,
          );
        } else {
          setError("Access Denied. Super Administrator privileges required.");
        }
        setLoading(false);
        return;
      }

      const destination = redirectTarget || "/admin/dashboard";
      router.push(destination);
    } catch {
      setError("Network error while authenticating administrator.");
      setLoading(false);
    }
  };

  return (
    <StaffPortalLoginForm
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5 text-[#FFC20E]" />}
      badgeText="Central Super Admin Portal"
      subtitle="PLEASE LOGIN TO ADMIN DASHBOARD."
      username={username}
      onUsernameChange={setUsername}
      usernamePlaceholder="SUPER ADMIN USERNAME"
      password={password}
      onPasswordChange={setPassword}
      submitLabel="LOGIN AS SUPER ADMIN"
      loading={loading}
      error={error}
      onSubmit={handleSubmit}
      onForgotPasswordClick={() => setShowForgotModal(true)}
    >
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-center">
            <h3 className="text-base font-bold text-white uppercase tracking-wider">
              Super Admin Recovery
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Super Administrator recovery is handled securely via root database
              console or system hosting operations.
            </p>
            <button
              onClick={() => setShowForgotModal(false)}
              className="w-full bg-[#F26522] hover:bg-[#D94F12] text-white text-xs font-bold py-2.5 rounded-lg transition-colors cursor-pointer uppercase tracking-wider"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </StaffPortalLoginForm>
  );
}

export default function SuperAdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#071920] flex items-center justify-center text-white text-xs">
          Loading Super Admin Portal...
        </div>
      }
    >
      <SuperAdminLoginForm />
    </Suspense>
  );
}
