"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Award } from "lucide-react";
import { StaffPortalLoginForm } from "@/components/auth/StaffPortalLoginForm";

export default function SalesExecutiveLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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
        setError(data.message || "Invalid salesman username or password.");
        setLoading(false);
        return;
      }

      if (data.user?.role === "SALES_EXECUTIVE") {
        router.push("/staff/incentives");
      } else {
        router.push(data.redirectTo || "/staff/incentives");
      }
    } catch {
      setError("Network error while authenticating.");
      setLoading(false);
    }
  };

  return (
    <StaffPortalLoginForm
      badgeIcon={<Award className="w-3.5 h-3.5 text-[#FFC20E]" />}
      badgeText="Store Salesman Portal"
      subtitle="LOGIN WITH YOUR SALESMAN USER ID & PASSWORD."
      username={username}
      onUsernameChange={setUsername}
      usernamePlaceholder="SALESMAN USER ID (E.G. PATNA_SALES)"
      password={password}
      onPasswordChange={setPassword}
      submitLabel="LOGIN TO SALESMAN DASHBOARD"
      loading={loading}
      error={error}
      onSubmit={handleSubmit}
      forgotPasswordHref="/staff/forgot-password"
    />
  );
}
