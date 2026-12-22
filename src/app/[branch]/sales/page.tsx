"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useParams } from "next/navigation";
import { Award } from "lucide-react";
import { STORES, StoreId } from "@/data/storeConfig";
import { StaffPortalLoginForm } from "@/components/auth/StaffPortalLoginForm";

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
    <StaffPortalLoginForm
      badgeIcon={<Award className="w-3.5 h-3.5 text-[#FFC20E]" />}
      badgeText={`${store.city} · Salesman Portal`}
      branchSubtext={
        <>
          Branch: <span className="font-bold text-slate-200">{store.name}</span>
        </>
      }
      subtitle={`${store.city} SALESMAN LOGIN & INCENTIVE PORTAL.`}
      username={username}
      onUsernameChange={setUsername}
      usernamePlaceholder={`SALESMAN USER ID (E.G. ${branchParam.toUpperCase()}_SALES)`}
      password={password}
      onPasswordChange={setPassword}
      submitLabel={`LOGIN TO ${store.city.toUpperCase()} SALES PORTAL`}
      loading={loading}
      error={error}
      onSubmit={handleSubmit}
      forgotPasswordHref="/staff/forgot-password"
    />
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
