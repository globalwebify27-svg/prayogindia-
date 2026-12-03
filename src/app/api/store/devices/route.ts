import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { resolveStoreRecord } from "@/lib/inventoryEngine";
import {
  createStaffActionToken,
  generateInvitedPasswordPlaceholder,
  getAppBaseUrl,
  validateAndHashStaffPassword,
} from "@/lib/staffInvites";
import { recordAuditLog } from "@/lib/auditLogger";

export const dynamic = "force-dynamic";

/**
 * GET /api/store/devices
 * Returns POS/kiosk devices and bound salesmen for the authorized store.
 */
export async function GET(req: NextRequest) {
  const headers = getSecurityHeaders();

  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
        { status: 401, headers },
      );
    }

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
      )
    ) {
      return NextResponse.json(
        { success: false, message: "Forbidden: Store Manager or Admin access required" },
        { status: 403, headers },
      );
    }

    const { searchParams } = new URL(req.url);
    const requestedStore = (
      searchParams.get("storeId") ||
      staff.storeCode ||
      ""
    ).trim();

    if (!requestedStore) {
      return NextResponse.json(
        { success: false, message: "storeId is required" },
        { status: 400, headers },
      );
    }

    const storeRecord = await resolveStoreRecord(requestedStore);
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, message: `Store '${requestedStore}' not found` },
        { status: 404, headers },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, message: "Forbidden: cross-store device access denied" },
        { status: 403, headers },
      );
    }

    const [devices, staffTerminals] = await Promise.all([
      db.device.findMany({
        where: { storeId: storeRecord.id },
        orderBy: { createdAt: "desc" },
      }),
      db.staffUser.findMany({
        where: {
          storeId: storeRecord.id,
          role: { in: ["KIOSK_USER", "POS_CASHIER"] },
        },
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          role: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const mappedDevices = devices.map((d) => ({
      id: d.id,
      name: d.deviceName,
      deviceName: d.deviceName,
      deviceCode: d.deviceCode,
      deviceType: d.deviceType,
      isActive: d.status === "ACTIVE",
      status: d.status,
      storeCode: storeRecord.code,
      storeName: storeRecord.name,
      lastLogin: d.lastLogin,
      createdAt: d.createdAt,
    }));

    return NextResponse.json(
      {
        success: true,
        store: storeRecord.code,
        storeName: storeRecord.name,
        data: mappedDevices,
        salesmenTerminals: staffTerminals,
      },
      { headers },
    );
  } catch (error: unknown) {
    console.error("GET /api/store/devices failed:", error);
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || "Failed to fetch devices" },
      { status: 500, headers },
    );
  }
}

/**
 * POST /api/store/devices
 * Registers a POS/Kiosk terminal in PostgreSQL (and optionally invites a Salesman
 * via single-use password setup link — zero plaintext passwords generated or stored).
 */
