import { NextResponse } from "next/server";
import { isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { releaseStockFreezeReservation } from "@/lib/stockFreezeEngine";

// POST /api/stock-freeze/[id]/release — SUPER_ADMIN manual release of reserved stock
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const [admin, staff] = await Promise.all([
    getAuthenticatedAdmin(),
    getAuthenticatedStaff(),
  ]);

  const isSuperAdmin =
    Boolean(admin) || (staff !== null && staff.role === "SUPER_ADMIN");
  if (!isSuperAdmin) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden: Only Super Admin can release reserved stock.",
      },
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
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const result = await releaseStockFreezeReservation({
      requestId: id,
      reservationId:
        typeof body.reservationId === "string" ? body.reservationId : undefined,
      reason: typeof body.reason === "string" ? body.reason : undefined,
      actor: {
        id: staff?.id || admin?.id || "admin",
        name: staff?.name || admin?.name || "Super Admin",
        role: "SUPER_ADMIN",
        storeId: null,
      },
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Reserved stock released for ${result.requestNumber}.`,
        data: result,
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to release reservation.",
      },
      { status: 400, headers },
    );
  }
}
