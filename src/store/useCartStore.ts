import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Product, ProductVariant, getProductStock } from "@/data/mockData";
import { CartItem, CartNotificationData } from "./types";
import { haptic } from "@/utils/haptics";
import { useUIStore } from "./useUIStore";
import { safeJSONStorage, safeLocalStorage } from "./storage";

const CART_STORAGE_KEY = "prayog_cart";

interface ServerCartItem {
  id: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  product?: Product;
  variant?: ProductVariant;
}

interface CartState {
  cart: CartItem[];
  cartNotification: CartNotificationData | null;
  _hasHydrated: boolean;
  _syncedUserId: string | null;
  _isSyncing: boolean;
  setHasHydrated: (val: boolean) => void;
  addToCart: (
    product: Product,
    variant?: ProductVariant,
    quantity?: number,
    options?: { openDrawer?: boolean }
  ) => void;
  removeFromCart: (productId: string, variantId?: string) => void;
  updateQuantity: (
    productId: string,
    delta: number,
    variantId?: string
  ) => void;
  clearCart: () => void;
  dismissCartNotification: () => void;
  mergeGuestCart: (guestCart: CartItem[]) => void;
  syncFromServer: (userId: string, guestItems?: CartItem[]) => Promise<void>;
  resetLocalCart: () => void;
}

let activeCartSyncPromise: Promise<void> | null = null;
let activeCartSyncUserId: string | null = null;

function mapServerCartItems(items: ServerCartItem[]): CartItem[] {
  return items
    .filter((it) => Boolean(it && it.product))
    .map((it) => ({
      product: it.product as Product,
      variant: it.variant,
      quantity: Math.max(1, Number(it.quantity) || 1),
      ...(it.id ? { serverItemId: it.id } : {}),
    })) as CartItem[];
}

