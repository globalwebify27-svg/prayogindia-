import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff, hasStoreAccess } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { StaffRole, StaffStatus } from "@prisma/client";
import { normalizeEmail } from "@/lib/authUtils";
import {
  createStaffActionToken,
  getAppBaseUrl,
  isStaffInvitedPending,
  validateAndHashStaffPassword,
} from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

// PATCH /api/store/staff/[id] — Store Manager updates/activates/deactivates a salesman in their own store
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const actor = await getAuthenticatedStaff();

  if (
    !actor ||
    (actor.role !== "STORE_MANAGER" &&
      actor.role !== "SUPER_ADMIN" &&
      actor.role !== "REGIONAL_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Store Manager access required." },
      { status: 403, headers },
    );
  }

  const { id } = await params;

  try {
    const target = await db.staffUser.findUnique({
      where: { id },
      include: { store: { select: { id: true, code: true, name: true } } },
    });

    if (!target) {
      return NextResponse.json(
        { success: false, message: "Staff account not found." },
        { status: 404, headers },
      );
    }

    if (actor.role !== "SUPER_ADMIN") {
      if (!hasStoreAccess(actor, target.storeId || target.store?.code || "")) {
        return NextResponse.json(
          { success: false, message: "Forbidden. You cannot modify staff from another store." },
          { status: 403, headers },
        );
      }
      if (
        target.role !== "SALES_EXECUTIVE" &&
        target.role !== "POS_CASHIER" &&
        target.role !== "KIOSK_USER"
      ) {
        return NextResponse.json(
          { success: false, message: "Forbidden. Store Managers can only manage Salesman / POS / Kiosk accounts." },
          { status: 403, headers },
        );
      }
    }

    const body = await request.json();
    const { name, phone, email, role, status, sendPasswordReset, password } = body;

    if (password !== undefined && String(password).trim().length > 0) {
      const pwdCheck = await validateAndHashStaffPassword(String(password));
      if (pwdCheck.error || !pwdCheck.hash) {
        return NextResponse.json(
          { success: false, message: pwdCheck.error || "Invalid password." },
          { status: 400, headers },
        );
      }
      const updated = await db.staffUser.update({
        where: { id: target.id },
        data: { passwordHash: pwdCheck.hash, status: "ACTIVE" },
      });
      await recordAuditLog({
        actionCategory: "AUTH",
        action: "STAFF_PASSWORD_ROTATED",
        entityType: "StaffUser",
        entityId: target.id,
        description: `Store Manager rotated credentials for @${target.username} (${target.store?.code || ""})`,
        actor,
        storeId: target.storeId,
        req: request,
      });
      return NextResponse.json(
        {
          success: true,
          message: `Credentials rotated for @${updated.username}.`,
        },
        { headers },
      );
    }

    if (sendPasswordReset) {
      const token = await createStaffActionToken({
        staffId: target.id,
        purpose: isStaffInvitedPending(target.passwordHash) ? "INVITE" : "RESET_PASSWORD",
        passwordHash: target.passwordHash,
        storeCode: target.store?.code || null,
        role: target.role,
      });
      const resetUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;
      if (target.email) {
        await getEmailService().sendTemplate(
          target.email,
          isStaffInvitedPending(target.passwordHash) ? "STAFF_INVITE" : "STAFF_PASSWORD_RESET",
          {
            name: target.name,
            username: target.username,
            roleLabel: "Store Salesman",
            storeName: target.store?.name || "Prayog India Store",
            setupUrl: resetUrl,
            resetUrl,
          },
        );
      }
      return NextResponse.json({ success: true, message: "Setup link generated.", resetUrl }, { headers });
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = String(name).trim();
    if (phone !== undefined) updateData.phone = phone ? String(phone).trim() : null;
    if (email !== undefined) updateData.email = email ? normalizeEmail(String(email)) : null;

    if (role !== undefined) {
      if (actor.role !== "SUPER_ADMIN" && role !== "POS_CASHIER" && role !== "KIOSK_USER") {
        return NextResponse.json(
          { success: false, message: "Forbidden role assignment." },
          { status: 403, headers },
        );
      }
      updateData.role = role as StaffRole;
    }

    if (status !== undefined) {
      if (status !== "ACTIVE" && status !== "SUSPENDED") {
        return NextResponse.json(
          { success: false, message: "Status must be ACTIVE or SUSPENDED." },
          { status: 400, headers },
        );
      }
      if (status === "ACTIVE" && isStaffInvitedPending(target.passwordHash)) {
        return NextResponse.json(
          {
            success: false,
            message: "Cannot activate account before the user sets their password.",
          },
          { status: 400, headers },
        );
      }
      updateData.status = status as StaffStatus;
    }

    const updated = await db.staffUser.update({
      where: { id: target.id },
      data: updateData,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        role: true,
        status: true,
      },
    });

    if (target.store?.code && status !== undefined) {
      const devCode = `TAB-${target.store.code}-${target.username.toUpperCase()}`;
      await db.device
        .updateMany({
          where: { deviceCode: devCode },
          data: { status: status === "ACTIVE" ? "ACTIVE" : "REVOKED" },
        })
        .catch(() => {});
    }

    await recordAuditLog({
      actionCategory: "USER_MANAGEMENT",
      action: "SALESMAN_UPDATED",
      entityType: "StaffUser",
      entityId: updated.id,
      description: `Updated @${updated.username} (status: ${updated.status})`,
      actor,
      storeId: target.storeId,
      req: request,
    });

    return NextResponse.json(
      { success: true, message: "Staff account updated.", data: updated },
      { headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update staff.";
    return NextResponse.json({ success: false, message: msg }, { status: 500, headers });
  }
}
