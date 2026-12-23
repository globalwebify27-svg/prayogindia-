"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import Image from "next/image";
import { Search, Plus, Minus, ShoppingCart, Package, Lock, X, ArrowLeft, Menu, UserCircle2, TrendingUp, ChevronRight } from "lucide-react";
import { PrayogLogo } from "@/components/PrayogLogo";
import { STORES, StoreId } from "@/data/storeConfig";
import { type Product } from "@/data/mockData";

export interface KioskCartItem {
  product: Product;
  quantity: number;
}

export type KioskView = "browse" | "cart" | "checkout" | "success";

// ─────────────────────────────────────────────────────
// Banner Carousel Slide Variants (Matches Website)
// ─────────────────────────────────────────────────────
export const heroSlideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? "100%" : "-100%",
    opacity: 0.85,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? "-100%" : "100%",
    opacity: 0.85,
  }),
};

// ─────────────────────────────────────────────────────
// Kiosk Header
// ─────────────────────────────────────────────────────
export function KioskHeader({
  store,
  view,
  search,
  setSearch,
  products,
  onSelectProduct,
  onBack,
  onLock,
  onOpenMobileMenu,
  staffName,
  onOpenProfile,
}: {
  store: (typeof STORES)[StoreId];
  view: KioskView;
  search?: string;
  setSearch?: (v: string) => void;
  products?: Product[];
  onSelectProduct?: (p: Product) => void;
  onBack: () => void;
  onLock?: () => void;
  onOpenMobileMenu?: () => void;
  staffName?: string;
  onOpenProfile?: () => void;
}) {
  const storeData = store;
  const isSuccess = view === "success";
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const searchSuggestions = useMemo(() => {
    const q = (search || "").trim().toLowerCase();
    if (!q || !products?.length) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q)),
      )
      .slice(0, 6);
  }, [search, products]);

  const popularTags = ["Arduino", "ESP32", "Motor", "Sensor", "Drone", "Servo"];

  if (view === "browse") {
    return (
      <header className="shrink-0 bg-gradient-to-r from-[#031536] via-[#071F4D] to-[#0A2558] border-b border-blue-950/60 px-2.5 sm:px-6 py-2 sm:py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-6 z-30 shadow-md">
        {/* Left: Hamburger (mobile) + Prayog Logo & Tagline */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 order-1 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open store categories menu"
              className="lg:hidden p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-white transition cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <div className="scale-[0.82] min-[375px]:scale-95 sm:scale-100 origin-left shrink-0">
            <PrayogLogo dark size="sm" />
          </div>
          <span className="hidden xl:inline-block h-5 w-px bg-blue-500/30 ml-1" />
          <span className="hidden xl:inline-block text-xs text-blue-200/80 font-medium">
            Build Your Next Big Idea.
          </span>
        </div>

        {/* Center: Search input with live suggestions dropdown */}
        <div
          ref={searchWrapRef}
          className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-xl mx-0 sm:mx-4 relative"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search || ""}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearchFocused(false);
              }}
              onChange={(e) => {
                setSearch?.(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search products by name or SKU..."
              className="w-full bg-white text-slate-900 placeholder:text-slate-400 border border-transparent focus:border-blue-400 rounded-xl sm:rounded-2xl pl-9 sm:pl-10 pr-8 py-1.5 sm:py-2 text-xs sm:text-sm font-medium focus:outline-none shadow-sm transition"
            />
            {search && setSearch && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setSearchFocused(true);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            )}
          </div>

          {/* Live Suggestions Dropdown (matching app search UX) */}
          {searchFocused && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-50">
              {!(search || "").trim() ? (
                <div className="p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                    <span>Popular Store Searches</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {popularTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setSearch?.(tag);
                          setSearchFocused(true);
                        }}
                        className="px-3 py-1 rounded-full bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 hover:text-blue-700 transition cursor-pointer"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              ) : searchSuggestions.length === 0 ? (
                <div className="p-4 text-center text-xs font-medium text-slate-500">
                  No matching products found for &ldquo;{search}&rdquo;
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {searchSuggestions.map((item) => {
                    const qty = typeof item.stock === "number" ? item.stock : 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          if (onSelectProduct) {
                            onSelectProduct(item);
                          } else {
                            setSearch?.(item.name);
                          }
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 transition text-left cursor-pointer"
                      >
                        <div className="relative w-10 h-10 rounded-lg bg-slate-100 border border-slate-200/80 overflow-hidden shrink-0 flex items-center justify-center">
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt={item.name}
                              fill
                              sizes="40px"
                              className="object-cover"
                            />
                          ) : (
                            <Package className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {item.name}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="font-extrabold text-blue-600">
                              ₹{item.price.toLocaleString("en-IN")}
                            </span>
                            {item.sku && (
                              <span className="text-slate-400">
                                SKU: {item.sku}
                              </span>
                            )}
                            <span
                              className={`font-bold ${
                                qty > 0 ? "text-emerald-600" : "text-rose-500"
                              }`}
                            >
                              {qty > 0 ? "In Stock" : "Out of Stock"}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Store Mode Status Badge + Device Lock */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 order-2 sm:order-3">
          <div className="bg-[#0B254E] border border-blue-800/50 rounded-lg sm:rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-xs">
            <span className="text-white font-bold text-[10px] sm:text-xs truncate max-w-[64px] min-[375px]:max-w-[90px] sm:max-w-none">
              {storeData.shortName}
            </span>
            <span className="text-blue-300 text-xs hidden sm:inline">·</span>
            <span className="text-blue-200 text-xs font-semibold hidden sm:inline">Store Mode</span>
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          </div>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              title="Salesman Profile & Sales History"
              className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-blue-100 hover:text-white transition shadow-xs cursor-pointer flex items-center gap-1.5 shrink-0 text-[10px] sm:text-xs font-bold"
            >
              <UserCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FFC20E] shrink-0" />
              <span className="hidden md:inline max-w-[110px] truncate">
                {staffName || "Profile"}
              </span>
            </button>
          )}

          {onLock && (
            <button
              onClick={onLock}
              title="Lock Kiosk Device (Manager Login Required)"
              className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-blue-200 hover:text-white transition shadow-xs cursor-pointer shrink-0"
            >
              <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="shrink-0 bg-gradient-to-r from-[#031536] via-[#071F4D] to-[#0A2558] border-b border-blue-950/60 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 z-30 shadow-md">
      <div className="flex items-center gap-3 min-w-0">
        {(view === "cart" || view === "checkout") && (
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-white transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}
        <PrayogLogo dark size="sm" />
        <span className="hidden sm:inline-block h-4 w-px bg-blue-500/30" />
        <span className="text-xs text-blue-200 font-bold truncate">
          {view === "cart"
            ? "Review In-Store Cart"
            : view === "checkout"
            ? "Express Counter Checkout"
            : "Order Placed"}
        </span>
      </div>

      <div className="flex items-center gap-2">
        {isSuccess && (
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Ready for Counter Pickup</span>
          </div>
        )}

        {onOpenProfile && (
          <button
            type="button"
            onClick={onOpenProfile}
            title="Salesman Profile & Sales History"
            className="px-3 py-1.5 rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-blue-100 hover:text-white transition cursor-pointer flex items-center gap-1.5 shrink-0 text-xs font-bold"
          >
            <UserCircle2 className="w-4 h-4 text-[#FFC20E] shrink-0" />
            <span className="hidden sm:inline max-w-[120px] truncate">
              {staffName || "Profile"}
            </span>
          </button>
        )}

        {onLock && (
          <button
            onClick={onLock}
            title="Lock Kiosk Device"
            className="p-2 rounded-xl bg-[#0B254E] border border-blue-800/50 hover:bg-blue-900/60 text-blue-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <Lock className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}

// ─────────────────────────────────────────────────────
// Mockup Matching Product Card
// ─────────────────────────────────────────────────────
export function ProductCard({
  product,
  quantity,
  availableStock,
  onAdd,
  onRemove,
  onOpenDetail,
}: {
  product: Product;
  quantity: number;
  availableStock: number;
  storeName?: string;
  accentColor?: string;
  onAdd: () => void;
  onRemove: () => void;
  onBuyNow?: () => void;
  onOpenDetail: () => void;
}) {
  const isInStock = availableStock > 0;
  const isLimited = availableStock > 0 && availableStock <= 5;
  const discountPercent =
    product.mrp && product.mrp > product.price
      ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
      : 0;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 hover:border-blue-400 hover:shadow-xl transition-all duration-200 flex flex-col overflow-hidden relative group h-full">
      {/* Product Image Area - Full Width Edge-to-Edge */}
      <div
        onClick={onOpenDetail}
        className="relative w-full aspect-[4/3] bg-slate-50 overflow-hidden cursor-pointer select-none"
      >
        {/* Floating Top Badges (SKU & Stock Status) */}
        <div className="absolute top-2.5 inset-x-2.5 z-10 flex items-center justify-between pointer-events-none gap-1.5">
          {product.sku ? (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/90 backdrop-blur-xs text-slate-700 shadow-xs border border-white/60 truncate max-w-[110px]">
              {product.sku}
            </span>
          ) : (
            <span />
          )}

          {!isInStock ? (
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-rose-500/95 text-white shadow-xs backdrop-blur-xs border border-rose-400/30 shrink-0">
              Out of Stock
            </span>
          ) : isLimited ? (
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/95 text-white shadow-xs backdrop-blur-xs border border-amber-400/30 shrink-0">
              Limited Stock
            </span>
          ) : (
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-600/95 text-white shadow-xs backdrop-blur-xs border border-emerald-400/30 shrink-0">
              In Stock
            </span>
          )}
        </div>

        {/* Discount Badge on Bottom-Left if applicable */}
        {discountPercent > 5 && (
          <div className="absolute bottom-2 left-2 z-10 px-2 py-0.5 rounded-md bg-rose-600 text-white font-black text-[10px] shadow-xs tracking-tight pointer-events-none">
            {discountPercent}% OFF
          </div>
        )}

        {/* Product Image / Placeholder */}
        {product.image &&
        typeof product.image === "string" &&
        product.image.trim().length > 0 &&
        !product.image.includes("photo-1553406830-ef2513450d76") ? (
          <Image
            src={product.image}
            alt={typeof product.name === "string" ? product.name : "Product"}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 gap-1.5 bg-slate-100/70">
            <Package className="w-9 h-9 stroke-[1.5] text-slate-300" />
            <span className="text-[11px] font-semibold text-slate-400">No Image</span>
          </div>
        )}
      </div>

      {/* Body Content */}
      <div className="p-3.5 flex flex-col flex-1 justify-between">
        <div>
          {/* Product Title */}
          <h3
            onClick={onOpenDetail}
            title={product.name}
            className="text-xs sm:text-sm font-bold text-slate-800 line-clamp-2 leading-snug cursor-pointer hover:text-[#0070F3] transition-colors min-h-[2.5rem]"
          >
            {product.name}
          </h3>

          {/* Price row */}
          <div className="flex items-baseline gap-2 mt-2 mb-3">
            <span className="text-base sm:text-lg font-black text-[#0070F3]">
              ₹{product.price.toLocaleString()}
            </span>
            {product.mrp && product.mrp > product.price && (
              <span className="text-xs text-slate-400 line-through font-medium">
                ₹{product.mrp.toLocaleString()}
              </span>
            )}
          </div>
        </div>

        {/* Action Button */}
        <div className="mt-auto">
          {!isInStock ? (
            <button
              disabled
              className="w-full py-2.5 rounded-xl font-bold text-xs bg-slate-100 text-slate-400 cursor-not-allowed text-center"
            >
              Out of Stock
            </button>
          ) : quantity === 0 ? (
            <button
              onClick={onAdd}
              className="w-full py-2.5 rounded-xl font-bold text-xs bg-[#EBF5FF] hover:bg-[#D8ECFF] text-[#0070F3] flex items-center justify-center gap-1.5 transition-colors active:scale-98 cursor-pointer shadow-2xs"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Add to Cart</span>
            </button>
          ) : (
            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-xl px-2 py-1">
              <button
                onClick={onRemove}
                className="w-7 h-7 rounded-lg bg-white text-slate-700 hover:bg-slate-100 flex items-center justify-center font-bold text-sm shadow-xs cursor-pointer transition active:scale-95"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-extrabold text-sm text-[#0070F3]">
                {quantity}
              </span>
              <button
                onClick={onAdd}
                disabled={quantity >= availableStock}
                className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-sm shadow-xs transition active:scale-95 ${
                  quantity >= availableStock
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                    : "bg-[#0070F3] text-white hover:bg-blue-600 cursor-pointer"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Main Kiosk Page
// ─────────────────────────────────────────────────────