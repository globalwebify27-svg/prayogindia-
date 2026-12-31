/**
 * Shared in-memory cache registry for public storefront /api/products responses.
 * Kept outside route.ts so Next.js route exports remain valid while allowing
 * inventory/reservation engines to invalidate cached stock immediately.
 */

export const PRODUCTS_CACHE_TTL_MS = 120_000;

const productsApiCache = new Map<
  string,
  { payload: Record<string, unknown>; expiresAt: number }
>();

export function getCachedProductsApiPayload(
  key: string,
): Record<string, unknown> | null {
  const entry = productsApiCache.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    return entry.payload;
  }
  if (entry) {
    productsApiCache.delete(key);
  }
  return null;
}

export function setCachedProductsApiPayload(
  key: string,
  payload: Record<string, unknown>,
): void {
  productsApiCache.set(key, {
    payload,
    expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS,
  });
}

export function invalidateProductsApiCache(): void {
  productsApiCache.clear();
}
