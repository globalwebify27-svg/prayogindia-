import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff, hasStoreAccess } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { hashPassword, verifyPassword } from "@/lib/authUtils";
import { recordAuditLog } from "@/lib/auditLogger";

// GET /api/store/profile - Real DB Store metadata & authenticated manager profile
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (
    !staff ||
    (staff.role !== "STORE_MANAGER" &&
      staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Store Manager access required." },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const requestedStore = searchParams.get("storeId");

  if (
    staff.role === "STORE_MANAGER" &&
    requestedStore &&
    !hasStoreAccess(staff, requestedStore)
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Cannot view another store's settings." },
      { status: 403, headers },
    );
  }

  const target =
    staff.role === "STORE_MANAGER"
      ? staff.storeId || staff.storeCode || "RANCHI"
      : requestedStore || staff.storeId || staff.storeCode || "RANCHI";

  if (isDatabaseAvailable()) {
    const dbStore = await db.store.findFirst({
      where: { OR: [{ id: target }, { code: target.toUpperCase() }] },
      include: { devices: { select: { deviceType: true, status: true } } },
    });

    if (dbStore) {
      const posTillsCount = dbStore.devices.filter(
        (d) => d.deviceType === "POS_TERMINAL" && d.status === "ACTIVE",
      ).length;
      const kiosksCount = dbStore.devices.filter(
        (d) => d.deviceType === "KIOSK_TABLET" && d.status === "ACTIVE",
      ).length;

      return NextResponse.json(
        {
          success: true,
          store: dbStore.code,
          data: {
            storeInfo: {
              id: dbStore.id,
              code: dbStore.code,
              name: dbStore.name,
              type: dbStore.type,
              address: `${dbStore.address}, ${dbStore.city}, ${dbStore.state} - ${dbStore.pincode}`,
              phone: dbStore.contactPhone,
              email: dbStore.contactEmail,
              gstin: "20AABCP1984R1ZT",
              operatingHours: dbStore.operatingHours,
              status: dbStore.status,
              posTillsCount,
              kiosksCount,
            },
            managerProfile: {
              id: staff.id,
              name: staff.name,
              username: staff.username,
              email: staff.email,
              role: staff.role,
              storeCode: dbStore.code,
              assignedDevice: staff.deviceLabel || `${dbStore.code} Manager Portal`,
              status: staff.status,
            },
          },
        },
        { headers },
      );
    }
  }

  return NextResponse.json(
    { success: false, message: "Store record not found." },
    { status: 404, headers },
  );
}

// PATCH /api/store/profile - Update Store Manager password or operational store phone/hours
export async function PATCH(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (
    !staff ||
    (staff.role !== "STORE_MANAGER" &&
      staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Store Manager access required." },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      currentPassword,
      newPassword,
      confirmPassword,
      contactPhone,
      operatingHours,
    } = body;

    if (newPassword) {
      if (String(newPassword).length < 8) {
        return NextResponse.json(
          { success: false, message: "New password must be at least 8 characters." },
          { status: 400, headers },
        );
      }
      if (confirmPassword !== undefined && newPassword !== confirmPassword) {
        return NextResponse.json(
          { success: false, message: "New password and confirmation do not match." },
          { status: 400, headers },
        );
      }

      const dbUser = await db.staffUser.findUnique({ where: { id: staff.id } });
      if (!dbUser) {
        return NextResponse.json(
          { success: false, message: "Staff account not found." },
          { status: 404, headers },
        );
      }

      if (!currentPassword || !(await verifyPassword(String(currentPassword), dbUser.passwordHash))) {
        return NextResponse.json(
          { success: false, message: "Current password is incorrect." },
          { status: 401, headers },
        );
      }

      const newHash = await hashPassword(String(newPassword));
      await db.staffUser.update({
        where: { id: dbUser.id },
        data: { passwordHash: newHash },
      });

      await recordAuditLog({
        actionCategory: "AUTH",
        action: "STAFF_PASSWORD_CHANGED",
        entityType: "StaffUser",
        entityId: dbUser.id,
        description: `Staff member @${dbUser.username} changed their password`,
        actor: staff,
        storeId: staff.storeId,
        req: request,
      });
    }

    if ((contactPhone !== undefined || operatingHours !== undefined) && staff.storeId) {
      await db.store.update({
        where: { id: staff.storeId },
        data: {
          ...(contactPhone !== undefined ? { contactPhone: String(contactPhone).trim() } : {}),
          ...(operatingHours !== undefined ? { operatingHours: String(operatingHours).trim() } : {}),
        },
      });
    }

    return NextResponse.json(
      {
        success: true,
        message: newPassword
          ? "Password updated successfully."
          : "Store settings updated successfully.",
      },
      { headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update profile";
    return NextResponse.json({ success: false, message: msg }, { status: 500, headers });
  }
}
