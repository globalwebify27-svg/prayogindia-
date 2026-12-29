import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Product } from "@/data/mockData";
import { haptic } from "@/utils/haptics";
import { useUIStore } from "./useUIStore";
import { useCartStore } from "./useCartStore";
import { safeJSONStorage, safeLocalStorage } from "./storage";

const WISHLIST_STORAGE_KEY = "prayog_wishlist";

interface WishlistState {
  wishlist: Product[];
  _hasHydrated: boolean;
  _syncedUserId: string | null;
  _isSyncing: boolean;
  setHasHydrated: (val: boolean) => void;
  toggleWishlist: (product: Product) => void;
  moveToCart: (product: Product) => void;
  moveToWishlist: (product: Product, variantId?: string) => void;
  isWishlisted: (productId: string) => boolean;
  syncFromServer: (userId: string, guestItems?: Product[]) => Promise<void>;
  resetLocalWishlist: () => void;
}

let activeWishlistSyncPromise: Promise<void> | null = null;
let activeWishlistSyncUserId: string | null = null;

function readPersistedGuestWishlist(): Product[] {
  try {
    const raw = safeLocalStorage.getItem(WISHLIST_STORAGE_KEY);
    if (typeof raw !== "string" || !raw) return [];
    const parsed = JSON.parse(raw) as { state?: { wishlist?: Product[] } };
    return Array.isArray(parsed?.state?.wishlist) ? parsed.state.wishlist : [];
  } catch {
    return [];
  }
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      wishlist: [],
      _hasHydrated: false,
      _syncedUserId: null,
      _isSyncing: false,

      setHasHydrated: (val: boolean) => {
        set({ _hasHydrated: val });
      },

      isWishlisted: (productId: string) => {
        return get().wishlist.some((p) => p.id === productId);
      },

      toggleWishlist: (product: Product) => {
        haptic.success();
        const prev = get().wishlist;
        const exists = prev.some((p) => p.id === product.id);
        const syncedUserId = get()._syncedUserId;

        if (exists) {
          const nextList = prev.filter((p) => p.id !== product.id);
          set({ wishlist: nextList });

          useUIStore.getState().showToast({
            type: "info",
            title: "Removed from Wishlist",
            message: product.name,
            product,
            count: nextList.length,
            iconType: "wishlist-remove",
          });

          if (syncedUserId) {
            fetch(`/api/wishlist/items/${encodeURIComponent(product.id)}`, {
              method: "DELETE",
            })
              .then((res) => {
                if (res.status === 401) set({ _syncedUserId: null });
              })
              .catch(() => {});
          }
        } else {
          const nextList = [...prev, product];
          set({ wishlist: nextList });

          useUIStore.getState().showToast({
            type: "success",
            title: "Saved to Wishlist",
            message: product.name,
            actionLabel: "View Wishlist",
            actionHref: "/wishlist",
            product,
            count: nextList.length,
            iconType: "wishlist-add",
          });

          if (syncedUserId) {
            fetch("/api/wishlist/items", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ productId: product.id }),
            })
              .then((res) => {
                if (res.status === 401) set({ _syncedUserId: null });
              })
              .catch(() => {});
          }
        }
      },

      moveToCart: (product: Product) => {
        useCartStore.getState().addToCart(product);
      },

      moveToWishlist: (product: Product, variantId?: string) => {
        useCartStore.getState().removeFromCart(product.id, variantId);
        const prev = get().wishlist;
        if (!prev.some((p) => p.id === product.id)) {
          const nextList = [...prev, product];
          set({ wishlist: nextList });

          useUIStore.getState().showToast({
            type: "success",
            title: "Saved to Wishlist",
            message: product.name,
            actionLabel: "View Wishlist",
            actionHref: "/wishlist",
            product,
            count: nextList.length,
            iconType: "wishlist-add",
          });

          if (get()._syncedUserId) {
            fetch("/api/wishlist/items", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ productId: product.id }),
            })
              .then((res) => {
                if (res.status === 401) set({ _syncedUserId: null });
              })
              .catch(() => {});
          }
        }
      },

      syncFromServer: async (userId: string, guestItems?: Product[]) => {
        if (!userId) return;
        if (activeWishlistSyncPromise && activeWishlistSyncUserId === userId) {
          return activeWishlistSyncPromise;
        }

        const alreadySyncedSameUser = get()._syncedUserId === userId;
        const guestIds = Array.from(
          new Set(
            (guestItems !== undefined
              ? guestItems
              : alreadySyncedSameUser
                ? []
                : readPersistedGuestWishlist()
            )
              .map((p) => p?.id)
              .filter((id): id is string => Boolean(id)),
          ),
        );

        activeWishlistSyncUserId = userId;
        set({ _isSyncing: true });

        activeWishlistSyncPromise = (async () => {
          try {
            const res =
              guestIds.length > 0
                ? await fetch("/api/wishlist", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ productIds: guestIds }),
                  })
                : await fetch("/api/wishlist", { cache: "no-store" });

            if (!res.ok) {
              if (res.status === 401) {
                set({ _syncedUserId: null });
              }
              return;
            }

            const json = await res.json();
            if (json?.success && Array.isArray(json?.data?.items)) {
              set({
                wishlist: json.data.items as Product[],
                _syncedUserId: userId,
              });
              // Clear guest localStorage once synced to PostgreSQL so accounts never leak data
              safeLocalStorage.removeItem(WISHLIST_STORAGE_KEY);
            }
          } catch (err) {
            console.warn("[WishlistStore] syncFromServer error:", err);
          } finally {
            set({ _isSyncing: false });
            activeWishlistSyncPromise = null;
            activeWishlistSyncUserId = null;
          }
        })();

        return activeWishlistSyncPromise;
      },

      resetLocalWishlist: () => {
        activeWishlistSyncPromise = null;
        activeWishlistSyncUserId = null;
        set({ wishlist: [], _syncedUserId: null, _isSyncing: false });
        safeLocalStorage.removeItem(WISHLIST_STORAGE_KEY);
      },
    }),
    {
      name: WISHLIST_STORAGE_KEY,
      version: 1,
      storage: safeJSONStorage,
      // Only persist guest wishlist in localStorage; authenticated wishlists live strictly in PostgreSQL
      partialize: (state) => ({
        wishlist: state._syncedUserId ? [] : state.wishlist,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as { wishlist?: unknown } | null;
        if (version === 0 || !state || !Array.isArray(state.wishlist)) {
          return {
            wishlist: [],
            _hasHydrated: true,
          } as unknown as WishlistState;
        }
        return state as unknown as WishlistState;
      },
    }
  )
);

// ── Fine-grained pure selectors for high-performance subscriptions
export const selectWishlist = (state: WishlistState): Product[] =>
  state.wishlist;

export const selectWishlistCount = (state: WishlistState): number =>
  state.wishlist.length;

export const selectIsProductWishlisted =
  (productId: string) =>
  (state: WishlistState): boolean =>
    state.wishlist.some((p) => p.id === productId);

export const selectIsWishlistHydrated = (state: WishlistState): boolean =>
  state._hasHydrated;
