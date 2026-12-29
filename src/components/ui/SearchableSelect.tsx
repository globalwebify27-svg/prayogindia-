"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Search, Check, X, Plus, Loader2 } from "lucide-react";

interface SearchableSelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onCreate?: (name: string) => Promise<void> | void;
  createLabel?: (name: string) => string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  value,
  options,
  onChange,
  onCreate,
  createLabel,
  placeholder = "Select an option",
  searchPlaceholder = "Search...",
  emptyText = "No matches found",
  disabled = false,
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const trimmedQuery = query.trim();
  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, trimmedQuery]);

  const exactMatchExists = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return true;
    return options.some((opt) => opt.trim().toLowerCase() === q);
  }, [options, trimmedQuery]);

  const handleCreateClick = async () => {
    if (!onCreate || creating) return;
    setCreating(true);
    try {
      await onCreate(trimmedQuery);
      setQuery("");
      setOpen(false);
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      cancelAnimationFrame(raf);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 bg-white border rounded-xl px-3.5 py-2.5 text-sm text-left transition-all shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? "border-blue-500 ring-3 ring-blue-500/10 text-slate-900"
            : "border-slate-200 hover:border-slate-300 text-slate-900"
        }`}
      >
        <span className={`truncate ${value ? "text-slate-900" : "text-slate-400"}`}>
          {value || placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-blue-600" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 overflow-hidden animate-in fade-in duration-100"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 focus:border-blue-500 focus:outline-none rounded-lg text-xs text-slate-900 placeholder:text-slate-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-slate-400">
                {emptyText}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt === value;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 text-blue-700 font-semibold"
                        : "text-slate-700 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600" />}
                  </button>
                );
              })
            )}
          </div>

          {onCreate && (!trimmedQuery || !exactMatchExists) && (
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateClick()}
              className="w-full px-3 py-2.5 border-t border-slate-100 bg-blue-50/60 hover:bg-blue-50 text-[#2563EB] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Plus className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {trimmedQuery
                  ? createLabel
                    ? createLabel(trimmedQuery)
                    : `Create "${trimmedQuery}"`
                  : placeholder
                    ? `Add new (${placeholder.replace(/^Select\s+/i, "")})`
                    : "Add new option"}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
