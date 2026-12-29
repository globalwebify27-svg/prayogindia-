import { create } from "zustand";
import { CustomerUser } from "./types";
import { CustomerType } from "@/data/customerTypes";
import { useCartStore } from "./useCartStore";
import { useWishlistStore } from "./useWishlistStore";

interface AuthState {
  user: CustomerUser | null;
  isLoggedIn: boolean;
  loginUser: (user: CustomerUser) => void;
  logoutUser: () => void;
  updateUser: (data: Partial<CustomerUser>) => void;
  setCustomerType: (type: CustomerType) => void;
  redeemRewardPoints: (pointsToRedeem: number) => number;
  initSession: () => Promise<void>;
}

let activeInitSessionPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoggedIn: false,

  loginUser: (userData: CustomerUser) => {
    const prevUserId = get().user?.id;
    set({ user: userData, isLoggedIn: true });

    if (userData.id) {
      // Snapshot ONLY genuine guest items (never leak a previous logged-in user's cart/wishlist into another user)
      const isSwitchingUser = Boolean(prevUserId && prevUserId !== userData.id);
      const guestCart =
        isSwitchingUser || useCartStore.getState()._syncedUserId
          ? []
          : useCartStore.getState().cart;
      const guestWishlist =
        isSwitchingUser || useWishlistStore.getState()._syncedUserId
          ? []
          : useWishlistStore.getState().wishlist;

      if (isSwitchingUser) {
        useCartStore.getState().resetLocalCart();
        useWishlistStore.getState().resetLocalWishlist();
      }

      void Promise.all([
        useCartStore.getState().syncFromServer(userData.id, guestCart),
        useWishlistStore.getState().syncFromServer(userData.id, guestWishlist),
      ]);
    }
  },

  logoutUser: () => {
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    // Clear browser-side state & localStorage so no user data leaks across accounts.
    // Never calls DELETE /api/cart or DELETE /api/wishlist — DB data stays safely persisted.
    useCartStore.getState().resetLocalCart();
    useWishlistStore.getState().resetLocalWishlist();
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("prayog_saved_addresses");
      } catch {}
    }
    set({ user: null, isLoggedIn: false });
  },

  updateUser: (data: Partial<CustomerUser>) => {
    set((state) => ({
      user: state.user ? { ...state.user, ...data } : null,
      isLoggedIn: !!state.user,
    }));
  },

  setCustomerType: (type: CustomerType) => {
    set((state) => ({
      user: state.user
        ? { ...state.user, customerType: type }
        : {
            name: "Guest Customer",
            email: "guest@prayog.in",
            phone: "",
            customerType: type,
            rewardPoints: 0,
          },
      isLoggedIn: true,
    }));
  },

  redeemRewardPoints: (pointsToRedeem: number): number => {
    const user = get().user;
    if (!user || user.rewardPoints < pointsToRedeem) return 0;
    const discountAmount = pointsToRedeem * 0.5; // 1 point = ₹0.50
    set({
      user: { ...user, rewardPoints: user.rewardPoints - pointsToRedeem },
    });
    return discountAmount;
  },

  initSession: async () => {
    if (activeInitSessionPromise) return activeInitSessionPromise;

    activeInitSessionPromise = (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.success && data?.user?.id) {
          const userId = String(data.user.id);
          const prevUserId = get().user?.id;

          set({
            user: {
              id: userId,
              name: data.user.name,
              email: data.user.email,
              phone: data.user.phone || "",
              mobileVerified: Boolean(data.user.mobileVerified),
              customerType: data.user.customerType || "Registered Customer",
              companyName: data.user.companyName,
              gstin: data.user.gstin,
              rewardPoints:
                typeof data.user.rewardPoints === "number"
                  ? data.user.rewardPoints
                  : 0,
            },
            isLoggedIn: true,
          });

          const isSwitchingUser = Boolean(prevUserId && prevUserId !== userId);
          if (isSwitchingUser) {
            useCartStore.getState().resetLocalCart();
            useWishlistStore.getState().resetLocalWishlist();
          }

          await Promise.all([
            useCartStore.getState().syncFromServer(userId),
            useWishlistStore.getState().syncFromServer(userId),
          ]);
        }
      } catch {
        // Offline / guest session — stay safely on localStorage
      } finally {
        activeInitSessionPromise = null;
      }
    })();

    return activeInitSessionPromise;
  },
}));

// ── Fine-grained pure selectors
export const selectUser = (state: AuthState): CustomerUser | null => state.user;
export const selectIsLoggedIn = (state: AuthState): boolean => state.isLoggedIn;
export const selectRewardPoints = (state: AuthState): number =>
  state.user?.rewardPoints ?? 0;
