"use client";

import React, { useState } from "react";
import { CartItem } from "@/context/StoreContext";
import { ShieldCheck, ArrowRight, Tag, Coins } from "lucide-react";
import { AnimatedPriceCharacters } from "@/components/checkout/AnimatedPrice";

interface CheckoutSummaryProps {
  cart: CartItem[];
  subtotal: number;
  mrpTotal: number;
  couponCode: string;
  couponDiscount: number;
  useRewardPoints: boolean;
  rewardDiscount: number;
  selectedShippingFee: number;
  onApplyCoupon?: (code: string) => void;
  onRemoveCoupon?: () => void;
  couponError?: string | null;
  onClearCouponError?: () => void;
  onToggleRewardPoints?: (val: boolean) => void;
  rewardPointsAvailable?: number;
  activeStep?: "address" | "summary" | "payment";
  onProceed?: () => void;
  isSubmitting?: boolean;
}

export const CheckoutOrderSummary: React.FC<CheckoutSummaryProps> = ({
  cart,
  subtotal,
  mrpTotal,
  couponCode,
  couponDiscount,
  useRewardPoints,
  rewardDiscount,
  selectedShippingFee,
  onApplyCoupon,
  onRemoveCoupon,
  couponError,
  onClearCouponError,
  onToggleRewardPoints,
  rewardPointsAvailable = 0,
  activeStep = "summary",
  onProceed,
  isSubmitting = false,
}) => {
  const [promoInput, setPromoInput] = useState("");
  const [prevCouponCode, setPrevCouponCode] = useState(couponCode);
  if (couponCode !== prevCouponCode) {
    setPrevCouponCode(couponCode);
    if (!couponCode) {
      setPromoInput("");
    }
  }

  const catalogueSavings = Math.max(0, mrpTotal - subtotal);
  const totalDiscounts =
    catalogueSavings + couponDiscount + (useRewardPoints ? rewardDiscount : 0);
  const grandTotal = Math.max(
    0,
    subtotal -
      couponDiscount -
      (useRewardPoints ? rewardDiscount : 0) +
      selectedShippingFee,
  );
  const totalItems = cart.reduce((a, b) => a + b.quantity, 0);

  return (
    <div className="bg-white text-slate-800 rounded-2xl p-4 sm:p-5 border border-slate-200/90 space-y-4 shadow-xs">
      {/* Flipkart Header: PRICE DETAILS */}
      <div className="border-b border-slate-100 pb-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Price Details
        </h3>
      </div>

      {/* Promo Code & Coins Offers */}
      {(onApplyCoupon || (rewardPointsAvailable > 0 && onToggleRewardPoints)) && (
        <div className="space-y-2.5 pb-3 border-b border-slate-100">
          {/* Promo Code / Coupon */}
          {couponCode && couponDiscount > 0 ? (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold min-w-0">
                <Tag className="w-4 h-4 shrink-0 text-emerald-600" />
                <span className="truncate">
                  Promo &lsquo;{couponCode}&rsquo; applied (-₹{couponDiscount.toLocaleString("en-IN")})
                </span>
              </div>
              {onRemoveCoupon && (
                <button
                  type="button"
                  onClick={onRemoveCoupon}
                  className="text-xs font-bold text-red-600 hover:text-red-700 hover:underline cursor-pointer shrink-0"
                >
                  Remove
                </button>
              )}
            </div>
          ) : onApplyCoupon ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Have a promo code?"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value.toUpperCase());
                      if (couponError) onClearCouponError?.();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && promoInput.trim()) {
                        e.preventDefault();
                        onApplyCoupon(promoInput.trim());
                        setPromoInput("");
                      }
                    }}
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl uppercase tracking-wider font-semibold placeholder:normal-case placeholder:font-normal focus:bg-white focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (promoInput.trim()) {
                      onApplyCoupon(promoInput.trim());
                      setPromoInput("");
                    }
                  }}
                  className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors shrink-0 shadow-xs"
                >
                  Apply
                </button>
              </div>
              {couponError && (
                <p className="text-[11px] text-red-600 font-medium pl-1">{couponError}</p>
              )}
            </div>
          ) : null}

          {/* Redeem Coins Option */}
          {rewardPointsAvailable > 0 && onToggleRewardPoints && (
            <label
              onClick={() => onToggleRewardPoints(!useRewardPoints)}
              className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer select-none transition-all ${
                useRewardPoints
                  ? "bg-blue-50/80 border-blue-200 text-[#2563EB]"
                  : "bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-slate-100/60"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={useRewardPoints}
                  onChange={() => {}}
                  className="w-4 h-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                />
                <div className="flex items-center gap-1.5 min-w-0">
                  <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    Redeem {rewardPointsAvailable} Coins (Save ₹{rewardDiscount})
                  </span>
                </div>
              </div>
              <span className="text-xs font-bold text-emerald-600 shrink-0">
                -₹{rewardDiscount}
              </span>
            </label>
          )}
        </div>
      )}

      {/* Calculations Breakdown */}
      <div className="space-y-3 text-xs text-slate-600 font-medium">
        <div className="flex justify-between items-center">
          <span>{catalogueSavings > 0 ? "Total MRP" : "Price"} ({totalItems} {totalItems === 1 ? "item" : "items"})</span>
          <span className="text-slate-900 font-semibold">
            ₹{(catalogueSavings > 0 ? mrpTotal : subtotal).toLocaleString("en-IN")}
          </span>
        </div>

        {catalogueSavings > 0 && (
          <div className="flex justify-between items-center text-emerald-600 font-bold">
            <span>Discount on MRP</span>
            <span>-₹{catalogueSavings.toLocaleString("en-IN")}</span>
          </div>
        )}

        {couponDiscount > 0 && (
          <div className="flex justify-between items-center text-emerald-600 font-bold">
            <span>Coupon ({couponCode})</span>
            <span>-₹{couponDiscount.toLocaleString("en-IN")}</span>
          </div>
        )}

        {useRewardPoints && rewardDiscount > 0 && (
          <div className="flex justify-between items-center text-emerald-600 font-bold">
            <span>Reward Points</span>
            <span>-₹{rewardDiscount.toLocaleString("en-IN")}</span>
          </div>
        )}

        <div className="flex justify-between items-center text-slate-600">
          <span>Delivery Charges</span>
          <span className={selectedShippingFee === 0 ? "text-emerald-600 font-bold" : "text-slate-900 font-bold"}>
            {selectedShippingFee === 0
              ? "FREE"
              : `₹${selectedShippingFee}`}
          </span>
        </div>

        <div className="flex justify-between items-center text-slate-600">
          <span>GST (18% Tax Invoice)</span>
          <span className="text-emerald-600 font-bold">Included</span>
        </div>

        {/* Total Amount Divider */}
        <div className="flex justify-between items-center text-base sm:text-lg font-black text-slate-900 pt-3 border-t border-dashed border-slate-200">
          <span>Total Amount</span>
          <span className="text-slate-900 font-black tracking-tight tabular-nums">
            <AnimatedPriceCharacters amount={grandTotal} startDelay={160} staggerMs={28} />
          </span>
        </div>
      </div>

      {/* Green Savings Alert Banner (Flipkart Style) */}
      {totalDiscounts > 0 && (
        <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl p-3 text-xs font-bold text-emerald-800">
          <span>
            You&apos;ll save ₹{totalDiscounts.toLocaleString("en-IN")} on this order!
          </span>
        </div>
      )}

      {/* Action Footer (Continue / Place Order) - Only displayed inside desktop card, mobile is handled by sticky bottom bar */}
      {onProceed && (
        <div className="hidden lg:flex pt-2 border-t border-slate-100 items-center justify-between gap-3">
          <div key={`desktop-price-${mrpTotal}-${grandTotal}`}>
            {mrpTotal > grandTotal && (
              <div className="relative inline-flex items-center leading-none">
                <span className="text-xs text-slate-400 font-medium relative inline-block select-none">
                  ₹{mrpTotal.toLocaleString("en-IN")}
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-[52%] h-[1.5px] bg-slate-400 rounded-full animate-price-strike pointer-events-none"
                  />
                </span>
              </div>
            )}
            <div className="flex items-baseline gap-1">
              <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                <AnimatedPriceCharacters amount={grandTotal} startDelay={160} staggerMs={28} />
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onProceed}
            disabled={isSubmitting}
            className="bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] text-white px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-md shadow-blue-500/20 active:scale-[0.98] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <span>Processing...</span>
            ) : activeStep === "payment" ? (
              <span>Place Order</span>
            ) : (
              <>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      )}

      {/* Trust & Guarantee */}
      <div className="text-[11px] text-slate-400 text-center flex items-center justify-center gap-1.5 border-t border-slate-100 pt-2.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>Safe &amp; Secure Payments • 100% Genuine Robotics</span>
      </div>
    </div>
  );
};
