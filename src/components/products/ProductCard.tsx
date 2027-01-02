"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { getOptimizedImageUrl } from "@/lib/cloudinaryUrl";
import {
  Heart,
  Check,
  Maximize2,
  Plus,
  Minus,
} from "lucide-react";
import { StarRating } from "@/components/ui/StarRating";
import { QuantityInput } from "@/components/ui/QuantityInput";
import { Product, getProductStock } from "@/data/mockData";
import { useCartStore, useWishlistStore, useUIStore } from "@/store";
import { haptic } from "@/utils/haptics";
import { triggerFlyToCart } from "@/utils/flyToCart";
import { AddToCartIcon } from "@/components/icons/AddToCartIcon";
import {
  PRODUCT_BTN_ADD_TO_CART,
  PRODUCT_BTN_ADDED,
  PRODUCT_BTN_WHATSAPP,
} from "./productButtonStyles";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { openProductWhatsAppShare } from "@/components/product/ShareProductButton";
import { recordProductView } from "@/utils/recentProducts";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: Product;
  onAddToCart?: (product: Product, variantId?: string) => void;
  onToggleWishlist?: (product: Product) => void;
  onQuickView?: (product: Product) => void;
  isWishlisted?: boolean;
  className?: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onAddToCart,
  onToggleWishlist,
  onQuickView,
  isWishlisted,
  className,
}) => {
  const addToCartStore = useCartStore((s) => s.addToCart);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const cartItem = useCartStore((s) =>
    s.cart.find((item) => item.product.id === product.id)
  );
  const cartQuantity = cartItem ? cartItem.quantity : 0;

  const toggleWishlistStore = useWishlistStore((s) => s.toggleWishlist);
  const isWishlistedInStore = useWishlistStore((s) =>
    s.wishlist.some((p) => p.id === product.id)
  );
  const showToast = useUIStore((s) => s.showToast);

  const [isAdded, setIsAdded] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [selectedVariantId] = useState<
    string | undefined
  >(product.variants?.[0]?.id);

  const activeVariant = product.variants?.find(
    (v) => v.id === selectedVariantId,
  );

  const displayPrice = Math.round(activeVariant?.price ?? product.price);
  const rawMrp = activeVariant?.mrp ?? product.mrp;
  const discountFromStr = product.discount
    ? product.discount.match(/(\d+)/)?.[1]
    : null;
  const parsedStrDiscount = discountFromStr ? parseInt(discountFromStr, 10) : 0;

  const displayMrp =
    typeof rawMrp === "number" && rawMrp > displayPrice
      ? Math.round(rawMrp)
      : parsedStrDiscount > 0 && parsedStrDiscount < 100
      ? Math.round(displayPrice / (1 - parsedStrDiscount / 100))
      : displayPrice;

  const discountAmount =
    displayMrp > displayPrice ? displayMrp - displayPrice : 0;
  const discountPercent =
    discountAmount > 0
      ? Math.round((discountAmount / displayMrp) * 100)
      : parsedStrDiscount > 0
      ? parsedStrDiscount
      : 0;
  const availableStock = getProductStock(product, activeVariant);
  const isInStock = (activeVariant ? activeVariant.inStock : product.inStock) && availableStock > 0;

  const itemIsWishlisted =
    typeof isWishlisted === "boolean" ? isWishlisted : isWishlistedInStore;

  const primaryImage = product.image;
  const secondaryImage =
    (product as Product & { secondaryImage?: string }).secondaryImage ||
    (product.images && product.images.length > 1 ? product.images[1] : null);
  const hasSecondary = !!secondaryImage && secondaryImage !== primaryImage;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    haptic?.medium?.();

    // Trigger professional parabolic arc flying animation into cart
    triggerFlyToCart(e.currentTarget as HTMLElement, product.image);

    if (onAddToCart) {
      onAddToCart(product, selectedVariantId);
    } else {
      addToCartStore(product, activeVariant);
    }
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    haptic?.selection?.();
    updateQuantity(product.id, -1, selectedVariantId);
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    haptic?.selection?.();
    const maxStock = getProductStock(product, activeVariant);
    if (cartQuantity >= maxStock) {
      showToast({
        title: `Only ${maxStock} units available in stock`,
        type: "info",
        iconType: "stock-limit",
      });
      return;
    }
    // Trigger arc flying animation into cart
    triggerFlyToCart(e.currentTarget as HTMLElement, product.image);
    updateQuantity(product.id, 1, selectedVariantId);
    showToast({
      type: "success",
      title: "Product added to cart!",
      message: product.name,
      product,
      iconType: "cart-add",
      duration: 2000,
    });
  };

  const handleToggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    haptic?.selection?.();

    if (onToggleWishlist) {
      onToggleWishlist(product);
    } else {
      toggleWishlistStore(product);
    }
  };

  const handleQuickView = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    haptic?.light?.();

    if (onQuickView) {
      onQuickView(product);
    }
  };


  return (
    <div
      id={`product-card-${product.id}`}
      className={cn(
        "group bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 flex flex-col justify-between hover:border-[#2563EB] hover:shadow-lg transition-all duration-300 relative overflow-hidden font-sans h-full w-full min-h-[250px] sm:min-h-[290px]",
        className
      )}
    >
      {/* ── Top: Product Image with Smooth Hover Swap & Floating Action Icons ── */}
      <div className="relative aspect-[1/0.88] sm:aspect-square w-full flex items-center justify-center overflow-hidden bg-white border-b border-slate-100">
        {/* Discount Badge in Top-Left (if in stock & discount > 5%) */}
        {isInStock && discountPercent > 5 && (
          <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-20 bg-[#FF3B30] text-white text-[9px] sm:text-[10px] font-extrabold px-1 sm:px-1.5 py-0.5 rounded-sm sm:rounded-lg shadow-xs pointer-events-none">
            {discountPercent}%
          </div>
        )}

        {/* Out of Stock Badge in Top-Left */}
        {!isInStock && (
          <div className="absolute top-2 left-2 z-20 bg-[#F07171] text-white text-[10px] sm:text-[11px] font-bold px-2.5 sm:px-3 py-1 rounded-full shadow-xs whitespace-nowrap pointer-events-none">
            Out of Stock
          </div>
        )}

        {/* ── Right-Side Floating Action Icons (Smooth Slide-In on Card Hover) ── */}
        <div className="absolute top-2 right-2 z-30 flex flex-col gap-1.5 opacity-0 translate-x-2 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-hover:pointer-events-auto transition-all duration-300 ease-out">
          {/* 1. Quick View / Zoom */}
          <div className="relative group/quick flex items-center justify-end">
            <button
              type="button"
              onClick={handleQuickView}
              className="w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs border border-slate-200/90 shadow-sm flex items-center justify-center text-slate-700 hover:text-[#2563EB] hover:border-blue-300 hover:bg-blue-50/80 active:scale-90 transition-all cursor-pointer"
              aria-label="Quick View"
            >
              <Maximize2 className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>

            {/* Quick View Tooltip (Positioned to the left to prevent clipping) */}
            <div className="absolute right-full top-1/2 -translate-y-1/2 mr-2 pointer-events-none opacity-0 translate-x-1 group-hover/quick:opacity-100 group-hover/quick:translate-x-0 transition-all duration-150 z-50 flex items-center drop-shadow-md">
              <span className="bg-[#18181B] text-white text-[11px] font-medium px-2.5 py-1 rounded-md whitespace-nowrap select-none">
                Quick View
              </span>
              <div className="w-0 h-0 border-y-[4px] border-y-transparent border-l-[4px] border-l-[#18181B] shrink-0" />
            </div>
          </div>

          {/* 2. Wishlist Heart with Reference Tooltip */}
          <div className="relative group/wish flex items-center justify-end">
            <button
              type="button"
              onClick={handleToggleWishlist}
              className={`w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs border shadow-sm flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
                itemIsWishlisted
                  ? "border-red-300 text-red-500 bg-red-50"
                  : "border-slate-200/90 text-slate-700 hover:text-red-500 hover:border-red-200 hover:bg-red-50/50"
              }`}
              aria-label={itemIsWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            >
              <Heart
                className={`w-3.5 h-3.5 transition-colors ${
                  itemIsWishlisted ? "fill-red-500 text-red-500" : "stroke-[2.2]"
                }`}
              />
            </button>

            {/* Tooltip positioned to the left to prevent clipping by card overflow */}
            <div className="absolute right-full top-1/2 -translate-y-1/2 mr-2 pointer-events-none opacity-0 translate-x-1 group-hover/wish:opacity-100 group-hover/wish:translate-x-0 transition-all duration-150 z-50 flex items-center drop-shadow-md">
              <span className="bg-[#18181B] text-white text-[11px] font-medium px-2.5 py-1 rounded-md whitespace-nowrap select-none">
                {itemIsWishlisted ? "Remove from wishlist" : "Add to wishlist"}
              </span>
              <div className="w-0 h-0 border-y-[4px] border-y-transparent border-l-[4px] border-l-[#18181B] shrink-0" />
            </div>
          </div>

          {/* 3. Share on WhatsApp with Reference Tooltip */}
          <div className="relative group/share flex items-center justify-end">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                haptic.light();
                openProductWhatsAppShare({
                  product,
                  discountPercentage: discountPercent,
                });
              }}
              className="w-7 h-7 rounded-full bg-white/95 backdrop-blur-xs border border-slate-200/90 text-slate-700 hover:text-[#25D366] hover:border-emerald-200 hover:bg-emerald-50/60 shadow-sm flex items-center justify-center active:scale-90 transition-all cursor-pointer"
              aria-label="Share on WhatsApp"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
            </button>

            <div className="absolute right-full top-1/2 -translate-y-1/2 mr-2 pointer-events-none opacity-0 translate-x-1 group-hover/share:opacity-100 group-hover/share:translate-x-0 transition-all duration-150 z-50 flex items-center drop-shadow-md">
              <span className="bg-[#18181B] text-white text-[11px] font-medium px-2.5 py-1 rounded-md whitespace-nowrap select-none">
                Share on WhatsApp
              </span>
              <div className="w-0 h-0 border-y-[4px] border-y-transparent border-l-[4px] border-l-[#18181B] shrink-0" />
            </div>
          </div>
        </div>

        {/* ── Mobile Touch-Friendly Wishlist Button (Always visible on mobile) ── */}
        <button
          type="button"
          onClick={handleToggleWishlist}
          className="sm:hidden absolute top-1.5 right-1.5 z-20 w-6 h-6 rounded-full bg-white/95 backdrop-blur-xs border border-slate-200/90 shadow-xs flex items-center justify-center active:scale-90 transition-all cursor-pointer"
          aria-label={itemIsWishlisted ? "Remove from wishlist" : "Add to wishlist"}
        >
          <Heart
            className={`w-3 h-3 transition-colors ${
              itemIsWishlisted ? "fill-red-500 text-red-500" : "text-slate-500 stroke-[2.2]"
            }`}
          />
        </button>

        {/* ── Product Images (Smooth Cross-Fade on Hover) ── */}
        <Link
          href={`/products/${product.slug || product.id}`}
          onClick={() => recordProductView(product)}
          className="relative w-full h-full block cursor-pointer"
        >
          {/* Primary View */}
          <div
            className={`absolute inset-0 transition-opacity duration-500 ease-in-out ${
              hasSecondary
                ? "opacity-100 group-hover:opacity-0"
                : "opacity-100"
            }`}
          >
            {!imgLoaded && (
              <div className="absolute inset-0 prayog-shimmer" aria-hidden="true" />
            )}
            <Image
              src={getOptimizedImageUrl(primaryImage, {
                width: 350,
                quality: "auto",
              })}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 180px, 280px"
              onLoad={() => setImgLoaded(true)}
              className={cn(
                "object-cover group-hover:scale-105 transition-[transform,opacity] duration-500 ease-out",
                imgLoaded ? "opacity-100" : "opacity-0",
                !isInStock && imgLoaded && "opacity-70 grayscale-[25%]"
              )}
            />
          </div>

          {/* Secondary View (smoothly cross-fades in on hover) */}
          {hasSecondary && (
            <div className="absolute inset-0 transition-opacity duration-500 ease-in-out opacity-0 group-hover:opacity-100">
              <Image
                src={getOptimizedImageUrl(secondaryImage, {
                  width: 350,
                  quality: "auto",
                })}
                alt={`${product.name} alternate view`}
                fill
                sizes="(max-width: 640px) 180px, 280px"
                className={cn(
                "object-cover group-hover:scale-105 transition-transform duration-500 ease-out",
                !isInStock && "opacity-70 grayscale-[25%]"
              )}
              />
            </div>
          )}
        </Link>
      </div>

      {/* ── Card Content Container (Clean padding below flush edge-to-edge image) ── */}
      <div className="p-2 sm:p-2.5 flex-1 flex flex-col justify-between gap-1.5">
        {/* ── Card Body (Amazon / Myntra Style Grid Card Layout) ── */}
        <Link
          href={`/products/${product.slug || product.id}`}
          onClick={() => recordProductView(product)}
          className="space-y-1 block cursor-pointer"
        >
          {/* Brand or Category: Unified single-line slot */}
          <div className="text-[9px] sm:text-[10px] font-bold text-slate-400 tracking-wider uppercase truncate">
            {product.brand && product.brand.trim().toLowerCase() !== "prayog india"
              ? product.brand
              : (product.category || "")}
          </div>

          {/* Product Name: Strictly single line with ellipsis for long names */}
          <h3
            className="text-xs sm:text-sm font-semibold text-slate-800 truncate group-hover:text-[#2563EB] transition-colors leading-snug"
            title={product.name}
          >
            {product.name}
          </h3>

          {/* Rating Stars */}
          <div className="flex items-center pt-0.5">
            <StarRating rating={Number(product.rating || 4)} size={12} />
          </div>

          {/* Deal Tag / Stock Advisory Slot */}
          <div className="min-h-[18px] flex items-center pt-0.5">
            {!isInStock ? (
              <span className="bg-rose-50 text-rose-700 border border-rose-200/80 text-[8.5px] sm:text-[9.5px] font-bold px-1.5 py-0.5 rounded-sm tracking-tight uppercase inline-flex items-center gap-1 leading-tight">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                Out of Stock
              </span>
            ) : discountPercent > 10 ? (
              <span className="bg-[#CC0C39] text-white text-[8px] sm:text-[9.5px] font-black px-1.5 py-0.2 sm:py-0.5 rounded-xs tracking-tight uppercase inline-block leading-tight">
                Limited time deal
              </span>
            ) : availableStock <= 5 ? (
              <span className="text-[9px] sm:text-[10px] font-bold text-rose-600 tracking-tight block">
                Only {availableStock} left in stock
              </span>
            ) : null}
          </div>

          {/* Price Row */}
          <div className="pt-0.5 flex flex-col justify-center leading-tight">
            <div className="flex items-baseline flex-wrap gap-1 sm:gap-1.5 leading-tight">
              <span className="text-xs sm:text-base font-black text-slate-900 tracking-tight whitespace-nowrap">
                ₹{displayPrice.toLocaleString("en-IN")}
              </span>
              {displayMrp > displayPrice && (
                <>
                  <span className="text-[9px] sm:text-xs text-slate-400 line-through whitespace-nowrap">
                    ₹{displayMrp.toLocaleString("en-IN")}
                  </span>
                  <span className="text-[9px] sm:text-xs text-emerald-600 font-bold whitespace-nowrap">
                    ({discountPercent}% off)
                  </span>
                </>
              )}
            </div>
          </div>
        </Link>

      {/* ── Add to Cart / Two-part Stepper + Buy Now Button ── */}
      <div className="pt-1 sm:pt-2 mt-auto">
        {isInStock ? (
          cartQuantity > 0 ? (
            <div className="w-full h-8 sm:h-9 bg-[#0A233F] text-white rounded-lg sm:rounded-xl px-2.5 sm:px-3 flex items-center justify-between shadow-xs select-none animate-in zoom-in-95 duration-150">
              <button
                type="button"
                onClick={handleDecrement}
                aria-label="Decrease quantity"
                className="w-8 h-full flex items-center justify-center text-white/90 hover:text-white active:scale-90 transition-transform cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.8]" />
              </button>
              <QuantityInput
                value={cartQuantity}
                max={getProductStock(product, activeVariant)}
                onChangeQuantity={(newQty) => {
                  const delta = newQty - cartQuantity;
                  if (delta !== 0) {
                    updateQuantity(product.id, delta, selectedVariantId);
                  }
                }}
                className="w-14 h-6 sm:h-7 font-black text-xs sm:text-sm text-white bg-transparent hover:bg-white/10 focus:bg-white/15 focus:ring-1 focus:ring-white/40 rounded-md tabular-nums"
              />
              <button
                type="button"
                onClick={handleIncrement}
                aria-label="Increase quantity"
                className="w-8 h-full flex items-center justify-center text-white/90 hover:text-white active:scale-90 transition-transform cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.8]" />
              </button>
            </div>
          ) : (
            <button
              id={`add-to-cart-${product.id}`}
              onClick={handleAddToCart}
              className={`w-full h-8 sm:h-9 px-2 sm:px-3 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold uppercase tracking-normal sm:tracking-wider flex items-center justify-center gap-1 sm:gap-2 transition-all duration-150 active:scale-95 cursor-pointer whitespace-nowrap overflow-hidden ${isAdded ? PRODUCT_BTN_ADDED : PRODUCT_BTN_ADD_TO_CART}`}
            >
              {isAdded ? (
                <>
                  <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="whitespace-nowrap font-bold">ADDED!</span>
                </>
              ) : (
                <>
                  <AddToCartIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="whitespace-nowrap font-bold">ADD TO CART</span>
                </>
              )}
            </button>
          )
        ) : (
          <a
            href={`https://wa.me/918709789641?text=${encodeURIComponent(
              `Hello Prayog India, I want to inquire about the out-of-stock product: ${product.name}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`w-full h-8 sm:h-9 px-1.5 sm:px-2 rounded-lg sm:rounded-xl text-[9px] sm:text-[11px] font-bold tracking-tight flex items-center justify-center gap-1 sm:gap-1.5 transition-all duration-150 active:scale-95 cursor-pointer whitespace-nowrap overflow-hidden ${PRODUCT_BTN_WHATSAPP}`}
            title="Check availability & order via WhatsApp"
          >
            <WhatsAppIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-white shrink-0" />
            <span className="truncate">Ask for Availability</span>
          </a>
        )}
      </div>
      </div>
    </div>
  );
};
