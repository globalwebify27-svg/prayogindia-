"use client";

import React, { useState, useEffect, Suspense } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { AdminSessionUser } from "@/lib/adminAuth";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [loading, setLoading] = useState(() => pathname !== "/admin/login");

  const isLoginPage = pathname === "/admin/login";

  useEffect(() => {
    if (isLoginPage || adminUser) {
      return;
    }

    let active = true;
    // Verify Admin Authentication Server-Side (once per layout mount)
    fetch("/api/admin/auth/me")
      .then((res) => {
        if (!res.ok) {
          router.push("/admin/login");
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        if (data?.success && data?.user) {
          setAdminUser(data.user);
        } else {
          router.push("/admin/login");
        }
      })
      .catch(() => {
        if (active) router.push("/admin/login");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isLoginPage, adminUser, router]);

  // If viewing login screen, bypass admin layout wrapper
  if (isLoginPage) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#00AEEF] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-bold tracking-wider text-slate-300">
            Loading Prayog Admin Desk...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[#F4F6FC] text-slate-900 flex font-sans">
      {/* Isolated Persistent Admin Sidebar (Locked in place, never scrolls with the page) */}
      <Suspense fallback={<div className="w-[264px] bg-[#0B1F4B] shrink-0" />}>
        <AdminSidebar
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      </Suspense>

      {/* Main Operational Container (Only this section scrolls) */}
      <div className="flex-1 h-screen overflow-y-scroll overflow-x-hidden [scrollbar-gutter:stable] flex flex-col min-w-0 bg-[#F4F6FC]">
        <AdminHeader
          adminUser={adminUser}
          onToggleMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="flex-1 p-3 sm:p-6 lg:p-8 w-full min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
