import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  QUOTATION_ADMIN_INCLUDE,
  getLatestQuotationEventId,
} from "@/lib/quotationEvents";

export const dynamic = "force-dynamic";

// GET /api/admin/quotations/delta?afterEventId=123
// Returns ONLY quotations created, updated, or deleted after the given monotonic event cursor.
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff =
    (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database unavailable" },
      { status: 503, headers },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawCursor = searchParams.get("afterEventId") || "0";
    const parsedCursor = Number.parseInt(rawCursor, 10);
    const afterEventId = Number.isFinite(parsedCursor) && parsedCursor >= 0 ? parsedCursor : 0;

    // Multi-store scoping
    let storeIds: string[] | null = null;
    if (
      "role" in staff &&
      staff.role === "STORE_MANAGER" &&
      "storeId" in staff &&
      staff.storeId
    ) {
      storeIds = [staff.storeId];
    }

    const where: Prisma.QuotationEventWhereInput = {
      id: { gt: afterEventId },
      ...(storeIds ? { storeId: { in: storeIds } } : {}),
    };

    const rawEvents = await db.quotationEvent.findMany({
      where,
      orderBy: { id: "asc" },
      take: 100,
    });

    if (rawEvents.length === 0) {
      const latestCursor =
        afterEventId === 0 ? await getLatestQuotationEventId(storeIds) : afterEventId;
      return NextResponse.json(
        {
          success: true,
          data: {
            events: [],
            cursor: latestCursor,
            hasMore: false,
          },
        },
        { headers },
      );
    }

    const newCursor = rawEvents[rawEvents.length - 1].id;
    const hasMore = rawEvents.length === 100;

    // Hydrate only quotations that were CREATED or UPDATED
    const idsToFetch = Array.from(
      new Set(
        rawEvents
          .filter((ev) => ev.type !== "DELETED")
          .map((ev) => ev.quotationId),
      ),
    );

    const fetchedQuotations =
      idsToFetch.length > 0
        ? await db.quotation.findMany({
            where: { id: { in: idsToFetch } },
            include: QUOTATION_ADMIN_INCLUDE,
          })
        : [];

    const quoteMap = new Map(fetchedQuotations.map((q) => [q.id, q]));

    // Deduplicate consecutive events for the same quotation (keep highest eventId)
    const latestByQuote = new Map<
      string,
      {
        eventId: number;
        type: "CREATED" | "UPDATED" | "DELETED";
        quotationId: string;
        quoteNumber: string | null;
        storeId: string | null;
        payload: unknown;
        createdAt: string;
        quotation: unknown;
      }
    >();

    for (const ev of rawEvents) {
      latestByQuote.set(ev.quotationId, {
        eventId: ev.id,
        type: ev.type,
        quotationId: ev.quotationId,
        quoteNumber: ev.quoteNumber,
        storeId: ev.storeId,
        payload: ev.payload,
        createdAt: ev.createdAt.toISOString(),
        quotation: ev.type === "DELETED" ? null : quoteMap.get(ev.quotationId) || null,
      });
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          events: Array.from(latestByQuote.values()).sort(
            (a, b) => a.eventId - b.eventId,
          ),
          cursor: newCursor,
          hasMore,
        },
      },
      { headers },
    );
  } catch (err) {
    console.error("[GET /api/admin/quotations/delta] Error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to fetch quotation delta" },
      { status: 500, headers },
    );
  }
}
