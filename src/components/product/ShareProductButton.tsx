"use client";

import React, { useMemo } from "react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { Product } from "@/data/mockData";

interface ShareProductButtonProps {
  product: Product;
  price: number;
  mrp?: number;
  sku: string;
  discountPercentage?: number;
  className?: string;
}

export const ShareProductButton: React.FC<ShareProductButtonProps> = ({
  product,
  price,
  mrp,
  sku,
  discountPercentage = 0,
  className = "",
}) => {
  const summaryLines = useMemo(() => {
    const shortLines = Array.isArray(product.shortDescription)
      ? product.shortDescription.map((l) => l.trim()).filter(Boolean)
      : [];
    if (shortLines.length > 0) {
      return shortLines.slice(0, 5).map((l, i) => `${i + 1}. ${l}`);
    }
    const cleanDesc = (product.description || "").trim();
    if (!cleanDesc) return [];
    const truncated =
      cleanDesc.length > 220 ? `${cleanDesc.slice(0, 217).trim()}...` : cleanDesc;
    return [truncated];
  }, [product.shortDescription, product.description]);

  const handleWhatsAppShare = () => {
    const productUrl =
      typeof window !== "undefined"
        ? window.location.href
        : `https://prayogindia-six.vercel.app/products/${product.slug || product.id}`;

    const priceLine =
      mrp && mrp > price && discountPercentage > 0
        ? `Price: ₹${price.toLocaleString("en-IN")} (MRP ₹${mrp.toLocaleString("en-IN")} • ${discountPercentage}% OFF)`
        : `Price: ₹${price.toLocaleString("en-IN")} (Incl. GST)`;

    const lines = [
      `*${product.name}*`,
      `SKU: ${sku}`,
      priceLine,
      product.inStock ? "Availability: In Stock" : "Availability: Restocking Soon",
    ];

    if (summaryLines.length > 0) {
      lines.push("", "*Highlights:*", ...summaryLines);
    }

    lines.push("", `View Product: ${productUrl}`);

    window.open(
      `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <button
      type="button"
      onClick={handleWhatsAppShare}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#25D366] transition-colors cursor-pointer select-none ${className}`}
      title="Share on WhatsApp"
      aria-label="Share on WhatsApp"
    >
      <WhatsAppIcon className="w-4 h-4 text-[#25D366] shrink-0" />
      <span className="uppercase tracking-wider">Share</span>
    </button>
  );
};
