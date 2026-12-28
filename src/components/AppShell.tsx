"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Header } from "@/components/Header";
import { SuccessToast } from "@/components/SuccessToast";
import { MobileBottomNav } from "@/components/MobileBottomNav";

const FooterSection = dynamic(
  () => import("@/components/FooterSection").then((m) => m.FooterSection),
);

const CartDrawer = dynamic(
  () => import("@/components/CartDrawer").then((m) => m.CartDrawer),
  { ssr: false }
);
const B2BModal = dynamic(
  () => import("@/components/Modals").then((m) => m.B2BModal),
  { ssr: false }
);
const FloatingWhatsAppWidget = dynamic(
  () =>
    import("@/components/FloatingWhatsAppWidget").then(
      (m) => m.FloatingWhatsAppWidget
    ),
  { ssr: false }
);
import {
  useCartStore,
  useWishlistStore,
  useUIStore,
  selectCartCount,
  selectWishlistCount,
} from "@/store";
import { usePathname, useRouter } from "next/navigation";
import { haptic } from "@/utils/haptics";

export const AppShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [showFloatingWidget, setShowFloatingWidget] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowFloatingWidget(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  // ── Fine-grained Zustand store subscriptions
  const cart = useCartStore((s) => s.cart);
  const cartCount = useCartStore(selectCartCount);
  const wishlistCount = useWishlistStore(selectWishlistCount);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeFromCart = useCartStore((s) => s.removeFromCart);

  const toast = useUIStore((s) => s.toast);
  const dismissToast = useUIStore((s) => s.dismissToast);
  const isCartOpen = useUIStore((s) => s.isCartOpen);
  const openCart = useUIStore((s) => s.openCart);
  const closeCart = useUIStore((s) => s.closeCart);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const isB2BModalOpen = useUIStore((s) => s.isB2BModalOpen);
  const b2bInitialProduct = useUIStore((s) => s.b2bInitialProduct);
  const openB2BModal = useUIStore((s) => s.openB2BModal);
  const closeB2BModal = useUIStore((s) => s.closeB2BModal);

  const isIsolatedOperationsRoute =
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/login-staff") ||
    pathname?.startsWith("/store") ||
    pathname?.startsWith("/kiosk") ||
    pathname?.startsWith("/walk-in") ||
    pathname?.startsWith("/flutter-preview") ||
    pathname?.includes("/storemanager") ||
    pathname?.includes("/device");

  if (isIsolatedOperationsRoute) {
    return (
      <main className="flex-1 bg-[#0F172A] w-full max-w-full overflow-x-hidden">
        {children}
      </main>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 font-sans selection:bg-[#1E56A0] selection:text-white w-full max-w-full relative">
      <Header
        cartCount={cartCount}
        wishlistCount={wishlistCount}
        onOpenCart={() => {
          haptic.light();
          openCart();
        }}
        onOpenWishlist={() => {
          haptic.light();
          router.push("/wishlist");
        }}
        onOpenSearch={() => {}}
        onOpenB2BModal={() => {
          haptic.light();
          openB2BModal();
        }}
      />

      <main className="flex-1 w-full">
        {children}
      </main>

      <FooterSection />

      {showFloatingWidget &&
        pathname !== "/checkout" &&
        pathname !== "/login" &&
        pathname !== "/register" && <FloatingWhatsAppWidget />}

      {isCartOpen && (
        <CartDrawer
          isOpen={isCartOpen}
          onClose={closeCart}
          items={cart}
          onUpdateQuantity={(id, delta) => updateQuantity(id, delta)}
          onRemoveItem={(id) => removeFromCart(id)}
          onOpenB2BModal={() => {
            closeCart();
            openB2BModal();
          }}
        />
      )}

      {isB2BModalOpen && (
        <B2BModal
          isOpen={isB2BModalOpen}
          onClose={closeB2BModal}
          initialProduct={b2bInitialProduct || undefined}
        />
      )}

      <SuccessToast toast={toast} onClose={dismissToast} />

      <MobileBottomNav
        isCartOpen={isCartOpen}
        onCloseCart={closeCart}
        onOpenCart={() => {
          haptic.light();
          toggleCart();
        }}
      />
    </div>
  );
};
