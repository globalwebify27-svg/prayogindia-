import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { getStockFreezeSummary } from "@/lib/stockFreezeEngine";

// GET /api/stock-freeze/summary — Badge counts & recent stock freeze notifications
export async function GET() {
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
    return NextResponse.json(
      {
        success: true,
        data: {
          pendingCount: 0,
          activeReservations: 0,
          nearingExpiryCount: 0,
          totalReservedUnits: 0,
          notifications: [],
        },
      },
      { headers },
    );
  }

  try {
    const isSuperAdmin = !staff || staff.role === "SUPER_ADMIN";
    const summary = await getStockFreezeSummary({
      role: isSuperAdmin ? "SUPER_ADMIN" : String(staff?.role),
      staffId: staff?.id,
      storeId: staff?.storeId || undefined,
    });

    const notifications = await db.stockReservationLog.findMany({
      where: isSuperAdmin
        ? { isReadByAdmin: false }
        : {
            isReadBySalesman: false,
            request: { requestedById: staff?.id || "" },
          },
      include: {
        request: {
          select: {
            id: true,
            requestNumber: true,
            companyName: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          ...summary,
          unreadNotificationCount: notifications.length,
          notifications,
        },
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to load summary.",
      },
      { status: 500, headers },
    );
  }
}
