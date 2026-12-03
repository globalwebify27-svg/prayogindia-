/**
 * Safely reads and concatenates JSON arrays from localStorage keys on the client.
 * Returns an empty array on SSR or malformed payloads.
 */
export function readLocalStorageArrays<T = Record<string, unknown>>(
  keys: string[] = ["prayog_placed_orders", "prayog_walkin_orders"],
): T[] {
  if (typeof window === "undefined") return [];
  const results: T[] = [];
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        results.push(...(parsed as T[]));
      }
    } catch {
      // Ignore malformed localStorage entries
    }
  }
  return results;
}
