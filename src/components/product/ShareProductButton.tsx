"use client";

import React from "react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { Product } from "@/data/mockData";

export interface ProductShareOptions {
  product: Product;
  price?: number;
  mrp?: number;
  sku?: string;
  discountPercentage?: number;
}

/**
 * Opens WhatsApp directly with formatted product details and product URL.
 * Shared across ProductInformation (PDP) and ProductCard (DRY).
 */
export function openProductWhatsAppShare({
  product,
  price,
  mrp,
  sku,
  discountPercentage = 0,
}: ProductShareOptions): void {
  const effectivePrice = price ?? product.price;
  const effectiveMrp = mrp ?? product.mrp;
  const effectiveSku = sku || product.sku;
  const slugOrId = product.slug || product.id;

  const productUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/products/${slugOrId}`
      : `https://prayogindia-six.vercel.app/products/${slugOrId}`;

  const effectiveDiscount =
    discountPercentage > 0
      ? discountPercentage
      : effectiveMrp && effectiveMrp > effectivePrice
      ? Math.round(((effectiveMrp - effectivePrice) / effectiveMrp) * 100)
      : 0;

  const priceLine =
    effectiveMrp && effectiveMrp > effectivePrice && effectiveDiscount > 0
      ? `Price: ₹${effectivePrice.toLocaleString("en-IN")} (MRP ₹${effectiveMrp.toLocaleString("en-IN")} • ${effectiveDiscount}% OFF)`
      : `Price: ₹${effectivePrice.toLocaleString("en-IN")} (Incl. GST)`;

  const shortLines = Array.isArray(product.shortDescription)
    ? product.shortDescription.map((l) => l.trim()).filter(Boolean)
    : [];

  let summaryLines: string[] = [];
  if (shortLines.length > 0) {
    summaryLines = shortLines.slice(0, 5).map((l, i) => `${i + 1}. ${l}`);
  } else {
    const cleanDesc = (product.description || "").trim();
    if (cleanDesc) {
      summaryLines = [
        cleanDesc.length > 220
          ? `${cleanDesc.slice(0, 217).trim()}...`
          : cleanDesc,
      ];
    }
  }

  const lines = [
    `*${product.name}*`,
    `SKU: ${effectiveSku}`,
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
}

interface ShareProductButtonProps extends ProductShareOptions {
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
  return (
    <button
      type="button"
      onClick={() =>
        openProductWhatsAppShare({ product, price, mrp, sku, discountPercentage })
      }
      className={`inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#25D366] transition-colors cursor-pointer select-none ${className}`}
      title="Share on WhatsApp"
      aria-label="Share on WhatsApp"
    >
      <WhatsAppIcon className="w-4 h-4 text-[#25D366] shrink-0" />
      <span className="uppercase tracking-wider">Share</span>
    </button>
  );
};
