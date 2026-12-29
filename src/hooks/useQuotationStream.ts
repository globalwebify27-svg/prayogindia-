"use client";

import { useEffect, useRef, useState, useCallback } from "react";

export type QuotationStreamEventType = "CREATED" | "UPDATED" | "DELETED";

export interface QuotationStreamEvent<T = unknown> {
  eventId: number;
  type: QuotationStreamEventType;
  quotationId: string;
  quoteNumber: string | null;
  storeId: string | null;
  payload: unknown;
  createdAt: string;
  quotation: T | null;
}

export type StreamConnectionStatus = "connecting" | "live" | "offline";

interface UseQuotationStreamOptions<T> {
  enabled: boolean;
  initialCursor: number;
  onEvent: (event: QuotationStreamEvent<T>) => void;
}

/**
 * Connects to authenticated SSE (/api/admin/quotations/stream) with:
 * - Monotonic cursor tracking (deduplicates & rejects out-of-order events)
 * - Delta sync recovery (/api/admin/quotations/delta) after tab wake or reconnect
 * - Automatic disconnect while tab is hidden (conserves DB/network resources)
 */
export function useQuotationStream<T = unknown>({
  enabled,
  initialCursor,
  onEvent,
}: UseQuotationStreamOptions<T>) {
  const [status, setStatus] = useState<StreamConnectionStatus>("connecting");
  const lastEventIdRef = useRef<number>(initialCursor);
  const onEventRef = useRef(onEvent);
  const esRef = useRef<EventSource | null>(null);
  const isRecoveringRef = useRef(false);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  // Keep cursor monotonically advancing when caller finishes initial/manual fetch
  useEffect(() => {
    if (initialCursor > lastEventIdRef.current) {
      lastEventIdRef.current = initialCursor;
    }
  }, [initialCursor]);

  const applyEvent = useCallback((ev: QuotationStreamEvent<T>) => {
    if (!ev || typeof ev.eventId !== "number") return;
    // Duplicate / out-of-order protection
    if (ev.eventId <= lastEventIdRef.current) return;
    lastEventIdRef.current = ev.eventId;
    onEventRef.current(ev);
  }, []);

  const syncDelta = useCallback(async () => {
    if (isRecoveringRef.current) return;
    isRecoveringRef.current = true;
    try {
      let hasMore = true;
      let safety = 0;
      while (hasMore && safety < 5) {
        safety += 1;
        const res = await fetch(
          `/api/admin/quotations/delta?afterEventId=${encodeURIComponent(String(lastEventIdRef.current))}`,
          { cache: "no-store" },
        );
        if (!res.ok) break;
        const json = await res.json();
        if (!json?.success || !json?.data) break;

        const events = Array.isArray(json.data.events)
          ? (json.data.events as QuotationStreamEvent<T>[])
          : [];
        for (const ev of events) {
          applyEvent(ev);
        }
        if (
          typeof json.data.cursor === "number" &&
          json.data.cursor > lastEventIdRef.current
        ) {
          lastEventIdRef.current = json.data.cursor;
        }
        hasMore = Boolean(json.data.hasMore);
      }
    } catch {
      // Safe no-op: UI keeps existing state on transient errors
    } finally {
      isRecoveringRef.current = false;
    }
  }, [applyEvent]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return;
    }

    let cancelled = false;

    const closeStream = () => {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };

    const connect = () => {
      if (cancelled || document.visibilityState === "hidden") return;
      closeStream();
      setStatus("connecting");

      const url = `/api/admin/quotations/stream?afterEventId=${encodeURIComponent(String(lastEventIdRef.current))}`;
      const es = new EventSource(url);
      esRef.current = es;

      es.addEventListener("connected", (e) => {
        if (cancelled) return;
        setStatus("live");
        try {
          const parsed = JSON.parse((e as MessageEvent).data) as { cursor?: number };
          if (
            typeof parsed.cursor === "number" &&
            parsed.cursor > lastEventIdRef.current
          ) {
            lastEventIdRef.current = parsed.cursor;
          }
        } catch {
          // ignore malformed event
        }
      });

      es.addEventListener("quotation", (e) => {
        if (cancelled) return;
        try {
          const ev = JSON.parse((e as MessageEvent).data) as QuotationStreamEvent<T>;
          applyEvent(ev);
        } catch {
          // ignore malformed payload
        }
      });

      es.onopen = () => {
        if (!cancelled) setStatus("live");
      };

      es.onerror = () => {
        if (!cancelled) setStatus("offline");
        // Native EventSource will auto-reconnect using server's retry: 3000 directive
      };
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        closeStream();
        setStatus("offline");
      } else {
        void syncDelta().finally(() => {
          connect();
        });
      }
    };

    const handleOnline = () => {
      void syncDelta().finally(() => {
        connect();
      });
    };

    connect();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      cancelled = true;
      closeStream();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [enabled, applyEvent, syncDelta]);

  return { status, syncDelta };
}
