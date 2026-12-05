import React from "react";
import Image from "next/image";
import { FilterX } from "lucide-react";

interface ProductEmptyStateProps {
  onClearFilters: () => void;
  title?: string;
  description?: string;
  buttonText?: string;
}

export const ProductEmptyState: React.FC<ProductEmptyStateProps> = ({
  onClearFilters,
  title,
  description = "We couldn't find any hardware matching your active filter choices or search query.",
  buttonText = "Clear All Filters",
}) => {
  return (
    <div className="py-8 px-4 text-center max-w-md mx-auto font-sans flex flex-col items-center">
      <div className="relative w-60 sm:w-68 aspect-[1024/682] mx-auto overflow-hidden">
        <Image
          src="/images/no-products-robot.jpg"
          alt="No Products Available"
          fill
          sizes="(max-width: 640px) 240px, 272px"
          className="object-contain mix-blend-multiply"
          priority
        />
      </div>

      <div className="space-y-1.5 mt-1">
        {title && (
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            {title}
          </h3>
        )}
        <p className="text-xs sm:text-sm text-slate-500 max-w-xs mx-auto leading-relaxed">
          {description}
        </p>
      </div>

      <button
        type="button"
        onClick={onClearFilters}
        className="mt-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
      >
        <FilterX className="w-4 h-4" />
        <span>{buttonText}</span>
      </button>
    </div>
  );
};

export default ProductEmptyState;
