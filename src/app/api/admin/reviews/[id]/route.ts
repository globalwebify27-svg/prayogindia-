import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getSecurityHeaders } from "@/lib/security";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import {
  approveReview,
  rejectReview,
  moderateReview,
  toggleFeaturedReview,
  deleteReview,
  syncProductReviewStats,
} from "@/lib/reviewsStore";

const ALLOWED_REVIEW_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "REGIONAL_MANAGER",
  "STORE_MANAGER",
];

async function requireReviewAdmin(headers: Record<string, string>) {
  const session = await getStaffOrAdminSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Admin authentication required." },
      { status: 401, headers },
    );
  }
  if (!ALLOWED_REVIEW_ROLES.includes(String(session.role || ""))) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Insufficient permissions." },
      { status: 403, headers },
    );
  }
  return null;
}

/**
 * PATCH /api/admin/reviews/[id]
 * Moderate, approve/reject, feature, or dismiss report for a review
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = getSecurityHeaders();
  const authError = await requireReviewAdmin(headers);
  if (authError) return authError;

  const { id } = await params;

  try {
    const payload = (await request.json()) as {
      status?: string;
      isFeatured?: boolean;
      dismissReport?: boolean;
      title?: string;
      body?: string;
    };
    const { status, isFeatured, dismissReport, title, body } = payload;

    // 1. Update In-Memory Reviews Store
    if (status === "APPROVED") {
      await approveReview(id);
    } else if (status === "REJECTED") {
      await rejectReview(id);
    }

    if (isFeatured !== undefined) {
      await toggleFeaturedReview(id, !!isFeatured);
    }

    if (title !== undefined || body !== undefined) {
      await moderateReview(id, { title, body });
    }

    // 2. Update Database if available
    if (isDatabaseAvailable()) {
      try {
        const updateData: {
          title?: string;
          body?: string;
          status?: string;
          isFeatured?: boolean;
        } = {};
        if (status === "APPROVED" || status === "REJECTED" || status === "PENDING") {
          updateData.status = status;
        }
        if (isFeatured !== undefined) updateData.isFeatured = !!isFeatured;
        if (title !== undefined) updateData.title = title;
        if (body !== undefined) updateData.body = body;

        const updated = await db.review.update({
          where: { id },
          data: updateData,
          select: { productId: true },
        });
        await syncProductReviewStats(updated.productId);
      } catch (dbErr) {
        console.warn("[Admin Review Update DB Error]:", dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Review updated successfully by admin.",
      data: {
        id,
        status: status || "APPROVED",
        isFeatured: !!isFeatured,
        dismissReport: !!dismissReport,
        title,
        body,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to update review.",
      },
      { status: 500, headers }
    );
  }
}

/**
 * DELETE /api/admin/reviews/[id]
 * Remove inappropriate or abusive review
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = getSecurityHeaders();
  const authError = await requireReviewAdmin(headers);
  if (authError) return authError;
  void request;

  const { id } = await params;

  try {
    // 1. Remove from In-Memory Store
    await deleteReview(id);

    // 2. Remove from Database if available
    if (isDatabaseAvailable()) {
      try {
        const deleted = await db.review.delete({
          where: { id },
          select: { productId: true },
        });
        await syncProductReviewStats(deleted.productId);
      } catch (dbErr) {
        console.warn("[Admin Review Delete DB Error]:", dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Review removed successfully.",
      data: { id },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to delete review.",
      },
      { status: 500, headers }
    );
  }
}