function readPersistedGuestCart(): CartItem[] {
  try {
    const raw = safeLocalStorage.getItem(CART_STORAGE_KEY);
    if (typeof raw !== "string" || !raw) return [];
    const parsed = JSON.parse(raw) as { state?: { cart?: CartItem[] } };
    return Array.isArray(parsed?.state?.cart) ? parsed.state.cart : [];
  } catch {
    return [];
  }
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      cart: [],
      cartNotification: null,
      _hasHydrated: false,
      _syncedUserId: null,
      _isSyncing: false,

      setHasHydrated: (val: boolean) => {
        set({ _hasHydrated: val });
      },

      addToCart: (
        product: Product,
        variant?: ProductVariant,
        quantity = 1,
        options?: { openDrawer?: boolean }
      ) => {
        const maxStock = getProductStock(product, variant);
        if (maxStock <= 0) {
          useUIStore.getState().showToast({
            type: "error",
            title: "Out of Stock",
            message: `${product.name} is currently out of stock.`,
            duration: 2500,
          });
          return;
        }

        const prev = get().cart;
        const existingIdx = prev.findIndex(
          (item) =>
            item.product.id === product.id && item.variant?.id === variant?.id
        );

        let updated: CartItem[];
        let addedQty = Math.min(quantity, maxStock);
        if (existingIdx > -1) {
          const currentQty = prev[existingIdx].quantity;
          if (currentQty >= maxStock) {
            useUIStore.getState().showToast({
              type: "error",
              title: `Only ${maxStock} units available in stock`,
              message: `You already have all available units of ${product.name} in your cart.`,
              duration: 2500,
            });
            return;
          }
          const cappedQty = Math.min(currentQty + quantity, maxStock);
          addedQty = cappedQty - currentQty;
          updated = [...prev];
          updated[existingIdx] = {
            ...updated[existingIdx],
            quantity: cappedQty,
          };
        } else {
          updated = [...prev, { product, variant, quantity: addedQty }];
        }

        haptic.success();
        set({ cart: updated });
        if (options?.openDrawer !== false) {
          useUIStore.getState().openCart();
        } else {
          useUIStore.getState().closeCart();
        }

        useUIStore.getState().showToast({
          type: "success",
          title: "Product added to cart!",
          message: product.name,
          product,
          iconType: "cart-add",
          duration: 2000,
        });

        // Persist to PostgreSQL when authenticated
        if (get()._syncedUserId && addedQty > 0) {
          fetch("/api/cart/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              productId: product.id,
              variantId: variant?.id || null,
              quantity: addedQty,
            }),
          })
            .then(async (res) => {
              if (res.status === 401) {
                set({ _syncedUserId: null });
                return;
              }
              if (res.ok) {
                const json = await res.json();
                const serverId = json?.data?.id as string | undefined;
                if (serverId) {
                  set((state) => ({
                    cart: state.cart.map((item) =>
                      item.product.id === product.id &&
                      item.variant?.id === variant?.id
                        ? ({ ...item, serverItemId: serverId } as CartItem)
                        : item
                    ),
                  }));
                }
              }
            })
            .catch(() => {
              // Keep optimistic UI state on transient network errors
            });
        }
      },

      dismissCartNotification: () => {
        set({ cartNotification: null });
      },

      removeFromCart: (productId: string, variantId?: string) => {
        haptic.light();
        const target = get().cart.find(
          (item) =>
            item.product.id === productId &&
            (!variantId || item.variant?.id === variantId)
        ) as (CartItem & { serverItemId?: string }) | undefined;

        set((state) => ({
          cart: state.cart.filter(
            (item) =>
              !(
                item.product.id === productId &&
                (!variantId || item.variant?.id === variantId)
              )
          ),
        }));

        if (get()._syncedUserId) {
          const itemKey = target?.serverItemId || productId;
          const qs = variantId
            ? `?variantId=${encodeURIComponent(variantId)}`
            : "";
          fetch(`/api/cart/items/${encodeURIComponent(itemKey)}${qs}`, {
            method: "DELETE",
          })
            .then((res) => {
              if (res.status === 401) set({ _syncedUserId: null });
            })
            .catch(() => {});
        }
      },

      updateQuantity: (
        productId: string,
        delta: number,
        variantId?: string
      ) => {
        haptic.selection();
        let hitStockLimit = false;
        let limitStock = 0;
        let targetServerId: string | undefined;
        let targetNewQty: number | null = null;

        set((state) => ({
          cart: state.cart
            .map((item) => {
              if (
                item.product.id === productId &&
                (!variantId || item.variant?.id === variantId)
              ) {
                targetServerId = (item as CartItem & { serverItemId?: string })
                  .serverItemId;
                const maxStock = getProductStock(item.product, item.variant);
                if (delta > 0 && item.quantity >= maxStock) {
                  hitStockLimit = true;
                  limitStock = maxStock;
                  return item;
                }
                const newQty =
                  delta > 0
                    ? Math.min(item.quantity + delta, maxStock)
                    : item.quantity + delta;
                targetNewQty = newQty;
                return newQty > 0 ? { ...item, quantity: newQty } : null;
              }
              return item;
            })
            .filter(Boolean) as CartItem[],
        }));

        if (hitStockLimit) {
          useUIStore.getState().showToast({
            title: `Only ${limitStock} units available in stock`,
            type: "error",
            duration: 2500,
          });
          return;
        }

        if (get()._syncedUserId && targetNewQty !== null) {
          const itemKey = targetServerId || productId;
          if (targetNewQty <= 0) {
            const qs = variantId
              ? `?variantId=${encodeURIComponent(variantId)}`
              : "";
            fetch(`/api/cart/items/${encodeURIComponent(itemKey)}${qs}`, {
              method: "DELETE",
            })
              .then((res) => {
                if (res.status === 401) set({ _syncedUserId: null });
              })
              .catch(() => {});
          } else {
            fetch(`/api/cart/items/${encodeURIComponent(itemKey)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                quantity: targetNewQty,
                ...(variantId ? { variantId } : {}),
              }),
            })
              .then((res) => {
                if (res.status === 401) set({ _syncedUserId: null });
              })
              .catch(() => {});
          }
        }
      },

      clearCart: () => {
        set({ cart: [] });
        if (get()._syncedUserId) {
          fetch("/api/cart", { method: "DELETE" })
            .then((res) => {
              if (res.status === 401) set({ _syncedUserId: null });
            })
            .catch(() => {});
        }
      },

      mergeGuestCart: (guestCart: CartItem[]) => {
        set((state) => {
          const merged = [...state.cart];
          guestCart.forEach((gItem) => {
            if (!gItem || !gItem.product) return;
            const maxStock = getProductStock(gItem.product, gItem.variant);
            if (maxStock <= 0) return;

            const idx = merged.findIndex(
              (m) =>
                m.product.id === gItem.product.id &&
                m.variant?.id === gItem.variant?.id
            );
            if (idx > -1) {
              const cappedQty = Math.min(
                merged[idx].quantity + (gItem.quantity || 1),
                maxStock
              );
              merged[idx] = {
                ...merged[idx],
                quantity: cappedQty,
              };
            } else {
              const cappedQty = Math.min(gItem.quantity || 1, maxStock);
              merged.push({
                ...gItem,
                quantity: cappedQty,
              });
            }
          });
          return { cart: merged };
        });
      },

      syncFromServer: async (userId: string, guestItems?: CartItem[]) => {
        if (!userId) return;
        // Deduplicate concurrent syncs for the same user
        if (activeCartSyncPromise && activeCartSyncUserId === userId) {
          return activeCartSyncPromise;
        }

        const alreadySyncedSameUser = get()._syncedUserId === userId;
        const guestPayload = (
          guestItems !== undefined
            ? guestItems
            : alreadySyncedSameUser
              ? []
              : readPersistedGuestCart()
        )
          .filter((it) => Boolean(it?.product?.id))
          .map((it) => ({
            productId: it.product.id,
            variantId: it.variant?.id || null,
            quantity: Math.max(1, Number(it.quantity) || 1),
          }));

        activeCartSyncUserId = userId;
        set({ _isSyncing: true });

        activeCartSyncPromise = (async () => {
          try {
            const res =
              guestPayload.length > 0
                ? await fetch("/api/cart", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ items: guestPayload }),
                  })
                : await fetch("/api/cart", { cache: "no-store" });

            if (!res.ok) {
              if (res.status === 401) {
                set({ _syncedUserId: null });
              }
              return;
            }

            const json = await res.json();
            if (json?.success && Array.isArray(json?.data?.items)) {
              const dbCart = mapServerCartItems(json.data.items);
              set({ cart: dbCart, _syncedUserId: userId });
              // Clear guest localStorage once synced to PostgreSQL so accounts never leak data
              safeLocalStorage.removeItem(CART_STORAGE_KEY);
            }
          } catch (err) {
            console.warn("[CartStore] syncFromServer error:", err);
          } finally {
            set({ _isSyncing: false });
            activeCartSyncPromise = null;
            activeCartSyncUserId = null;
          }
        })();

        return activeCartSyncPromise;
      },

      resetLocalCart: () => {
        activeCartSyncPromise = null;
        activeCartSyncUserId = null;
        set({ cart: [], _syncedUserId: null, _isSyncing: false });
        safeLocalStorage.removeItem(CART_STORAGE_KEY);
      },
    }),
    {
      name: CART_STORAGE_KEY,
      version: 1,
      storage: safeJSONStorage,
      // Only persist guest cart in localStorage; authenticated carts live strictly in PostgreSQL
      partialize: (state) => ({
        cart: state._syncedUserId ? [] : state.cart,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as { cart?: unknown } | null;
        if (version === 0 || !state || !Array.isArray(state.cart)) {
          return { cart: [], _hasHydrated: true } as unknown as CartState;
        }
        return state as unknown as CartState;
      },
    }
  )
);

// ── Fine-grained pure selectors for high-performance subscriptions
export const selectCartCount = (state: CartState): number =>
  state.cart.reduce((sum, item) => sum + item.quantity, 0);

export const selectCartSubtotal = (state: CartState): number =>
  state.cart.reduce((sum, item) => {
    const price = item.variant ? item.variant.price : item.product.price;
    return sum + price * item.quantity;
  }, 0);

export const selectCartItems = (state: CartState): CartItem[] => state.cart;

export const selectIsCartHydrated = (state: CartState): boolean =>
  state._hasHydrated;
