import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  expireOverdueReservations,
  getAvailableStockSummary,
} from "@/lib/stockFreezeEngine";

// GET /api/stock-freeze/[id] — Full request detail, live stock, reservations & audit logs
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    await expireOverdueReservations({ silent: true }).catch(() => {});
    const { id } = await params;

    const record = await db.stockFreezeRequest.findFirst({
      where: {
        OR: [{ id }, { requestNumber: id }],
      },
      include: {
        quotation: {
          select: {
            id: true,
            quoteNumber: true,
            companyName: true,
            status: true,
            grandTotal: true,
          },
        },
        store: { select: { id: true, name: true, code: true } },
        requestedBy: { select: { id: true, name: true, role: true, username: true } },
        reviewedBy: { select: { id: true, name: true, role: true } },
        items: { orderBy: { createdAt: "asc" } },
        reservations: { orderBy: { createdAt: "desc" } },
        logs: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!record) {
      return NextResponse.json(
        { success: false, message: "Stock freeze request not found." },
        { status: 404, headers },
      );
    }

    // RBAC check
    const isSuperAdmin = !staff || staff.role === "SUPER_ADMIN";
    const isBranchManager =
      staff?.role === "STORE_MANAGER" && staff.storeId === record.storeId;
    if (!isSuperAdmin && !isBranchManager && staff?.id !== record.requestedById) {
      return NextResponse.json(
        { success: false, message: "Forbidden" },
        { status: 403, headers },
      );
    }

    const stockMap = await getAvailableStockSummary(
      record.storeId,
      record.items.map((it) => it.productId),
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          ...record,
          items: record.items.map((it) => {
            const live = stockMap.get(it.productId);
            return {
              ...it,
              livePhysicalStock: live?.physicalStock ?? it.physicalStockSnapshot,
              liveReservedStock: live?.reservedStock ?? 0,
              liveAvailableStock: live?.availableStock ?? it.availableStockSnapshot,
            };
          }),
        },
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to load request.",
      },
      { status: 500, headers },
    );
  }
}
