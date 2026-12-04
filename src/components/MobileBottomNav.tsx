"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCartStore,
  useWishlistStore,
  useAuthStore,
  selectCartCount,
  selectCartSubtotal,
  selectWishlistCount,
  selectIsLoggedIn,
} from "@/store";
import { AddToCartIcon } from "@/components/icons/AddToCartIcon";
import {
  Home,
  LayoutGrid,
  Heart,
  User,
  ShoppingCart,
  ChevronRight,
} from "lucide-react";
import { haptic } from "@/utils/haptics";

interface MobileBottomNavProps {
  onOpenCart?: () => void;
  onCloseCart?: () => void;
  isCartOpen?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  onCloseCart,
  isCartOpen = false,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const cartCount = useCartStore(selectCartCount);
  const cartSubtotal = useCartStore(selectCartSubtotal);
  const wishlistCount = useWishlistStore(selectWishlistCount);
  const isLoggedIn = useAuthStore(selectIsLoggedIn);

  // When CartDrawer is open on mobile: Never render bottom navigation or floating bar
  if (isCartOpen) {
    return null;
  }

  // Don't show bottom nav on admin/isolated routes
  if (
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/login-staff") ||
    pathname?.startsWith("/store") ||
    pathname?.startsWith("/flutter-preview")
  ) {
    return null;
  }

  // Pages that have their own dedicated sticky action bar
  const hasPageSpecificActionBar =
    pathname?.startsWith("/products/") ||
    pathname?.startsWith("/product/") ||
    pathname?.startsWith("/services/") ||
    pathname?.startsWith("/service/") ||
    pathname?.startsWith("/checkout");

  if (hasPageSpecificActionBar) {
    return null;
  }

  const handleViewCart = () => {
    haptic.medium();
    if (onCloseCart) onCloseCart();
    router.push("/cart");
  };

  const showFloatingCartBar =
    cartCount > 0 &&
    !pathname?.startsWith("/cart") &&
    !pathname?.startsWith("/account/cart");

  const navItems: Array<{
    id: string;
    label: string;
    href?: string;
    onClick?: () => void;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | null;
    badgeColor?: string;
  }> = [
    {
      id: "home",
      label: "Home",
      href: "/",
      icon: Home,
    },
    {
      id: "categories",
      label: "Categories",
      href: "/categories",
      icon: LayoutGrid,
    },
    {
      id: "cart",
      label: "Cart",
      href: "/cart",
      icon: AddToCartIcon,
      badge: cartCount > 0 ? cartCount : null,
      badgeColor: "bg-[#FFC20E] text-slate-950",
    },
    {
      id: "wishlist",
      label: "Wishlist",
      href: "/account/wishlist",
      icon: Heart,
      badge: wishlistCount > 0 ? wishlistCount : null,
      badgeColor: "bg-rose-500 text-white",
    },
    {
      id: "account",
      label: "Account",
      href: isLoggedIn ? "/account" : "/login",
      icon: User,
    },
  ];

  // Determine active tab index (0 to 4)
  let activeIndex = 0;
  if (isCartOpen) {
    activeIndex = 2;
  } else if (pathname === "/") {
    activeIndex = 0;
  } else if (
    pathname?.startsWith("/categories") ||
    pathname?.startsWith("/products") ||
    pathname?.startsWith("/search")
  ) {
    activeIndex = 1;
  } else if (pathname?.startsWith("/cart") || pathname?.startsWith("/account/cart")) {
    activeIndex = 2;
  } else if (pathname?.startsWith("/account/wishlist") || pathname === "/wishlist") {
    activeIndex = 3;
  } else if (pathname?.startsWith("/account") || pathname === "/login") {
    activeIndex = 4;
  }

  const activeItem = navItems[activeIndex] || navItems[0];
  const ActiveIcon = activeItem.icon;

