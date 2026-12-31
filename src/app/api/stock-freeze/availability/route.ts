import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  expireOverdueReservations,
  getAvailableStockSummary,
} from "@/lib/stockFreezeEngine";

// GET /api/stock-freeze/availability?storeId=...&productIds=a,b,c
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const [admin, staff] = await Promise.all([
    getAuthenticatedAdmin(),
    getAuthenticatedStaff(),
  ]);
  if (!admin && !staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 403, headers },
    );
  }
  if (!isDatabaseAvailable()) {
    return NextResponse.json({ success: true, data: {} }, { headers });
  }

  try {
    await expireOverdueReservations({ silent: true }).catch(() => {});
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get("storeId")?.trim() || staff?.storeId || "";
    const productIds = (searchParams.get("productIds") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (!storeId || productIds.length === 0) {
      return NextResponse.json({ success: true, data: {} }, { headers });
    }

    const storeRow = await db.store.findFirst({
      where: {
        OR: [
          { id: storeId },
          { code: { equals: storeId, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    const resolvedStoreId = storeRow?.id || storeId;

    const map = await getAvailableStockSummary(resolvedStoreId, productIds);
    return NextResponse.json(
      {
        success: true,
        data: Object.fromEntries(map.entries()),
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to load availability.",
      },
      { status: 500, headers },
    );
  }
}
