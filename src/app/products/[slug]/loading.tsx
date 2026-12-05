import React from "react";

export default function ProductDetailLoading() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] py-4 sm:py-6">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6">
        {/* Breadcrumb skeleton */}
        <div className="h-4 w-56 bg-slate-200/70 rounded animate-pulse" />

        {/* Main 2-column product skeleton */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
          {/* Gallery */}
          <div className="lg:col-span-5 space-y-3">
            <div className="aspect-square w-full bg-slate-100 rounded-xl animate-pulse" />
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-square bg-slate-100 rounded-lg animate-pulse"
                />
              ))}
            </div>
          </div>

          {/* Product Info */}
          <div className="lg:col-span-7 space-y-4">
            <div className="h-3.5 w-28 bg-slate-200/70 rounded animate-pulse" />
            <div className="h-7 w-3/4 bg-slate-200/80 rounded animate-pulse" />
            <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />

            <div className="pt-2 space-y-2">
              <div className="h-9 w-36 bg-slate-200/80 rounded animate-pulse" />
              <div className="h-3.5 w-48 bg-slate-100 rounded animate-pulse" />
            </div>

            <div className="pt-4 space-y-2.5">
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-5/6 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-2/3 bg-slate-100 rounded animate-pulse" />
            </div>

            <div className="pt-4 flex gap-3">
              <div className="h-11 w-40 bg-slate-200/80 rounded-xl animate-pulse" />
              <div className="h-11 w-40 bg-blue-100 rounded-xl animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