  return (
    <>
      {showFloatingCartBar && (
        <aside
          aria-label="Floating View Cart Bar"
          className="lg:hidden fixed bottom-[72px] left-3 right-3 sm:left-4 sm:right-4 z-50 select-none pb-[env(safe-area-inset-bottom)] animate-in slide-in-from-bottom-4 duration-300"
        >
          <button
            type="button"
            onClick={handleViewCart}
            className="w-full bg-gradient-to-r from-[#0B0F6B] via-[#0D1F80] to-[#1D4ED8] hover:from-[#080C54] hover:to-[#1E40AF] text-white p-2.5 sm:p-3 rounded-2xl shadow-xl shadow-blue-950/35 border border-white/20 flex items-center justify-between gap-3 transition-all active:scale-[0.98] cursor-pointer"
          >
            {/* Left: Cart Icon, Item Count & Price */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center text-white shrink-0">
                <ShoppingCart className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0 flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[11px] sm:text-xs font-bold text-blue-100 uppercase tracking-wider whitespace-nowrap">
                  {cartCount} {cartCount === 1 ? "ITEM" : "ITEMS"}
                </span>
                <span className="text-blue-300 text-xs font-bold whitespace-nowrap">•</span>
                <span className="text-xs sm:text-sm font-black text-white leading-tight whitespace-nowrap tabular-nums">
                  ₹{cartSubtotal.toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            {/* Right: View Cart Button */}
            <div className="flex items-center gap-1 bg-white text-[#0B0F6B] font-black text-xs px-3.5 py-2 rounded-xl shadow-xs shrink-0">
              <span>View Cart</span>
              <ChevronRight className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </button>
        </aside>
      )}

      <nav
        aria-label="Mobile Navigation Bar with Animated Curved Tab Indicator"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-[60] select-none pb-[env(safe-area-inset-bottom)]"
      >
      {/* ── 1. Sliding Curved Notch Background ── */}
      <div className="absolute inset-x-0 bottom-0 top-0 flex flex-col pointer-events-none overflow-hidden filter drop-shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        {/* Fixed 60px height bar track */}
        <div className="h-[60px] relative w-full">
          {/* Sliding Notch Assembly: Left Wing + Notch SVG + Right Wing */}
          <div
            className="absolute top-0 flex items-stretch h-[60px] will-change-transform transition-all duration-[420ms] ease-[cubic-bezier(0.25,1,0.5,1)]"
            style={{
              left: `${(activeIndex + 0.5) * 20}%`,
              transform: "translate3d(-50%, 0, 0)",
              width: "calc(110px + 200vw)",
            }}
          >
            {/* Left White Wing extending 100vw to the left */}
            <div className="w-[100vw] bg-white border-t border-slate-200 shrink-0" />

            {/* Center Scalloped Notch SVG: 110px wide with ultra-smooth cubic easing */}
            <div className="w-[110px] h-[60px] shrink-0 relative -mx-[0.5px]">
              <svg
                viewBox="0 0 110 60"
                className="w-full h-full block"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Solid White Fill extending to bottom of bar */}
                <path
                  d="M 0 0 
                     C 14 0, 21 2.5, 27 8.5 
                     C 34 16, 44 31, 55 31 
                     C 66 31, 76 16, 83 8.5 
                     C 89 2.5, 96 0, 110 0 
                     L 110 60 
                     L 0 60 
                     Z"
                  fill="white"
                />
                {/* Top Border Line following the curve */}
                <path
                  d="M 0 0.5 
                     C 14 0.5, 21 3, 27 9 
                     C 34 16.5, 44 31.5, 55 31.5 
                     C 66 31.5, 76 16.5, 83 9 
                     C 89 3, 96 0.5, 110 0.5"
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            {/* Right White Wing extending 100vw to the right */}
            <div className="w-[100vw] bg-white border-t border-slate-200 shrink-0" />
          </div>
        </div>

        {/* Safe-Area Bottom Fill */}
        <div className="flex-1 bg-white" />
      </div>

      {/* ── 2. Floating Circular Active Button (Moves smoothly across the 5 tabs) ── */}
      <div
        className="absolute top-0 z-20 pointer-events-auto will-change-transform transition-all duration-[420ms] ease-[cubic-bezier(0.25,1,0.5,1)]"
        style={{
          left: `${(activeIndex + 0.5) * 20}%`,
          transform: "translate3d(-50%, 0, 0)",
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (activeItem.id === "cart") {
              if (isCartOpen && onCloseCart) {
                onCloseCart();
              } else if (activeItem.onClick) {
                activeItem.onClick();
              }
            } else if (activeItem.onClick) {
              activeItem.onClick();
            }
          }}
          {...(activeItem.id === "cart"
            ? { "data-cart-target": "true", id: "mobile-active-cart-btn" }
            : {})}
          aria-label={`Active Tab: ${activeItem.label}`}
          className={`absolute ${
            activeItem.id === "cart" ? "top-[4px]" : "-top-[24px]"
          } -translate-x-1/2 left-1/2 w-[48px] h-[48px] rounded-full bg-gradient-to-tr from-[#0A233F] via-[#12365D] to-[#2563EB] text-white flex items-center justify-center shadow-[0_8px_22px_rgba(10,35,63,0.28)] hover:shadow-[0_10px_26px_rgba(37,99,235,0.38)] active:scale-95 transition-all duration-200 cursor-pointer group`}
        >
          {/* Subtle inner top glow */}
          <span className="absolute inset-0 rounded-full bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />

          {/* Active Tab Icon with smooth animated transition */}
          <ActiveIcon
            key={activeItem.id}
            className="w-5 h-5 text-white stroke-[2.4] transition-all duration-300 group-hover:scale-110"
          />

          {/* Badge on active button if applicable (e.g. cart or wishlist) */}
          {activeItem.badge !== null && activeItem.badge !== undefined && (
            <span className="absolute -top-1 -right-1 z-20 bg-[#FFC20E] text-slate-950 font-black text-[10px] min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-md ring-2 ring-white transition-transform duration-200">
              {activeItem.badge > 99 ? "99+" : activeItem.badge}
            </span>
          )}
        </button>
      </div>

      {/* ── 3. Interactive Navigation Items ── */}
      <div className="relative z-10 flex items-center justify-around w-full h-[60px] px-1">
        {navItems.map((item, index) => {
          const Icon = item.icon;
          const isActive = activeIndex === index;

          const content = (
            <div className="flex flex-col items-center justify-center py-1 relative w-full">
              {/* Icon (fades out and floats up when active since it's displayed in the circle) */}
              <div
                className={`relative transition-all duration-200 ${
                  isActive
                    ? "opacity-0 -translate-y-2 pointer-events-none scale-75"
                    : "opacity-100 translate-y-0"
                }`}
              >
                <Icon className="w-5 h-5 text-slate-500 hover:text-slate-900 transition-colors" />

                {item.badge !== null && item.badge !== undefined && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 ${item.badgeColor} text-[9px] font-black min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center shadow-xs ring-1 ring-white animate-in zoom-in-75`}
                  >
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </div>

              {/* Label (hidden on active Cart tab so icon sits deeper without overlapping sticky checkout bar) */}
              {!(isActive && item.id === "cart") && (
                <span
                  className={`text-[10px] tracking-tight leading-none transition-all duration-200 ${
                    isActive
                      ? "font-bold text-[#2563EB] mt-3.5 scale-105"
                      : "font-semibold text-slate-500 mt-1"
                  }`}
                >
                  {item.label}
                </span>
              )}
            </div>
          );

          if (item.onClick) {
            return (
              <button
                key={item.id}
                type="button"
                {...(item.id === "cart"
                  ? { "data-cart-target": "true", id: "mobile-bottom-cart-btn" }
                  : {})}
                onClick={() => {
                  if (item.id === "cart" && isCartOpen && onCloseCart) {
                    onCloseCart();
                  } else if (item.onClick) {
                    item.onClick();
                  }
                }}
                className="flex-1 flex items-center justify-center cursor-pointer select-none active:scale-95 transition-transform"
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={item.id}
              href={item.href!}
              onClick={() => {
                if (onCloseCart) onCloseCart();
              }}
              className="flex-1 flex items-center justify-center select-none active:scale-95 transition-transform"
            >
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
};
