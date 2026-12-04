"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { CategoryBreadcrumb } from "@/components/categories/CategoryBreadcrumb";
import { useStore } from "@/context/StoreContext";
import { CUSTOMER_TYPE_RULES, CustomerType } from "@/data/customerTypes";
import { INITIAL_PROMO_COUPONS, evaluatePromoCoupon } from "@/data/promoData";
import { getProductStock } from "@/data/mockData";
import { useUIStore } from "@/store/useUIStore";
import {
  Trash2,
  Plus,
  Minus,
  Heart,
  ArrowRight,
  ShieldCheck,
  Truck,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Star,
  ChevronUp,
  ChevronDown,
  BadgePercent,
  Tag,
  Coins,
  X,
} from "lucide-react";

type DeliveryMethod = "express" | "surface" | "store_pickup";

export interface CartViewProps {
  embedded?: boolean;
}

export const CartView: React.FC<CartViewProps> = ({ embedded = false }) => {
  const {
    cart,
    user,
    updateQuantity,
    removeFromCart,
    moveToWishlist,
    clearCart,
  } = useStore();

  const [pincode, setPincode] = useState("");
  const [pincodeStatus, setPincodeStatus] = useState<string | null>(null);
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>("surface");
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);
  const [restrictionModalShown, setRestrictionModalShown] = useState(false);
  const [showDiscounts, setShowDiscounts] = useState(true);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(
    null,
  );
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [useRewardPoints, setUseRewardPoints] = useState(false);

  // ── Stock Validation Check
  const outOfStockItems = cart.filter((item) => {
    const isAvailable = item.variant
      ? item.variant.inStock
      : item.product.inStock;
    return !isAvailable;
  });

  // ── DGCA Shipping Restriction Check (Battery / Hazardous)
  const hasBatteryOrHazardous = cart.some((item) => {
    const tag = item.product.shippingTag;
    const name = item.product.name.toLowerCase();
    return (
      tag === "Battery Item" ||
      tag === "Hazardous" ||
      name.includes("battery") ||
      name.includes("lipo")
    );
  });

  // If battery item in cart, force Surface Freight and trigger Section 29 popup
  if (hasBatteryOrHazardous && !restrictionModalShown) {
    setShowRestrictionModal(true);
    setRestrictionModalShown(true);
    setDeliveryMethod("surface");
  }

  const effectiveDeliveryMethod =
    hasBatteryOrHazardous && deliveryMethod === "express"
      ? "surface"
      : deliveryMethod;

  // ── Customer Type & Promotional Pricing Matrix
  const currentCustomerType: CustomerType =
    user?.customerType || "Guest Customer";
  const customerRule = Object.values(CUSTOMER_TYPE_RULES).find(
    (r) => r.name === currentCustomerType,
  );
  const customerDiscountPercent = customerRule?.pricing.discountPercent || 0;

  // ── Math Calculations
  const mrpTotal = cart.reduce((sum, item) => {
    const mrp = item.variant ? item.variant.mrp : item.product.mrp;
    return sum + mrp * item.quantity;
  }, 0);

  // Base price (before customer-type promotional discount)
  const baseCatalogSubtotal = cart.reduce((sum, item) => {
    const price = item.variant ? item.variant.price : item.product.price;
    return sum + price * item.quantity;
  }, 0);

  // Customer segment discount (only for B2B institutional procurement; retail/registered accounts pay catalog price matching checkout)
  const segmentDiscount =
    currentCustomerType === "B2B Customer" && customerDiscountPercent > 0
      ? Math.round(baseCatalogSubtotal * (customerDiscountPercent / 100))
      : 0;

  const discountedSubtotal = Math.max(0, baseCatalogSubtotal - segmentDiscount);
  const catalogSavings = Math.max(0, mrpTotal - baseCatalogSubtotal);

  // Delivery fee
  const deliveryFee =
    effectiveDeliveryMethod === "store_pickup"
      ? 0
      : discountedSubtotal > 999
        ? 0
        : 99; // Free above ₹999

  // Prayog Coins redemption (1 Coin = ₹0.50, capped at discounted subtotal)
  const rewardPointsAvailable =
    user && typeof user.rewardPoints === "number" ? user.rewardPoints : 0;
  const maxRewardDiscount = Math.round(rewardPointsAvailable * 0.5);
  const appliedRewardDiscount = useRewardPoints
    ? Math.min(maxRewardDiscount, Math.max(0, discountedSubtotal - couponDiscount))
    : 0;

  // GST 18% calculation (embedded / inclusive)
  const totalTaxable = Math.round(discountedSubtotal / 1.18);
  const gstAmount = discountedSubtotal - totalTaxable;

  // Grand total & total savings (shared with sticky mobile bar)
  const grandTotal = Math.max(
    0,
    discountedSubtotal - couponDiscount - appliedRewardDiscount + deliveryFee,
  );
  const totalSavings =
    catalogSavings + segmentDiscount + couponDiscount + appliedRewardDiscount;
  const deliverySummaryText =
    effectiveDeliveryMethod === "store_pickup"
      ? "Today (Store Pickup)"
      : effectiveDeliveryMethod === "express"
        ? "24–48 hrs (Air Express)"
        : "3–5 days (Surface Freight)";

  // ── Handlers
  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setIsApplyingCoupon(true);
    setCouponError(null);

    const cartItemsPayload = cart.map((item) => ({
      category: item.product.category,
      sku: item.variant?.sku || item.product.sku,
      price: item.variant?.price ?? item.product.price,
      quantity: item.quantity,
    }));

    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          couponCode: code,
          cartTotal: discountedSubtotal,
          customerType: currentCustomerType,
          cartItems: cartItemsPayload,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setCouponDiscount(data.data.discountAmount);
        setAppliedCouponCode(data.data.couponCode || code);
        setCouponError(null);
        setIsApplyingCoupon(false);
        return;
      }
      setCouponDiscount(0);
      setAppliedCouponCode(null);
      setCouponError(data.message || "Invalid coupon code.");
    } catch {
      const matched = INITIAL_PROMO_COUPONS.find(
        (item) => item.code.toUpperCase() === code,
      );
      if (matched) {
        const evaluation = evaluatePromoCoupon(
          matched,
          discountedSubtotal,
          currentCustomerType,
          user?.email,
          false,
          false,
          cartItemsPayload,
        );
        if (evaluation.valid) {
          setCouponDiscount(evaluation.discountAmount);
          setAppliedCouponCode(matched.code);
          setCouponError(null);
          setIsApplyingCoupon(false);
          return;
        }
        setCouponError(evaluation.message || "Coupon conditions not met.");
      } else {
        setCouponError("Invalid coupon code.");
      }
      setCouponDiscount(0);
      setAppliedCouponCode(null);
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCouponCode(null);
    setCouponDiscount(0);
    setCouponInput("");
    setCouponError(null);
  };

  const handleCheckPincode = () => {
    if (pincode.trim().length === 6 && /^\d+$/.test(pincode)) {
      if (hasBatteryOrHazardous) {
        setPincodeStatus(
          `PIN ${pincode} verified: Surface Cargo Ground Delivery (3-5 business days).`,
        );
      } else {
        setPincodeStatus(
          `PIN ${pincode} verified: Priority Air Express Dispatch (24-48 hours).`,
        );
      }
    } else {
      setPincodeStatus("Please enter a valid 6-digit Indian postal PIN Code.");
    }
  };

  return (
    <div
      className={
        embedded
          ? "w-full space-y-4 sm:space-y-6 animate-in fade-in duration-300"
          : "w-full px-3 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-4 sm:py-6 pb-44 lg:pb-12 space-y-5 sm:space-y-8 animate-in fade-in duration-300"
      }
    >
      {/* 1. Breadcrumb */}
      {!embedded && <CategoryBreadcrumb items={[{ label: "Shopping Cart" }]} />}

      {/* 2. Page Header */}
      {!embedded ? (
        <div className="border-b border-slate-200 pb-4 sm:pb-6">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight">
            Your Shopping Cart
          </h1>
        </div>
      ) : (
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              My Cart
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Review and manage items before heading to secure checkout.
            </p>
          </div>
          <span className="text-xs font-bold text-[#2563EB] bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200/60">
            {cart.reduce((sum, item) => sum + item.quantity, 0)}{" "}
            {cart.reduce((sum, item) => sum + item.quantity, 0) === 1
              ? "Item"
              : "Items"}
          </span>
        </div>
      )}

      {/* 3. Empty State */}
      {cart.length === 0 ? (
        <div
          className={`text-center bg-gradient-to-br from-slate-50 to-white rounded-3xl border border-slate-200 space-y-4 max-w-lg mx-auto ${
            embedded ? "py-12 my-3" : "py-24 my-8"
          }`}
        >
          <div className="relative w-52 h-40 sm:w-64 sm:h-48 mx-auto -mb-1">
            <Image
              src="/images/empty-cart-robot.png"
              alt="Your Cart is Empty"
              fill
              className="object-contain mix-blend-multiply"
              priority
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-2xl font-black text-slate-900">
              Your Cart is Empty
            </h2>
            <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              Explore our catalogue of Arduino boards, drone kits, LiDAR
              sensors, and STEM robotics hardware.
            </p>
          </div>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold px-7 py-3.5 rounded-full text-xs uppercase tracking-wider transition-all shadow-md shadow-blue-500/20 active:scale-95"
          >
            <span>Explore Hardware Catalogue</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Cart Items & Delivery (Span 8) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Out of Stock Warning */}
            {outOfStockItems.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-red-900 text-xs animate-in fade-in">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="font-black">Stock Validation Alert</h4>
                  <p className="text-red-700">
                    {outOfStockItems.length} item(s) in your cart are currently
                    out of stock. Please remove or move them to wishlist before
                    checkout.
                  </p>
                </div>
              </div>
            )}

            {/* Section 30: Mixed Cart Shipping Restriction Notice */}
            {hasBatteryOrHazardous && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-5 space-y-2.5 text-amber-950 text-xs shadow-xs animate-in fade-in">
                <div className="flex items-center justify-between border-b border-amber-200/80 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 bg-amber-200/80 text-amber-900 rounded-xl font-black text-[10px] uppercase tracking-wider">
                      Section 30 · Mixed Cart Rule
                    </span>
                    <h4 className="font-black text-amber-900 text-sm flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Entire Order → Surface Freight Only</span>
                    </h4>
                  </div>
                  <span className="font-mono text-[10px] bg-red-100 text-red-800 font-bold px-2 py-0.5 rounded-full">
                    Air Freight Disabled
                  </span>
                </div>

                <p className="text-amber-900 font-medium leading-relaxed">
                  Your cart contains mixed hardware (e.g. Flight Controllers,
                  Microcontrollers, and Lithium/LiPo Batteries). Because
                  aviation safety regulations prohibit flying lithium cells, the{" "}
                  <strong>
                    entire consignment will be safely transported via Surface
                    Ground Logistics
                  </strong>
                  .
                </p>

                <div className="bg-white/80 border border-amber-200 rounded-xl p-2.5 flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-600">
                    Restricted Item Detected:
                  </span>
                  <span className="text-amber-900 font-extrabold font-mono">
                    {cart.find(
                      (i) =>
                        i.product.shippingTag === "Battery Item" ||
                        i.product.name.toLowerCase().includes("battery") ||
                        i.product.name.toLowerCase().includes("lipo"),
                    )?.product.name || "LiPo Battery Pack"}
                  </span>
                </div>
              </div>
            )}

            {/* Customer Type Promo Badge */}


            {/* Cart Items List */}
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Cart Items ({cart.reduce((a, b) => a + b.quantity, 0)})
                </span>
                <button
                  onClick={clearCart}
                  className="text-xs font-semibold text-red-500 hover:text-red-700 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear All
                </button>
              </div>

              <div className="space-y-3">
                {cart.map((item) => {
                  const price = item.variant
                    ? item.variant.price
                    : item.product.price;
                  const mrp = item.variant ? item.variant.mrp : item.product.mrp;
                  const sku = item.variant ? item.variant.sku : item.product.sku;
                  const maxStock = getProductStock(item.product, item.variant);
                  const isAtMaxStock = item.quantity >= maxStock;
                  const isInStock =
                    (item.variant
                      ? item.variant.inStock
                      : item.product.inStock) && maxStock > 0;
                  const discountPct =
                    mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

                  return (
                    <div
                      key={`${item.product.id}-${item.variant?.id || "std"}`}
                      className="bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 shadow-2xs space-y-3"
                    >
                      {/* Top Row: Thumbnail + Stepper on left, Product Info on right */}
                      <div className="flex items-start gap-3 sm:gap-4">
                        <div className="w-20 sm:w-24 shrink-0 flex flex-col items-center gap-2">
                          <Link
                            href={`/products/${item.product.slug || item.product.id}`}
                            className="block w-full"
                          >
                            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-50 border border-slate-100 p-1.5 overflow-hidden">
                              <Image
                                src={item.product.image}
                                alt={item.product.name}
                                fill
                                className="object-contain p-1"
                              />
                            </div>
                          </Link>

                          {/* Quantity Stepper directly under thumbnail */}
                          <div className="w-full flex items-center justify-between border border-slate-200 rounded-lg bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                updateQuantity(
                                  item.product.id,
                                  -1,
                                  item.variant?.id,
                                )
                              }
                              className="w-7 h-7 text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-bold text-slate-900 tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isAtMaxStock) {
                                  useUIStore.getState().showToast({
                                    title: `Only ${maxStock} units available in stock`,
                                    type: "error",
                                    duration: 2500,
                                  });
                                  return;
                                }
                                updateQuantity(
                                  item.product.id,
                                  1,
                                  item.variant?.id,
                                );
                              }}
                              disabled={isAtMaxStock}
                              className={`w-7 h-7 flex items-center justify-center transition-colors ${
                                isAtMaxStock
                                  ? "text-slate-300 cursor-not-allowed bg-slate-50"
                                  : "text-slate-700 hover:bg-slate-100 cursor-pointer"
                              }`}
                              aria-label="Increase quantity"
                              title={
                                isAtMaxStock
                                  ? `Only ${maxStock} units available in stock`
                                  : "Increase quantity"
                              }
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Product Details */}
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-mono text-slate-400">
                              {sku}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#0B0F6B] bg-blue-50 border border-blue-200/70 px-1.5 py-0.5 rounded">
                              <ShieldCheck className="w-2.5 h-2.5 text-[#2563EB]" />
                              Prayog Genuine
                            </span>
                            {!isInStock && (
                              <span className="text-[9px] font-bold uppercase text-red-600 bg-red-50 px-1.5 py-0.5 rounded">
                                Out of Stock
                              </span>
                            )}
                          </div>

                          <Link
                            href={`/products/${item.product.slug || item.product.id}`}
                          >
                            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 hover:text-[#2563EB] transition-colors leading-snug">
                              {item.product.name}
                            </h3>
                          </Link>

                          {item.variant && (
                            <div className="text-[11px] text-slate-500 font-medium">
                              Variant: {item.variant.name}
                            </div>
                          )}

                          {typeof item.product.rating === "number" && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200/80 px-1.5 py-0.5 rounded">
                              <span>{item.product.rating.toFixed(1)}</span>
                              <Star className="w-2.5 h-2.5 fill-emerald-600 text-emerald-600" />
                              {item.product.reviews ? (
                                <span className="text-slate-400 font-normal">
                                  ({item.product.reviews})
                                </span>
                              ) : null}
                            </div>
                          )}

                          {/* Discount %, MRP & Selling Price */}
                          <div className="flex flex-wrap items-baseline gap-1.5 pt-0.5">
                            {discountPct > 0 && (
                              <span className="text-xs font-bold text-emerald-700">
                                ↓{discountPct}%
                              </span>
                            )}
                            {mrp > price && (
                              <span className="text-xs text-slate-400 line-through">
                                ₹{mrp.toLocaleString("en-IN")}
                              </span>
                            )}
                            <span className="text-sm sm:text-base font-extrabold text-slate-900">
                              ₹{price.toLocaleString("en-IN")}
                            </span>
                          </div>

                          {isAtMaxStock ? (
                            <div className="text-[11px] font-semibold text-amber-600">
                              Max available stock reached ({maxStock} in stock)
                            </div>
                          ) : maxStock <= 5 && maxStock > 0 ? (
                            <div className="text-[11px] font-semibold text-rose-500">
                              Only {maxStock} left in stock
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Delivery ETA Strip */}
                      <div className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] text-slate-600">
                        <Truck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        <span>
                          Delivery in{" "}
                          <strong className="text-slate-900">
                            {deliverySummaryText}
                          </strong>
                        </span>
                      </div>

                      {/* 3 Equal-Width Action Buttons */}
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            removeFromCart(item.product.id, item.variant?.id)
                          }
                          className="py-2 px-2 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-700 hover:text-rose-600 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Remove</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            moveToWishlist(item.product, item.variant?.id)
                          }
                          className="py-2 px-2 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Heart className="w-3.5 h-3.5 shrink-0" />
                          <span>Wishlist</span>
                        </button>
                        <Link
                          href="/checkout"
                          className={`py-2 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                            isInStock
                              ? "border-[#0B0F6B]/20 bg-blue-50/70 hover:bg-blue-100/70 text-[#0B0F6B]"
                              : "border-slate-200 bg-slate-100 text-slate-400 pointer-events-none"
                          }`}
                        >
                          <span>Buy Now</span>
                          <ArrowRight className="w-3 h-3 shrink-0" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Delivery Method & Pincode (Clean, Integrated, No box-in-box) */}
            <div className="pt-6 border-t border-slate-200 space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#2563EB]" /> Dispatch &amp; Delivery Method
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Air Freight */}
                <button
                  type="button"
                  onClick={() => {
                    if (hasBatteryOrHazardous) {
                      setShowRestrictionModal(true);
                    } else {
                      setDeliveryMethod("express");
                    }
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    effectiveDeliveryMethod === "express"
                      ? "border-[#2563EB] bg-blue-50/50"
                      : hasBatteryOrHazardous
                        ? "border-slate-200 bg-slate-50 opacity-60"
                        : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>Air Freight</span>
                    <span className="text-[10px] text-emerald-600">
                      {hasBatteryOrHazardous ? "Unavailable" : "FREE >₹999"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    24-48h flight cargo
                  </p>
                </button>

                {/* Surface Freight */}
                <button
                  type="button"
                  onClick={() => setDeliveryMethod("surface")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    effectiveDeliveryMethod === "surface"
                      ? "border-emerald-600 bg-emerald-50/50"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>Surface Freight</span>
                    <span className="text-[10px] text-emerald-600 font-bold">
                      Standard
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    3-5 days ground freight
                  </p>
                </button>

                {/* Store Pickup */}
                <button
                  type="button"
                  onClick={() => setDeliveryMethod("store_pickup")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    effectiveDeliveryMethod === "store_pickup"
                      ? "border-[#2563EB] bg-blue-50/50"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>Store Pickup</span>
                    <span className="text-[10px] text-emerald-600 font-bold">
                      FREE
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Collect from nearest tech desk
                  </p>
                </button>
              </div>

              {/* Inline Pincode Check */}
              <div className="flex items-center gap-2 pt-1 max-w-sm">
                <div className="relative flex-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Enter PIN Code"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="w-full bg-slate-50 text-xs pl-8 pr-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <button
                  onClick={handleCheckPincode}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors cursor-pointer shrink-0 shadow-xs"
                >
                  Check
                </button>
              </div>
              {pincodeStatus && (
                <p className="text-xs text-slate-600 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> {pincodeStatus}
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Order Summary (Span 4) */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-3.5">
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
              {/* Prayog-Themed Header */}
              <div className="bg-gradient-to-r from-[#0B0F6B] to-[#1E3A8A] px-4 py-3 flex items-center justify-between !text-white">
                <h3 className="text-sm font-extrabold tracking-tight !text-white">
                  Order Summary
                </h3>
                <span className="text-[11px] font-bold bg-white/15 !text-white px-2.5 py-0.5 rounded-full">
                  {cart.reduce((a, b) => a + b.quantity, 0)} Items
                </span>
              </div>

              {/* Coupon Code & Prayog Coins Redeem */}
              <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/50">
                {/* Coupon Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0B0F6B] uppercase tracking-wider">
                    <Tag className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Apply Coupon Code</span>
                  </div>

                  {appliedCouponCode ? (
                    <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-700 min-w-0">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span className="truncate">
                          {appliedCouponCode} (-₹
                          {couponDiscount.toLocaleString("en-IN")})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        aria-label="Remove coupon"
                        className="text-slate-400 hover:text-red-600 p-0.5 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          if (couponError) setCouponError(null);
                        }}
                        placeholder="Enter coupon (e.g. PRGAPP)"
                        className="flex-1 min-w-0 bg-white text-xs font-semibold uppercase px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-[#2563EB]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={isApplyingCoupon || !couponInput.trim()}
                        className="bg-[#0B0F6B] hover:bg-[#1E3A8A] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-colors cursor-pointer shrink-0"
                      >
                        {isApplyingCoupon ? "..." : "Apply"}
                      </button>
                    </div>
                  )}

                  {couponError && (
                    <p className="text-[11px] font-medium text-red-600">
                      {couponError}
                    </p>
                  )}
                </div>

                {/* Prayog Coins Redeem */}
                <button
                  type="button"
                  disabled={rewardPointsAvailable <= 0}
                  onClick={() => {
                    if (rewardPointsAvailable > 0) {
                      setUseRewardPoints((prev) => !prev);
                    }
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    rewardPointsAvailable <= 0
                      ? "bg-white/70 border-slate-200/80 text-slate-400 cursor-default"
                      : useRewardPoints
                        ? "bg-amber-50/90 border-[#FFC20E] text-slate-900 cursor-pointer"
                        : "bg-white border-slate-200 hover:border-amber-300 text-slate-700 cursor-pointer"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-[#FFC20E]/20 flex items-center justify-center shrink-0">
                      <Coins className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        Redeem Prayog Coins
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {rewardPointsAvailable > 0
                          ? `${rewardPointsAvailable} coins available (Save ₹${maxRewardDiscount.toLocaleString("en-IN")})`
                          : user
                            ? "0 coins available • Earn on every order"
                            : "Sign in to redeem Prayog Coins"}
                      </div>
                    </div>
                  </div>
                  {rewardPointsAvailable > 0 && (
                    <span
                      className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 text-[10px] font-black ${
                        useRewardPoints
                          ? "bg-[#0B0F6B] border-[#0B0F6B] text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {useRewardPoints ? "✓" : ""}
                    </span>
                  )}
                </button>
              </div>

              {/* Price Breakdown */}
              <div className="p-4 sm:p-5 space-y-3 text-[13px] text-slate-700">
                <div className="flex items-center justify-between">
                  <span className="underline decoration-dotted decoration-slate-300 underline-offset-4">
                    Total MRP (incl. of all taxes)
                  </span>
                  <span className="font-medium text-slate-900">
                    ₹{mrpTotal.toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="underline decoration-dotted decoration-slate-300 underline-offset-4">
                    GST 18% (Included)
                  </span>
                  <span className="font-medium text-slate-600">
                    ₹{gstAmount.toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="underline decoration-dotted decoration-slate-300 underline-offset-4">
                    Delivery Charges
                  </span>
                  <span
                    className={
                      deliveryFee === 0
                        ? "text-emerald-600 font-bold"
                        : "text-slate-900 font-medium"
                    }
                  >
                    {deliveryFee === 0 ? "FREE" : `₹${deliveryFee}`}
                  </span>
                </div>

                {totalSavings > 0 && (
                  <div className="border-t border-dashed border-slate-200 pt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowDiscounts((prev) => !prev)}
                      className="flex items-center gap-1.5 font-bold text-[#0B0F6B] cursor-pointer"
                    >
                      <span>Discounts &amp; Savings</span>
                      {showDiscounts ? (
                        <ChevronUp className="w-4 h-4 text-[#2563EB]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#2563EB]" />
                      )}
                    </button>

                    {showDiscounts && (
                      <div className="space-y-2 pt-0.5 text-xs">
                        {catalogSavings > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              Catalogue Savings
                            </span>
                            <span className="text-emerald-600 font-semibold">
                              -₹{catalogSavings.toLocaleString("en-IN")}
                            </span>
                          </div>
                        )}
                        {segmentDiscount > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="underline decoration-dotted decoration-slate-300 underline-offset-4 text-slate-600">
                              {currentCustomerType} Discount
                            </span>
                            <span className="text-emerald-600 font-semibold">
                              -₹{segmentDiscount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        )}
                        {couponDiscount > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              Coupon ({appliedCouponCode})
                            </span>
                            <span className="text-emerald-600 font-semibold">
                              -₹{couponDiscount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        )}
                        {appliedRewardDiscount > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">
                              Prayog Coins Redeemed
                            </span>
                            <span className="text-emerald-600 font-semibold">
                              -₹{appliedRewardDiscount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-sm sm:text-base font-extrabold text-slate-900 pt-3 border-t border-slate-200">
                  <span>Total Amount</span>
                  <span className="text-[#0B0F6B] text-base sm:text-lg font-extrabold">
                    ₹{grandTotal.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {totalSavings > 0 && (
                <div className="bg-emerald-50 border-t border-emerald-100 px-4 py-3 flex items-center justify-center gap-2 text-emerald-700 text-xs font-bold">
                  <BadgePercent className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    You&apos;ll Save ₹{totalSavings.toLocaleString("en-IN")} on
                    this order
                  </span>
                </div>
              )}
            </div>

            {/* Desktop Checkout Action (mobile uses sticky bottom Proceed to buy bar) */}
            <div className="hidden lg:block space-y-2">
              <Link
                href="/checkout"
                className={`w-full py-3.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 ${
                  outOfStockItems.length > 0
                    ? "bg-slate-300 text-slate-500 cursor-not-allowed pointer-events-none"
                    : "bg-[#FFC20E] hover:bg-[#f0b400] text-slate-950 active:scale-95"
                }`}
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Secure 256-Bit SSL Checkout</span>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Mobile Checkout Summary Bar (above MobileBottomNav) */}
      {!embedded && cart.length > 0 && (
        <div className="lg:hidden fixed bottom-[calc(68px+env(safe-area-inset-bottom))] left-2.5 right-2.5 z-50 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
          {totalSavings > 0 && (
            <div className="bg-emerald-50 border-b border-emerald-100 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-700">
              You&apos;ll save ₹{totalSavings.toLocaleString("en-IN")} on this order
            </div>
          )}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {mrpTotal > grandTotal && (
                <div className="text-[11px] text-slate-400 line-through leading-tight">
                  ₹{mrpTotal.toLocaleString("en-IN")}
                </div>
              )}
              <div className="text-base font-extrabold text-[#0B0F6B] leading-tight">
                ₹{grandTotal.toLocaleString("en-IN")}
              </div>
            </div>

            <Link
              href="/checkout"
              className={`px-5 py-2.5 rounded-full text-xs font-extrabold transition-all shrink-0 ${
                outOfStockItems.length > 0
                  ? "bg-slate-200 text-slate-500 pointer-events-none"
                  : "bg-[#FFC20E] hover:bg-[#f0b400] text-slate-950 shadow-xs active:scale-95"
              }`}
            >
              Proceed to buy
            </Link>
          </div>
        </div>
      )}

      {/* Section 29: Customer Shipping Restriction Popup Modal */}
      {showRestrictionModal && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setShowRestrictionModal(false)}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
          />
          <div className="relative max-w-md w-full bg-white rounded-3xl p-6 sm:p-7 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-amber-100 rounded-xl text-amber-700">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                    DGCA AVIATION SAFETY REGULATION
                  </span>
                  <h3 className="text-base font-black text-slate-900">
                    Shipping Restriction
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setShowRestrictionModal(false)}
                className="text-slate-400 hover:text-slate-700 font-black p-1 text-base"
              >
                ✕
              </button>
            </div>

            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 space-y-2 text-slate-800 font-medium leading-relaxed">
              <p className="font-extrabold text-amber-900 text-xs">
                Battery products cannot be shipped via Air Freight.
              </p>
              <p className="text-slate-600 text-xs">
                Your cart contains lithium battery cells or flight battery
                hardware. Please select <strong>Surface Mode</strong> for
                delivery.
              </p>
            </div>

            {/* Visual Restriction Switch */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
              <span className="text-[10px] font-black uppercase text-slate-500 block">
                Automatic Restriction Applied:
              </span>
              <div className="flex items-center justify-between text-xs py-1 border-b border-slate-200/80">
                <span className="font-bold text-slate-500">
                  Air Freight:
                </span>
                <span className="font-black text-red-600 bg-red-100 px-2 py-0.5 rounded-full">
                  Unavailable
                </span>
              </div>
              <div className="flex items-center justify-between text-xs py-1">
                <span className="font-bold text-slate-900">
                  Surface Freight:
                </span>
                <span className="font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Selected (Safe Transit)
                </span>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setDeliveryMethod("surface");
                  setShowRestrictionModal(false);
                }}
                className="w-full bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] text-white py-3.5 rounded-2xl font-black uppercase tracking-wider shadow-md shadow-blue-500/20 active:scale-95 cursor-pointer"
              >
                Proceed with Surface Freight
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