export async function POST(req: NextRequest) {
  const headers = getSecurityHeaders();

  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
        { status: 401, headers },
      );
    }

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
      )
    ) {
      return NextResponse.json(
        { success: false, message: "Forbidden: Store Manager or Admin access required" },
        { status: 403, headers },
      );
    }

    const body = await req.json();
    const {
      storeId: requestedStoreId,
      deviceName,
      username,
      email,
      password,
      inviteOnly,
      deviceType = "KIOSK_TABLET",
      salesExecutive,
    } = body || {};

    const isAdmin = hasRequiredRole(staff, "SUPER_ADMIN", "REGIONAL_MANAGER");
    const targetStoreInput = String(
      isAdmin ? requestedStoreId || staff.storeCode || "" : staff.storeCode || "",
    ).trim();

    if (!targetStoreInput) {
      return NextResponse.json(
        { success: false, message: "Store identifier required" },
        { status: 400, headers },
      );
    }

    const storeRecord = await resolveStoreRecord(targetStoreInput);
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, message: `Store '${targetStoreInput}' not found` },
        { status: 404, headers },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, message: "Forbidden: cannot create device for another store" },
        { status: 403, headers },
      );
    }

    if (!deviceName || String(deviceName).trim().length < 3) {
      return NextResponse.json(
        { success: false, message: "Device name must be at least 3 characters" },
        { status: 400, headers },
      );
    }

    const cleanUsername = String(username || deviceName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");

    const useInviteOnly = Boolean(inviteOnly) || !password || !String(password).trim();
    let directPasswordHash: string | null = null;
    if (!useInviteOnly) {
      const pwdCheck = await validateAndHashStaffPassword(String(password));
      if (pwdCheck.error || !pwdCheck.hash) {
        return NextResponse.json(
          { success: false, message: pwdCheck.error || "Invalid password." },
          { status: 400, headers },
        );
      }
      directPasswordHash = pwdCheck.hash;
    }

    const staffRole = deviceType === "POS_TERMINAL" ? "POS_CASHIER" : "KIOSK_USER";
    const displayName = salesExecutive
      ? `${String(deviceName).trim()} (${String(salesExecutive).trim()})`
      : String(deviceName).trim();

    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const existingStaff = cleanUsername
      ? await db.staffUser.findFirst({
          where: {
            OR: [
              { username: cleanUsername },
              ...(cleanEmail ? [{ email: cleanEmail }] : []),
            ],
          },
          select: { id: true, username: true, email: true, storeId: true, role: true },
        })
      : null;

    if (existingStaff && existingStaff.storeId !== storeRecord.id) {
      const conflictIsEmail = Boolean(cleanEmail && existingStaff.email === cleanEmail);
      return NextResponse.json(
        {
          success: false,
          message: conflictIsEmail
            ? `Email "${cleanEmail}" is already assigned to another store.`
            : `Terminal Login ID "${cleanUsername}" is already used in another store. Try "${cleanUsername}_${storeRecord.code.toLowerCase()}".`,
        },
        { status: 409, headers },
      );
    }

    const deviceCode = `TAB-${storeRecord.code}-${cleanUsername.toUpperCase()}-${Date.now().toString().slice(-4)}`;

    const createdDevice = await db.device.create({
      data: {
        deviceCode,
        storeId: storeRecord.id,
        deviceName: displayName,
        deviceType: staffRole === "KIOSK_USER" ? "KIOSK_TABLET" : "POS_TERMINAL",
        status: "ACTIVE",
      },
    });

    let inviteUrl: string | null = null;
    let invitedStaff: { id: string; username: string | null; email: string | null } | null = null;

    // Create or activate linked Salesman account
    if (cleanUsername) {
      if (!existingStaff) {
        const passwordHash = directPasswordHash || generateInvitedPasswordPlaceholder();
        const newStaff = await db.staffUser.create({
          data: {
            name: String(salesExecutive || deviceName).trim(),
            username: cleanUsername,
            email: cleanEmail,
            passwordHash,
            role: staffRole,
            storeId: storeRecord.id,
            status: directPasswordHash ? "ACTIVE" : "SUSPENDED",
          },
          select: { id: true, username: true, email: true, role: true },
        });
        invitedStaff = newStaff;

        if (!directPasswordHash) {
          const token = await createStaffActionToken({
            staffId: newStaff.id,
            purpose: "INVITE",
            passwordHash,
            storeCode: storeRecord.code,
            role: newStaff.role,
          });
          const baseUrl = await getAppBaseUrl(req);
          inviteUrl = `${baseUrl}/staff/setup-password?token=${encodeURIComponent(token)}`;
        }
      } else if (
        directPasswordHash &&
        existingStaff.storeId === storeRecord.id &&
        (existingStaff.role === "POS_CASHIER" || existingStaff.role === "KIOSK_USER")
      ) {
        const updatedStaff = await db.staffUser.update({
          where: { id: existingStaff.id },
          data: {
            passwordHash: directPasswordHash,
            status: "ACTIVE",
            role: staffRole,
          },
          select: { id: true, username: true, email: true, role: true },
        });
        invitedStaff = updatedStaff;
      }
    }

    await recordAuditLog({
      actionCategory: "USER_MANAGEMENT",
      action: "STORE_DEVICE_REGISTERED",
      entityType: "Device",
      entityId: createdDevice.id,
      description: `Registered device ${createdDevice.deviceCode} for ${storeRecord.code}`,
      actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
      storeId: storeRecord.id,
      req,
    });

    return NextResponse.json(
      {
        success: true,
        message: inviteUrl
          ? `Device "${createdDevice.deviceName}" registered and salesman invite link generated.`
          : `Device "${createdDevice.deviceName}" registered for ${storeRecord.name}.`,
        inviteUrl,
        data: {
          id: createdDevice.id,
          name: createdDevice.deviceName,
          deviceName: createdDevice.deviceName,
          deviceCode: createdDevice.deviceCode,
          deviceType: createdDevice.deviceType,
          isActive: createdDevice.status === "ACTIVE",
          username: invitedStaff?.username || cleanUsername,
          store: storeRecord.name,
        },
      },
      { status: 201, headers },
    );
  } catch (error: unknown) {
    console.error("POST /api/store/devices failed:", error);
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || "Failed to register kiosk device" },
      { status: 500, headers },
    );
  }
}

/**
 * PATCH /api/store/devices
 * Toggle active state of a store terminal device.
 */
export async function PATCH(req: NextRequest) {
  const headers = getSecurityHeaders();
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
        { status: 401, headers },
      );
    }

    if (!hasRequiredRole(staff, "SUPER_ADMIN", "REGIONAL_MANAGER", "STORE_MANAGER")) {
      return NextResponse.json(
        { success: false, message: "Forbidden" },
        { status: 403, headers },
      );
    }

    const body = await req.json();
    const { deviceId, isActive } = body || {};
    if (!deviceId || typeof isActive !== "boolean") {
      return NextResponse.json(
        { success: false, message: "deviceId and isActive boolean required" },
        { status: 400, headers },
      );
    }

    const device = await db.device.findUnique({
      where: { id: String(deviceId) },
      include: { store: { select: { id: true, code: true } } },
    });

    if (!device) {
      return NextResponse.json(
        { success: false, message: "Device not found" },
        { status: 404, headers },
      );
    }

    if (!hasStoreAccess(staff, device.store.code)) {
      return NextResponse.json(
        { success: false, message: "Forbidden: cross-store device modification denied" },
        { status: 403, headers },
      );
    }

    const updated = await db.device.update({
      where: { id: device.id },
      data: { status: isActive ? "ACTIVE" : "INACTIVE" },
    });

    return NextResponse.json({ success: true, data: updated }, { headers });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || "Failed to update device" },
      { status: 500, headers },
    );
  }
}
