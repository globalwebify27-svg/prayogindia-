"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Menu,
  Bell,
  Mail,
  Search,
  LogOut,
  ShieldCheck,
  User,
  AlertTriangle,
  Boxes,
  ArrowRightLeft,
  FileText,
  LifeBuoy,
  CheckCircle2,
  X,
} from "lucide-react";
import { AdminSessionUser } from "@/lib/adminAuth";
import { AdminNotificationItem } from "@/app/api/admin/notifications/route";

interface AdminHeaderProps {
  adminUser?: AdminSessionUser | null;
  onToggleMobileSidebar?: () => void;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  adminUser,
  onToggleMobileSidebar,
}) => {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>(
    [],
  );
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [showNotifications, setShowNotifications] = useState<boolean>(false);
  const [loadingNotifs, setLoadingNotifs] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    setLoadingNotifs(true);
    try {
      const res = await fetch("/api/admin/notifications");
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setNotifications(data.data);
        setUnreadCount(data.count ?? data.data.length);
      }
    } catch {
      // Fallback
    } finally {
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    fetchNotifications();

    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setShowNotifications(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAllRead = () => {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleClearAll = () => {
    setNotifications([]);
    setUnreadCount(0);
    setShowNotifications(false);
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } catch {
      // Ignore
    }
    router.push("/admin/login");
  };

  const getNotifIcon = (type: AdminNotificationItem["type"]) => {
    switch (type) {
      case "LOW_STOCK":
        return <Boxes className="w-4 h-4 text-amber-500 shrink-0" />;
      case "PENDING_TRANSFER":
        return <ArrowRightLeft className="w-4 h-4 text-[#2563EB] shrink-0" />;
      case "B2B_QUOTATION":
        return <FileText className="w-4 h-4 text-emerald-500 shrink-0" />;
      case "SUPPORT_TICKET":
        return <LifeBuoy className="w-4 h-4 text-purple-500 shrink-0" />;
      default:
        return <AlertTriangle className="w-4 h-4 text-blue-500 shrink-0" />;
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E5EAF4] h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between shadow-[0_2px_12px_rgba(15,35,80,0.03)]">
      {/* Left Menu Toggle & Title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          onClick={onToggleMobileSidebar}
          className="lg:hidden p-1.5 sm:p-2 text-slate-600 hover:bg-[#F1F4F9] rounded-xl cursor-pointer transition-colors shrink-0"
          aria-label="Toggle Navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="text-xs sm:text-sm font-bold text-slate-800 tracking-tight truncate">
          <span className="hidden sm:inline">Prayog Operations Portal</span>
          <span className="sm:hidden font-extrabold">Prayog Admin</span>
        </span>
      </div>

      {/* Center Search Bar with ⌘K */}
      <div className="hidden md:flex items-center justify-center flex-1 max-w-md mx-6">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search anything..."
            className="w-full bg-[#F1F4F9] hover:bg-[#E9EEF6] focus:bg-white border border-transparent focus:border-[#0084FF]/30 rounded-full px-4 py-2 pl-10 pr-12 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#0084FF]/15 transition-all shadow-inner"
          />
          <kbd className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 bg-white border border-slate-200/80 px-1.5 py-0.5 rounded-md shadow-2xs pointer-events-none">
            ⌘K
          </kbd>
        </div>
      </div>


      {/* Right Notifications, Mail & User Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Notification Bell Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowNotifications((prev) => !prev)}
            className={`relative p-2 sm:p-2.5 rounded-full transition-all cursor-pointer ${
              showNotifications
                ? "bg-[#EBF5FF] text-[#0084FF]"
                : "text-slate-500 hover:text-slate-800 hover:bg-[#F1F4F9]"
            }`}
            title="Operational Alerts"
            aria-label="View notifications"
          >
            <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-0 right-0 bg-[#EF4444] text-white text-[9.5px] font-extrabold px-1 min-w-[15px] h-3.5 sm:h-4 rounded-full flex items-center justify-center shadow-xs animate-in zoom-in ring-2 ring-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Flyout Tray */}
          {showNotifications && (
            <div className="fixed inset-x-2 top-15 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-96 max-w-[calc(100vw-16px)] bg-white border border-slate-100 rounded-3xl shadow-[0_20px_50px_rgba(15,35,80,0.12)] z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
              {/* Flyout Header */}
              <div className="p-3.5 px-4 bg-[#F8FAFD] border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                    Live Alerts
                  </span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] font-extrabold bg-[#0084FF] text-white px-2 py-0.5 rounded-full">
                      {unreadCount} New
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-bold text-[#0084FF] hover:underline cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      onClick={handleClearAll}
                      className="text-[11px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Flyout Items List */}
              <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
                {loadingNotifs ? (
                  <div className="p-8 text-center text-xs text-slate-400 animate-pulse">
                    Checking operational alerts...
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">
                      All Systems Operational
                    </p>
                    <p className="text-[11px] text-slate-400">
                      No unread alerts or pending inventory actions.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <Link
                      key={item.id}
                      href={item.link}
                      onClick={() => setShowNotifications(false)}
                      className={`p-3.5 px-4 flex items-start gap-3 hover:bg-[#F8FAFD] transition-colors block ${
                        item.isRead ? "opacity-60 bg-slate-50/40" : "bg-white"
                      }`}
                    >
                      <div className="mt-0.5 p-1.5 rounded-xl bg-slate-100">
                        {getNotifIcon(item.type)}
                      </div>
                      <div className="flex-1 space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.title}
                          </p>
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">
                            {item.timeAgo}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              {/* Flyout Footer */}
              <div className="p-2.5 bg-[#F8FAFD] border-t border-slate-100 text-center">
                <Link
                  href="/admin/dashboard"
                  onClick={() => setShowNotifications(false)}
                  className="text-[11px] font-bold text-slate-600 hover:text-[#0084FF] transition-colors"
                >
                  View Operations Dashboard →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Mail Icon - Hidden on mobile to avoid cramming */}
        <div className="hidden sm:flex cursor-pointer p-2.5 text-slate-500 hover:text-slate-800 hover:bg-[#F1F4F9] rounded-full transition-colors">
          <Mail className="w-5 h-5" />
        </div>

        {/* User Profile Pill */}
        <div className="flex items-center gap-2 pl-1.5 sm:pl-3 border-l border-slate-200">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-[#0084FF] to-[#00C2E0] text-white flex items-center justify-center text-xs font-black shrink-0 shadow-sm">
            <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
          </div>
          <div className="hidden md:block text-left">
            <span className="text-xs font-bold text-slate-900 block leading-tight truncate max-w-[120px]">
              {adminUser?.name || "System Admin"}
            </span>
            <span className="text-[10px] text-slate-400 font-mono block leading-tight truncate max-w-[120px]">
              {adminUser?.email || "admin@prayogindia.com"}
            </span>
          </div>
        </div>

        {/* Log Out Button */}
        <button
          onClick={handleLogout}
          className="flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-xs font-bold text-[#EF4444] bg-[#FEE2E2]/50 hover:bg-[#FEE2E2] border border-rose-200/60 rounded-full transition-all cursor-pointer shadow-xs active:scale-95 ml-0.5"
          title="Sign out of Operations Portal"
        >
          <LogOut className="w-3.5 h-3.5 stroke-[2.5]" />
          <span className="hidden sm:inline">Log Out</span>
        </button>
      </div>
    </header>
  );
};
