"use client";

import React from "react";
import { Loader2, ArrowRight, ChevronRight, Search } from "lucide-react";
import { SearchSuggestionItem } from "@/hooks/useSearchSuggestions";

interface SearchSuggestionsDropdownProps {
  isOpen: boolean;
  query: string;
  suggestions: SearchSuggestionItem[];
  isLoading: boolean;
  selectedIndex?: number;
  onSelectProduct: (product: SearchSuggestionItem) => void;
  onViewAll: () => void;
  onSelectKeyword?: (keyword: string) => void;
  className?: string;
}

const QUICK_DISCOVERY = ["Arduino", "Raspberry Pi", "ESP32", "Drone Motor", "Flight Controller", "LiDAR"];

function highlightMatch(text: string, query: string): React.ReactNode {
  const clean = query.trim();
  if (!clean) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "ig");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === clean.toLowerCase() ? (
      <mark
        key={i}
        className="bg-blue-50 text-[#1D4ED8] font-bold rounded px-0.5"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

export const SearchSuggestionsDropdown: React.FC<SearchSuggestionsDropdownProps> = ({
  isOpen,
  query,
  suggestions,
  isLoading,
  selectedIndex = -1,
  onSelectProduct,
  onViewAll,
  onSelectKeyword,
  className = "",
}) => {
  if (!isOpen || !query.trim()) return null;

  return (
    <div
      className={`absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl shadow-slate-900/10 border border-slate-200/80 ring-1 ring-slate-900/5 z-50 animate-in fade-in slide-in-from-top-1 duration-150 overflow-hidden ${className}`}
      role="listbox"
      aria-label="Search suggestions"
    >
      {/* Header bar */}
      <div className="px-4 py-2.5 flex items-center justify-between border-b border-slate-100 bg-slate-50/60">
        <span className="text-[11px] font-semibold text-slate-500">
          Products
        </span>
        {isLoading ? (
          <span className="flex items-center gap-1.5 text-[11px] text-[#2563EB] font-medium">
            <Loader2 className="w-3 h-3 animate-spin" />
            Searching...
          </span>
        ) : (
          <span className="text-[11px] font-medium text-slate-400">
            {suggestions.length} {suggestions.length === 1 ? "result" : "results"}
          </span>
        )}
      </div>

      {/* Body List */}
      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 overscroll-contain">
        {isLoading && suggestions.length === 0 ? (
          <div className="py-7 px-4 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#2563EB] mb-2" />
            <p className="text-xs font-medium text-slate-600">
              Searching products...
            </p>
          </div>
        ) : suggestions.length === 0 ? (
          <div className="py-7 px-4 text-center">
            <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2.5 text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <p className="text-xs font-semibold text-slate-800">
              No results for &ldquo;<span className="text-[#2563EB]">{query}</span>&rdquo;
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Check spelling or try a popular search:
            </p>
            {onSelectKeyword && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3">
                {QUICK_DISCOVERY.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => onSelectKeyword(kw)}
                    className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-blue-50 hover:text-[#2563EB] text-slate-700 rounded-full transition-colors cursor-pointer"
                  >
                    {kw}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          suggestions.map((product, idx) => {
            const isSelected = selectedIndex === idx;
            const discountPct =
              product.mrp && product.mrp > product.price
                ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
                : 0;

            return (
              <div
                key={product.id}
                role="option"
                aria-selected={isSelected}
                onClick={() => onSelectProduct(product)}
                className={`group px-4 py-3 flex items-center gap-3.5 cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-blue-50/70"
                    : "hover:bg-slate-50/90"
                }`}
              >
                {/* Product Thumbnail */}
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200/80 shrink-0 overflow-hidden flex items-center justify-center shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-contain p-1"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/placeholder-product.png";
                    }}
                  />
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <h4 className="text-[13px] font-semibold text-slate-900 truncate leading-snug group-hover:text-[#2563EB] transition-colors">
                    {highlightMatch(product.name, query)}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 flex-wrap">
                    <span className="truncate max-w-[160px] font-medium text-slate-600">
                      {product.category}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-[10.5px] text-slate-400">
                      {product.sku}
                    </span>
                    <span className="text-slate-300">·</span>
                    {product.inStock ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        In stock
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        Pre-order
                      </span>
                    )}
                  </div>
                </div>

                {/* Price + Hover Arrow */}
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <span className="text-[13px] font-bold text-slate-900 block leading-tight">
                      ₹{product.price.toLocaleString("en-IN")}
                    </span>
                    {discountPct > 0 && product.mrp && (
                      <div className="flex items-center justify-end gap-1.5 mt-0.5">
                        <span className="text-[10.5px] text-slate-400 line-through">
                          ₹{product.mrp.toLocaleString("en-IN")}
                        </span>
                        <span className="text-[10px] font-semibold text-emerald-600">
                          {discountPct}% off
                        </span>
                      </div>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2563EB] group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer link to view full search results */}
      {suggestions.length > 0 && (
        <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
          <div className="hidden sm:flex items-center gap-3 text-[10.5px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[9.5px] font-mono text-slate-500 shadow-2xs">↑↓</kbd>
              navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[9.5px] font-mono text-slate-500 shadow-2xs">Enter</kbd>
              search all
            </span>
          </div>
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] flex items-center gap-1 cursor-pointer transition-colors ml-auto"
          >
            <span>View all results</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
