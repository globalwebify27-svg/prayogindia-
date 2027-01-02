import React from "react";
import { cn } from "@/lib/utils";

interface ProductCardSkeletonProps {
  className?: string;
}

export const ProductCardSkeleton: React.FC<ProductCardSkeletonProps> = ({
  className,
}) => {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 flex flex-col justify-between overflow-hidden h-full w-full min-h-[250px] sm:min-h-[290px]",
        className
      )}
    >
      {/* Image placeholder matching ProductCard aspect ratio */}
      <div className="relative aspect-[1/0.88] sm:aspect-square w-full border-b border-slate-100 prayog-shimmer" />

      {/* Content placeholder */}
      <div className="p-2.5 sm:p-3 flex flex-col gap-2 flex-1 justify-between">
        <div className="space-y-1.5">
          {/* Category / Brand pill */}
          <div className="h-2.5 w-16 rounded-full prayog-shimmer" />
          {/* Title lines */}
          <div className="h-3.5 w-full rounded-md prayog-shimmer" />
          <div className="h-3.5 w-3/4 rounded-md prayog-shimmer" />
          {/* Rating row */}
          <div className="h-2.5 w-20 rounded-full prayog-shimmer mt-1" />
        </div>

        <div className="space-y-2 pt-1">
          {/* Price row */}
          <div className="flex items-baseline gap-2">
            <div className="h-4 w-16 rounded-md prayog-shimmer" />
            <div className="h-3 w-12 rounded-md prayog-shimmer" />
          </div>
          {/* Action button row */}
          <div className="h-8 sm:h-9 w-full rounded-lg sm:rounded-xl prayog-shimmer" />
        </div>
      </div>
    </div>
  );
};
