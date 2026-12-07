import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasRequiredRole } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { hashPassword, normalizeEmail } from "@/lib/authUtils";
import { getSecurityHeaders } from "@/lib/security";
import { StaffStatus } from "@prisma/client";
import { createStaffActionToken, getAppBaseUrl } from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const currentStaff = await getStaffOrAdminSession();

  if (!currentStaff || !hasRequiredRole(currentStaff, "SUPER_ADMIN")) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Only Super Admin can modify staff accounts.",
      },
      { status: 403, headers },
    );
  }

  const { id } = await params;
  const body = await request.json();
  const {
    name,
    email,
    password,
    storeId,
    phone,
    employeeCode,
    salesTarget,
    incentiveRules,
    status,
    sendPasswordReset,
  } = body;

  try {
    if (process.env.DATABASE_URL) {
      const existing = await db.staffUser.findUnique({
        where: { id },
        include: { store: { select: { id: true, code: true, name: true } } },
      });

      if (!existing) {
        return NextResponse.json(
          { success: false, message: "Staff account not found." },
          { status: 404, headers },
        );
      }

      if (sendPasswordReset) {
        const token = await createStaffActionToken({
          staffId: existing.id,
          purpose: "RESET_PASSWORD",
          passwordHash: existing.passwordHash,
          storeCode: existing.store?.code || null,
          role: existing.role,
        });
        const resetUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;
        if (existing.email) {
          await getEmailService().sendTemplate(
            existing.email,
            "STAFF_PASSWORD_RESET",
            { name: existing.name, resetUrl },
          );
        }
        await recordAuditLog({
          actionCategory: "USER_MANAGEMENT",
          action: "STAFF_PASSWORD_RESET_ISSUED",
          entityType: "StaffUser",
          entityId: existing.id,
          description: `Super Admin generated password reset link for @${existing.username}`,
          actor: currentStaff,
          storeId: existing.storeId,
          req: request,
        });
        return NextResponse.json(
          {
            success: true,
            message: "Password reset link generated.",
            resetUrl,
          },
          { headers },
        );
      }

      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = String(name).trim();
      if (email !== undefined)
        updateData.email = email ? normalizeEmail(String(email)) : null;
      if (phone !== undefined) updateData.phone = phone;
      if (employeeCode !== undefined)
        updateData.employeeCode = employeeCode ? String(employeeCode).trim() : null;
      if (salesTarget !== undefined)
        updateData.salesTarget =
          salesTarget !== null && salesTarget !== "" ? Number(salesTarget) : null;
      if (incentiveRules !== undefined)
        updateData.incentiveRules = incentiveRules
          ? String(incentiveRules).trim()
          : null;
      if (storeId !== undefined) updateData.storeId = storeId || null;
      if (status && (status === "ACTIVE" || status === "SUSPENDED")) {
        updateData.status = status as StaffStatus;
      }
      if (password && String(password).length >= 8) {
        updateData.passwordHash = await hashPassword(String(password));
      }

      const updated = await db.staffUser.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          name: true,
          username: true,
          role: true,
          storeId: true,
          employeeCode: true,
          salesTarget: true,
          incentiveRules: true,
          status: true,
        },
      });

      await recordAuditLog({
        actionCategory: "USER_MANAGEMENT",
        action: "STAFF_UPDATED",
        entityType: "StaffUser",
        entityId: updated.id,
        description: `Updated staff account @${updated.username} (status: ${updated.status})`,
        actor: currentStaff,
        storeId: updated.storeId,
        req: request,
      });

      return NextResponse.json(
        {
          success: true,
          message: "Staff account updated successfully.",
          data: updated,
        },
        { headers },
      );
    }

    return NextResponse.json(
      { success: false, message: "Database not configured." },
      { status: 503, headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update staff account.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const currentStaff = await getStaffOrAdminSession();

  if (!currentStaff || !hasRequiredRole(currentStaff, "SUPER_ADMIN")) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Only Super Admin can delete staff accounts.",
      },
      { status: 403, headers },
    );
  }

  const { id } = await params;

  try {
    if (process.env.DATABASE_URL) {
      const deleted = await db.staffUser.delete({
        where: { id },
      });

      await recordAuditLog({
        actionCategory: "USER_MANAGEMENT",
        action: "STAFF_DELETED",
        entityType: "StaffUser",
        entityId: id,
        description: `Deleted staff account @${deleted.username}`,
        actor: currentStaff,
        storeId: deleted.storeId,
        req: request,
      });
    }

    return NextResponse.json(
      {
        success: true,
        message: "Staff account deleted successfully.",
      },
      { headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to delete staff account.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}
