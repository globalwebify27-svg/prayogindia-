import { useState, useEffect, useRef } from "react";
import { useDebounce } from "@/hooks/useDebounce";

export interface SearchSuggestionItem {
  id: string;
  slug: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  mrp?: number;
  rating?: number;
  inStock: boolean;
  image: string;
  brand?: string;
}

// Client-side in-memory cache to eliminate repeated network/DB requests during user typing/backspacing
const clientSearchCache = new Map<string, SearchSuggestionItem[]>();

export function useSearchSuggestions(query: string, delay: number = 300, limit: number = 5) {
  const trimmedQuery = query.trim();
  const debouncedQuery = useDebounce(trimmedQuery, delay);
  const [resolvedState, setResolvedState] = useState<{
    key: string;
    items: SearchSuggestionItem[];
  }>({ key: "", items: [] });
  const [fetchingKey, setFetchingKey] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const trimmedDebounced = debouncedQuery.trim();
  const activeKey = trimmedDebounced
    ? `${trimmedDebounced.toLowerCase()}__${limit}`
    : "";

  useEffect(() => {
    if (!trimmedQuery && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, [trimmedQuery]);

  useEffect(() => {
    if (!activeKey || !trimmedDebounced) {
      return;
    }

    if (clientSearchCache.has(activeKey)) {
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let cancelled = false;

    fetch(`/api/search?q=${encodeURIComponent(trimmedDebounced)}&limit=${limit}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Search request failed");
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        const items: SearchSuggestionItem[] =
          json?.success && Array.isArray(json.data) ? json.data : [];
        clientSearchCache.set(activeKey, items);
        setResolvedState({ key: activeKey, items });
      })
      .catch((err) => {
        if (!cancelled && err.name !== "AbortError") {
          console.warn("[useSearchSuggestions] fetch error:", err);
        }
      })
      .finally(() => {
        if (abortControllerRef.current === controller) {
          setFetchingKey((prev) => (prev === activeKey ? null : prev));
        }
      });

    Promise.resolve().then(() => {
      if (!cancelled) setFetchingKey(activeKey);
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeKey, trimmedDebounced, limit]);

  const cachedSuggestions = activeKey ? clientSearchCache.get(activeKey) : undefined;
  const suggestions = !trimmedQuery
    ? []
    : cachedSuggestions ?? (resolvedState.key === activeKey ? resolvedState.items : []);

  const isLoading =
    Boolean(trimmedQuery) &&
    !cachedSuggestions &&
    (trimmedQuery !== debouncedQuery || fetchingKey === activeKey);

  return {
    suggestions,
    isLoading,
    hasResults: suggestions.length > 0,
  };
}
