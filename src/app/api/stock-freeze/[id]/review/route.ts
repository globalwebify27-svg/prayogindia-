import { NextResponse } from "next/server";
import { isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { reviewStockFreezeRequest } from "@/lib/stockFreezeEngine";

// PATCH /api/stock-freeze/[id]/review — SUPER_ADMIN only approval/rejection/qty modification
export async function PATCH(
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
        message: "Forbidden: Only Super Admin can approve or reject stock freeze requests.",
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
    const body = await request.json();

    const actor = {
      id: staff?.id || admin?.id || "admin",
      name: staff?.name || admin?.name || "Super Admin",
      role: "SUPER_ADMIN",
      storeId: null,
    };

    const result = await reviewStockFreezeRequest({
      requestId: id,
      decisions: Array.isArray(body.decisions) ? body.decisions : [],
      durationHours: Number(body.durationHours ?? 48),
      adminNote: typeof body.adminNote === "string" ? body.adminNote : undefined,
      actor,
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Request ${result.requestNumber} updated to ${result.status.replace(/_/g, " ")}.`,
        data: result,
      },
      { headers },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to review stock freeze request.";
    const status = message.toLowerCase().includes("insufficient") ? 409 : 400;
    return NextResponse.json({ success: false, message }, { status, headers });
  }
}
