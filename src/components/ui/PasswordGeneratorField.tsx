"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Sparkles } from "lucide-react";

export function generateStrongPassword(length = 12): string {
  const charset =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(length);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, (n) => charset[n % charset.length]).join("");
  }
  return "PrgStore#2026";
}

export function PasswordGeneratorField({
  value,
  onChange,
  placeholder = "Minimum 8-character password (hashed safely)",
  required = false,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <div className="relative flex-1">
        <input
          required={required}
          type={visible ? "text" : "password"}
          minLength={8}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full border border-slate-200 bg-white rounded-xl p-2.5 pr-9 font-mono text-xs text-slate-900"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
          title={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          onChange(generateStrongPassword());
          setVisible(true);
        }}
        className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-900 font-bold text-[11px] text-slate-800 flex items-center gap-1 shrink-0 cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>Generate Strong</span>
      </button>
    </div>
  );
}
