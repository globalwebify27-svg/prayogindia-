import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";

export const dynamic = "force-dynamic";

// PATCH /api/admin/discount-approvals/[id] — SUPER_ADMIN ONLY approve or reject
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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
        message: "Forbidden. Only SUPER_ADMIN can approve or reject discounts.",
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
    const action = String(body.action || "").toUpperCase();
    const adminNote =
      typeof body.adminNote === "string" ? body.adminNote.trim() : null;

    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json(
        { success: false, message: "Action must be APPROVE or REJECT." },
        { status: 400, headers },
      );
    }

    const existing = await db.discountApprovalRequest.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Approval request not found." },
        { status: 404, headers },
      );
    }

    if (existing.status !== "PENDING") {
      return NextResponse.json(
        {
          success: false,
          message: `Request is already ${existing.status} and cannot be modified.`,
        },
        { status: 400, headers },
      );
    }

    const updated = await db.discountApprovalRequest.update({
      where: { id },
      data: {
        status: action === "APPROVE" ? "APPROVED" : "REJECTED",
        reviewedById: session.id,
        reviewedAt: new Date(),
        adminNote,
        ...(action === "APPROVE"
          ? { expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) }
          : {}),
      },
      include: {
        staffUser: {
          select: { id: true, name: true, role: true },
        },
        reviewedBy: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    return NextResponse.json(
      {
        success: true,
        message:
          action === "APPROVE"
            ? "Discount request approved. Salesman can now complete the order (valid for 24h)."
            : "Discount request rejected.",
        data: updated,
      },
      { headers },
    );
  } catch (err) {
    console.error("PATCH /api/admin/discount-approvals/[id] error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to review discount request." },
      { status: 500, headers },
    );
  }
}
