import { Prisma } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import {
  QUOTATION_ADMIN_INCLUDE,
  getLatestQuotationEventId,
} from "@/lib/quotationEvents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const POLL_INTERVAL_MS = 2000;
const HEARTBEAT_INTERVAL_MS = 15000;

// GET /api/admin/quotations/stream — Authenticated Server-Sent Events backed by PostgreSQL Transactional Outbox
export async function GET(request: Request) {
  const staff =
    (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return new Response(
      JSON.stringify({ success: false, message: "Unauthorized" }),
      {
        status: 401,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  if (!isDatabaseAvailable()) {
    return new Response(
      JSON.stringify({ success: false, message: "Database unavailable" }),
      {
        status: 503,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  const { searchParams } = new URL(request.url);
  const headerLastId = request.headers.get("last-event-id");
  const queryLastId = searchParams.get("afterEventId");
  const rawCursor = headerLastId ?? queryLastId;

  // Store scoping for STORE_MANAGER
  const storeIds: string[] | null =
    "role" in staff &&
    staff.role === "STORE_MANAGER" &&
    "storeId" in staff &&
    staff.storeId
      ? [staff.storeId]
      : null;

  let cursor =
    rawCursor !== null && rawCursor !== ""
      ? Number.parseInt(rawCursor, 10)
      : NaN;

  if (!Number.isFinite(cursor) || cursor < 0) {
    cursor = await getLatestQuotationEventId(storeIds);
  }

  const encoder = new TextEncoder();
  let closed = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let isChecking = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (pollTimer) clearInterval(pollTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    pollTimer = null;
    heartbeatTimer = null;
  };

  const stream = new ReadableStream({
    start(controller) {
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      // Tell EventSource to reconnect automatically after 3s if dropped
      safeEnqueue(`retry: 3000\n`);
      safeEnqueue(
        `event: connected\ndata: ${JSON.stringify({ cursor, ts: Date.now() })}\n\n`,
      );

      const checkOutbox = async () => {
        if (closed || isChecking) return;
        isChecking = true;
        try {
          const where: Prisma.QuotationEventWhereInput = {
            id: { gt: cursor },
            ...(storeIds ? { storeId: { in: storeIds } } : {}),
          };

          const events = await db.quotationEvent.findMany({
            where,
            orderBy: { id: "asc" },
            take: 50,
          });

          if (events.length === 0 || closed) return;

          const idsToFetch = Array.from(
            new Set(
              events
                .filter((ev) => ev.type !== "DELETED")
                .map((ev) => ev.quotationId),
            ),
          );

          const quotes =
            idsToFetch.length > 0
              ? await db.quotation.findMany({
                  where: { id: { in: idsToFetch } },
                  include: QUOTATION_ADMIN_INCLUDE,
                })
              : [];
          const quoteMap = new Map(quotes.map((q) => [q.id, q]));

          for (const ev of events) {
            if (closed) break;
            const message = {
              eventId: ev.id,
              type: ev.type,
              quotationId: ev.quotationId,
              quoteNumber: ev.quoteNumber,
              storeId: ev.storeId,
              payload: ev.payload,
              createdAt: ev.createdAt.toISOString(),
              quotation:
                ev.type === "DELETED"
                  ? null
                  : quoteMap.get(ev.quotationId) || null,
            };
            safeEnqueue(
              `id: ${ev.id}\nevent: quotation\ndata: ${JSON.stringify(message)}\n\n`,
            );
            cursor = ev.id;
          }
        } catch (err) {
          console.warn("[SSE /api/admin/quotations/stream] Outbox read error:", err);
        } finally {
          isChecking = false;
        }
      };

      // Initial catch-up check if client passed a cursor
      void checkOutbox();

      pollTimer = setInterval(() => {
        void checkOutbox();
      }, POLL_INTERVAL_MS);

      heartbeatTimer = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, HEARTBEAT_INTERVAL_MS);

      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
