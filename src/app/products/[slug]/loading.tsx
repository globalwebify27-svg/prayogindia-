import React from "react";

export default function ProductDetailLoading() {
  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-4 space-y-4 sm:space-y-5 pb-36 sm:pb-10 bg-white">
      {/* ── Breadcrumb Skeleton (Matches CategoryBreadcrumb) ── */}
      <div className="flex flex-wrap items-center gap-2 py-1">
        <div className="h-3.5 w-12 bg-slate-200/70 rounded animate-pulse" />
        <div className="h-3 w-2 bg-slate-200/50 rounded animate-pulse" />
        <div className="h-3.5 w-16 bg-slate-200/70 rounded animate-pulse" />
        <div className="h-3 w-2 bg-slate-200/50 rounded animate-pulse" />
        <div className="h-3.5 w-24 bg-slate-200/70 rounded animate-pulse" />
        <div className="h-3 w-2 bg-slate-200/50 rounded animate-pulse" />
        <div className="h-3.5 w-44 bg-slate-200/80 rounded animate-pulse" />
      </div>

      {/* ── 2-Column Top Section (Matches ProductDetailView pixel-for-pixel) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* Left — Bordered Gallery Card + Check Estimated Delivery Card */}
        <div className="lg:col-span-5 flex flex-col gap-3.5">
          {/* Gallery Card */}
          <div className="rounded-none sm:rounded-2xl bg-white sm:border sm:border-slate-200/90 sm:p-4 sm:pb-5 flex flex-col gap-3">
            <div className="relative aspect-[4/3] sm:max-h-[380px] w-full bg-slate-100/70 rounded-xl animate-pulse overflow-hidden">
              <div className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 border border-slate-200/70" />
            </div>
            {/* Centered thumbnails */}
            <div className="flex items-center justify-center gap-2.5 pt-0.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="w-14 h-14 sm:w-16 sm:h-16 bg-slate-100 rounded-xl border border-slate-200/80 animate-pulse"
                />
              ))}
            </div>
          </div>

          {/* Check estimated delivery card skeleton */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded-full bg-rose-100 animate-pulse" />
              <div className="h-4 w-40 bg-slate-200/75 rounded animate-pulse" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-10 flex-1 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-10 w-20 bg-slate-200/85 rounded-lg animate-pulse" />
            </div>
          </div>
        </div>

        {/* Right — Product Information Skeleton */}
        <div className="lg:col-span-7 flex flex-col justify-start space-y-3 sm:space-y-4">
          {/* Title */}
          <div className="space-y-2 pt-0.5">
            <div className="h-6 sm:h-7 w-4/5 bg-slate-200/80 rounded-lg animate-pulse" />
            <div className="h-6 sm:h-7 w-2/5 bg-slate-200/70 rounded-lg animate-pulse" />
          </div>

          {/* SKU • Stars • Reviews • Specs row */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="h-3.5 w-24 bg-slate-200/70 rounded animate-pulse" />
            <div className="h-3.5 w-32 bg-amber-100/80 rounded animate-pulse" />
            <div className="h-3.5 w-36 bg-slate-100 rounded animate-pulse" />
          </div>

          {/* Pricing Block */}
          <div className="pt-2 pb-1 space-y-2">
            <div className="h-8 sm:h-9 w-28 bg-slate-200/85 rounded-lg animate-pulse" />
            <div className="flex items-center gap-2">
              <div className="h-4 w-12 bg-slate-100 rounded animate-pulse" />
              <div className="h-5 w-16 bg-blue-100/80 rounded-md animate-pulse" />
            </div>
            <div className="h-3 w-40 bg-slate-100 rounded animate-pulse" />
          </div>

          {/* Availability */}
          <div className="flex items-center gap-2 pt-0.5">
            <div className="h-4 w-20 bg-slate-200/70 rounded animate-pulse" />
            <div className="h-5 w-24 bg-emerald-50 border border-emerald-100 rounded-full animate-pulse" />
          </div>

          {/* Short Description numbered lines */}
          <div className="space-y-2 pt-1">
            <div className="h-3.5 w-3/4 bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-2/3 bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-3/5 bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-1/2 bg-slate-100 rounded animate-pulse" />
          </div>

          {/* Desktop CTA Row: Add to Cart + Buy Now + Wishlist | Share */}
          <div className="hidden sm:flex items-center gap-3 pt-2">
            <div className="h-11 w-[140px] bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-11 w-[130px] bg-blue-100 rounded-xl animate-pulse" />
            <div className="flex items-center gap-3.5 ml-1.5">
              <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-px bg-slate-200" />
              <div className="h-4 w-16 bg-slate-100 rounded animate-pulse" />
            </div>
          </div>

          {/* 4 Trust Badges Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-9 rounded-lg bg-slate-100/80 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
