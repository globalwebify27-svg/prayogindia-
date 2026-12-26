"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  calculateDiscountPctFromAmount,
  roundMoney,
} from "@/lib/discountGuard";

type DiscountMode = "pct" | "amt";

interface DiscountSyncInputsProps {
  listPrice: number;
  floorPrice: number;
  discountPct: number;
  discountAmountPerUnit: number;
  maxAllowedDiscountPct: number;
  isBelowFloor: boolean;
  onChangeDiscountPct: (pct: number) => void;
  focusBorderClass?: string;
}

/**
 * Single discount input with a clean % / ₹ dropdown selector.
 * Keeps a local raw string draft while typing so rounding never overwrites
 * the user's cursor.
 */
export function DiscountSyncInputs({
  listPrice,
  floorPrice,
  discountPct,
  discountAmountPerUnit,
  maxAllowedDiscountPct,
  isBelowFloor,
  onChangeDiscountPct,
  focusBorderClass = "focus-within:border-[#00AEEF]",
}: DiscountSyncInputsProps) {
  const [mode, setMode] = useState<DiscountMode>("pct");
  const [isFocused, setIsFocused] = useState(false);
  const [rawDraft, setRawDraft] = useState("");

  const maxAllowedAmount = roundMoney(Math.max(0, listPrice - floorPrice));
  const currentNumeric = mode === "pct" ? discountPct : discountAmountPerUnit;
  const displayValue = isFocused
    ? rawDraft
    : currentNumeric === 0
      ? ""
      : String(currentNumeric);

  const handleModeChange = (nextMode: DiscountMode) => {
    setMode(nextMode);
    const nextVal = nextMode === "pct" ? discountPct : discountAmountPerUnit;
    setRawDraft(nextVal === 0 ? "" : String(nextVal));
  };

  const handleInputChange = (val: string) => {
    if (val !== "" && !/^\d*\.?\d*$/.test(val)) return;
    setRawDraft(val);
    const parsed = val === "" || val === "." ? 0 : Number(val);
    if (mode === "pct") {
      const clamped = Number.isFinite(parsed)
        ? Math.max(0, Math.min(100, parsed))
        : 0;
      onChangeDiscountPct(clamped);
    } else {
      onChangeDiscountPct(calculateDiscountPctFromAmount(listPrice, parsed));
    }
  };

  return (
    <div className="space-y-1">
      <div
        className={`inline-flex items-center h-8 rounded-lg border bg-white overflow-hidden transition-colors shadow-2xs ${
          isBelowFloor
            ? "border-rose-400 ring-1 ring-rose-200"
            : `border-slate-200 ${focusBorderClass}`
        }`}
      >
        <div className="relative flex items-center h-full bg-slate-50 border-r border-slate-200">
          <select
            aria-label="Discount type"
            value={mode}
            onChange={(e) => handleModeChange(e.target.value as DiscountMode)}
            className={`appearance-none h-full pl-2.5 pr-6 text-xs font-bold bg-transparent outline-none cursor-pointer ${
              isBelowFloor ? "text-rose-700" : "text-slate-700"
            }`}
          >
            <option value="pct">%</option>
            <option value="amt">₹</option>
          </select>
          <ChevronDown className="w-3 h-3 text-slate-400 pointer-events-none absolute right-1.5" />
        </div>
        <input
          type="text"
          inputMode="decimal"
          placeholder="0"
          aria-label={mode === "pct" ? "Discount percent" : "Discount amount"}
          value={displayValue}
          onFocus={() => {
            setIsFocused(true);
            setRawDraft(currentNumeric === 0 ? "" : String(currentNumeric));
          }}
          onBlur={() => {
            setIsFocused(false);
            setRawDraft("");
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          className={`w-[72px] h-full px-2.5 text-xs font-bold tabular-nums text-right bg-white outline-none placeholder:text-slate-300 ${
            isBelowFloor ? "text-rose-700" : "text-slate-900"
          }`}
        />
      </div>
      <div className="text-[10.5px] text-slate-400 font-medium tabular-nums">
        {mode === "pct" ? (
          <>
            Max {maxAllowedDiscountPct}%
            {discountAmountPerUnit > 0 && (
              <span className="ml-1 text-slate-500">
                (−₹{discountAmountPerUnit.toLocaleString("en-IN")})
              </span>
            )}
          </>
        ) : (
          <>
            Max ₹{maxAllowedAmount.toLocaleString("en-IN")}
            {discountPct > 0 && (
              <span className="ml-1 text-slate-500">({discountPct}%)</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
