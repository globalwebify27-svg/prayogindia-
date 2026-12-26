import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { DiscountApprovalStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

// GET /api/admin/discount-approvals — SUPER_ADMIN ONLY
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const session = await getStaffOrAdminSession();

  if (!session) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Authentication required." },
      { status: 401, headers },
    );
  }

  if (String(session.role || "").toUpperCase() !== "SUPER_ADMIN") {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Only SUPER_ADMIN can access discount approvals.",
      },
      { status: 403, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: true, data: [], pendingCount: 0 },
      { headers },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = (searchParams.get("status") || "ALL").toUpperCase();

    const validStatuses = Object.values(DiscountApprovalStatus) as string[];
    const where =
      statusParam !== "ALL" && validStatuses.includes(statusParam)
        ? { status: statusParam as DiscountApprovalStatus }
        : {};

    const [requests, pendingCount] = await Promise.all([
      db.discountApprovalRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          staffUser: {
            select: {
              id: true,
              name: true,
              username: true,
              role: true,
              store: { select: { id: true, code: true, name: true } },
            },
          },
          reviewedBy: {
            select: { id: true, name: true, role: true },
          },
        },
      }),
      db.discountApprovalRequest.count({ where: { status: "PENDING" } }),
    ]);

    return NextResponse.json(
      { success: true, data: requests, pendingCount },
      { headers },
    );
  } catch (err) {
    console.error("GET /api/admin/discount-approvals error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load discount approval requests." },
      { status: 500, headers },
    );
  }
}
