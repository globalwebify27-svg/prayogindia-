"use client";

import React from "react";

export type StockFreezeStatusValue =
  | "PENDING_APPROVAL"
  | "PARTIALLY_APPROVED"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED"
  | "RELEASED"
  | "CONVERTED_TO_ORDER"
  | "PENDING"
  | "CONVERTED";

const STATUS_META: Record<
  string,
  { label: string; className: string; dot: string }
> = {
  PENDING_APPROVAL: {
    label: "Pending Approval",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  PENDING: {
    label: "Pending",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  PARTIALLY_APPROVED: {
    label: "Partially Approved",
    className: "bg-blue-50 text-blue-800 border-blue-200",
    dot: "bg-blue-500",
  },
  APPROVED: {
    label: "Approved",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  REJECTED: {
    label: "Rejected",
    className: "bg-rose-50 text-rose-800 border-rose-200",
    dot: "bg-rose-500",
  },
  EXPIRED: {
    label: "Expired",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    dot: "bg-slate-400",
  },
  RELEASED: {
    label: "Released",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-500",
  },
  CONVERTED_TO_ORDER: {
    label: "Converted to Order",
    className: "bg-teal-50 text-teal-800 border-teal-200",
    dot: "bg-teal-600",
  },
  CONVERTED: {
    label: "Converted",
    className: "bg-teal-50 text-teal-800 border-teal-200",
    dot: "bg-teal-600",
  },
};

export const StockFreezeStatusBadge: React.FC<{
  status: string;
  className?: string;
}> = ({ status, className = "" }) => {
  const meta = STATUS_META[status] || {
    label: status.replace(/_/g, " "),
    className: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${meta.className} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dot}`} />
      {meta.label}
    </span>
  );
};

export function formatExpiryCountdown(expiresAt?: string | null): {
  text: string;
  urgent: boolean;
  expired: boolean;
} {
  if (!expiresAt) return { text: "—", urgent: false, expired: false };
  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return { text: "—", urgent: false, expired: false };
  const diffMs = target - Date.now();
  if (diffMs <= 0) return { text: "Expired", urgent: true, expired: true };
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const urgent = diffMs <= 4 * 60 * 60 * 1000;
  if (days > 0) return { text: `${days}d ${hours}h left`, urgent, expired: false };
  if (hours > 0) return { text: `${hours}h ${minutes}m left`, urgent, expired: false };
  return { text: `${Math.max(1, minutes)}m left`, urgent: true, expired: false };
}
