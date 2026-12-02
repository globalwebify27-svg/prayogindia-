import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff, hasStoreAccess } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  createStaffActionToken,
  generateInvitedPasswordPlaceholder,
  getAppBaseUrl,
} from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

// POST /api/staff/auth/resend-invite — Regenerate a single-use setup link (never plaintext passwords)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const actor = await getAuthenticatedStaff();

  if (
    !actor ||
    (actor.role !== "SUPER_ADMIN" && actor.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Admin or Store Manager required." },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const staffId = String(body?.staffId || "").trim();

    if (!staffId) {
      return NextResponse.json(
        { success: false, message: "staffId is required." },
        { status: 400, headers },
      );
    }

    const target = await db.staffUser.findUnique({
      where: { id: staffId },
      include: { store: { select: { id: true, code: true, name: true } } },
    });

    if (!target) {
      return NextResponse.json(
        { success: false, message: "Staff account not found." },
        { status: 404, headers },
      );
    }

    if (actor.role === "STORE_MANAGER") {
      if (target.role !== "POS_CASHIER" && target.role !== "KIOSK_USER") {
        return NextResponse.json(
          { success: false, message: "Forbidden. Managers can only invite store salesmen." },
          { status: 403, headers },
        );
      }
      if (!hasStoreAccess(actor, target.storeId || target.store?.code || "")) {
        return NextResponse.json(
          { success: false, message: "Forbidden. Cannot invite staff from another store." },
          { status: 403, headers },
        );
      }
    }

    const newPlaceholder = generateInvitedPasswordPlaceholder();
    const updated = await db.staffUser.update({
      where: { id: target.id },
      data: { passwordHash: newPlaceholder, status: "SUSPENDED" },
      include: { store: { select: { id: true, code: true, name: true } } },
    });

    const token = await createStaffActionToken({
      staffId: updated.id,
      purpose: "INVITE",
      passwordHash: updated.passwordHash,
      storeCode: updated.store?.code || null,
      role: updated.role,
    });

    const setupUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;

    if (updated.email) {
      await getEmailService().sendTemplate(updated.email, "STAFF_INVITE", {
        name: updated.name,
        username: updated.username,
        roleLabel: updated.role.replace(/_/g, " "),
        storeName: updated.store?.name || "Prayog India Store",
        setupUrl,
      });
    }

    await recordAuditLog({
      actionCategory: "USER_MANAGEMENT",
      action: "STAFF_INVITE_RESENT",
      entityType: "StaffUser",
      entityId: updated.id,
      description: `Re-issued setup invitation for ${updated.name} (@${updated.username})`,
      actor,
      storeId: updated.storeId,
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: updated.email
          ? `Invitation sent to ${updated.email}.`
          : "Setup invitation link generated.",
        setupUrl,
      },
      { headers },
    );
  } catch (err) {
    console.error("Resend invite error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to regenerate invite link." },
      { status: 500, headers },
    );
  }
}
