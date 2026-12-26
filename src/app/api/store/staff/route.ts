import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff, hasStoreAccess } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { normalizeEmail } from "@/lib/authUtils";
import { StaffRole, StaffStatus } from "@prisma/client";
import {
  createStaffActionToken,
  generateInvitedPasswordPlaceholder,
  getAppBaseUrl,
  isStaffInvitedPending,
  validateAndHashStaffPassword,
} from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

async function resolveManagerStore(staff: { storeId: string | null; storeCode?: string | null }, requestedStore?: string | null) {
  const target = requestedStore || staff.storeId || staff.storeCode || "";
  if (!target) return null;
  return db.store.findFirst({
    where: {
      OR: [{ id: target }, { code: target.toUpperCase() }],
    },
  });
}

// GET /api/store/staff - List staff strictly scoped to authenticated manager's store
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
      { success: false, message: "Forbidden. Cannot view staff from another store." },
      { status: 403, headers },
    );
  }

  const effectiveTarget =
    staff.role === "STORE_MANAGER"
      ? staff.storeId || staff.storeCode
      : requestedStore || staff.storeId || staff.storeCode || "PATNA";

  if (isDatabaseAvailable() && effectiveTarget) {
    try {
      const storeObj = await resolveManagerStore(staff, effectiveTarget);
      if (!storeObj) {
        return NextResponse.json(
          { success: false, message: "Store not found." },
          { status: 404, headers },
        );
      }

      const [staffUsers, devices] = await Promise.all([
        db.staffUser.findMany({
          where: { storeId: storeObj.id },
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            passwordHash: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: "desc" },
        }),
        db.device.findMany({
          where: { storeId: storeObj.id },
          select: { deviceCode: true, deviceName: true, lastLogin: true },
        }),
      ]);

      const deviceByCode = new Map(devices.map((d) => [d.deviceCode, d]));

      const list = staffUsers.map((u) => {
        const expectedCode = `TAB-${storeObj.code}-${u.username.toUpperCase()}`;
        const dev = deviceByCode.get(expectedCode);
        const setupPending = isStaffInvitedPending(u.passwordHash);
        return {
          id: u.id,
          name: u.name,
          username: u.username,
          email: u.email,
          phone: u.phone,
          role: u.role,
          storeId: storeObj.id,
          storeCode: storeObj.code,
          status: u.status,
          setupPending,
          assignedDevice: dev?.deviceName || `${storeObj.code} Counter`,
          deviceCode: dev?.deviceCode || expectedCode,
          lastActive: dev?.lastLogin
            ? new Date(dev.lastLogin).toLocaleString("en-IN")
            : setupPending
              ? "Pending Password Setup"
              : u.status === "ACTIVE"
                ? "Active"
                : "Inactive",
          permissions:
            u.role === "STORE_MANAGER"
              ? ["MANAGE_LOCAL_STORE", "POS_BILLING", "REQUEST_TRANSFERS", "REPORTS"]
              : ["POS_BILLING", "WALK_IN_CHECKOUT", "ISSUE_INVOICES"],
          createdAt: u.createdAt,
        };
      });

      return NextResponse.json(
        {
          success: true,
          store: storeObj.code,
          storeId: storeObj.id,
          total: list.length,
          data: list,
        },
        { headers },
      );
    } catch (err) {
      console.error("Error loading store staff:", err);
      return NextResponse.json(
        { success: false, message: "Failed to load store staff." },
        { status: 500, headers },
      );
    }
  }

  return NextResponse.json(
    { success: true, store: staff.storeCode || "PATNA", total: 0, data: [] },
    { headers },
  );
}

// POST /api/store/staff - Invite or Create Salesman / Cashier / Tablet Login for manager's store
export async function POST(request: Request) {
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
      name,
      username,
      employeeId,
      email = null,
      phone = null,
      password,
      inviteOnly = !password,
      role = "POS_CASHIER",
      assignedDevice = "",
      storeId: requestedStoreId,
    } = body;

    if (!name || (!username && !employeeId)) {
      return NextResponse.json(
        { success: false, message: "Full name and employee ID / username are required." },
        { status: 400, headers },
      );
    }

    // Store Managers can ONLY create SALES_EXECUTIVE or KIOSK_USER (Salesman) accounts
    if (role !== "SALES_EXECUTIVE" && role !== "KIOSK_USER" && role !== "POS_CASHIER") {
      return NextResponse.json(
        {
          success: false,
          message:
            "Forbidden: Store Managers can only create Salesman ('SALES_EXECUTIVE' or 'KIOSK_USER') accounts.",
        },
        { status: 403, headers },
      );
    }

    if (
      staff.role === "STORE_MANAGER" &&
      requestedStoreId &&
      !hasStoreAccess(staff, String(requestedStoreId))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Cannot create staff for another store.",
        },
        { status: 403, headers },
      );
    }

    const effectiveTarget =
      staff.role === "STORE_MANAGER"
        ? staff.storeId || staff.storeCode
        : requestedStoreId || staff.storeId || staff.storeCode || "PATNA";

    const storeObj = await resolveManagerStore(staff, effectiveTarget);
    if (!storeObj) {
      return NextResponse.json(
        { success: false, message: "Assigned store not found." },
        { status: 404, headers },
      );
    }

    const cleanUsername = String(username || employeeId)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "_");
    const cleanEmail = email ? normalizeEmail(String(email)) : null;

    let passwordHash = "";
    if (inviteOnly) {
      passwordHash = generateInvitedPasswordPlaceholder();
    } else {
      const pwdCheck = await validateAndHashStaffPassword(String(password || ""));
      if (pwdCheck.error || !pwdCheck.hash) {
        return NextResponse.json(
          { success: false, message: pwdCheck.error || "Password must be at least 8 characters." },
          { status: 400, headers },
        );
      }
      passwordHash = pwdCheck.hash;
    }

    const dupUsername = await db.staffUser.findUnique({
      where: { username: cleanUsername },
    });
    if (dupUsername) {
      return NextResponse.json(
        { success: false, message: `Username "@${cleanUsername}" is already taken.` },
        { status: 409, headers },
      );
    }

    if (cleanEmail) {
      const dupEmail = await db.staffUser.findUnique({
        where: { email: cleanEmail },
      });
      if (dupEmail) {
        return NextResponse.json(
          { success: false, message: `Email "${cleanEmail}" is already registered.` },
          { status: 409, headers },
        );
      }
    }

    const initialStatus: StaffStatus = inviteOnly ? "SUSPENDED" : "ACTIVE";
    const staffRole = role as StaffRole;

    const created = await db.staffUser.create({
      data: {
        name: String(name).trim(),
        username: cleanUsername,
        email: cleanEmail,
        phone: phone ? String(phone).trim() : null,
        passwordHash,
        role: staffRole,
        storeId: storeObj.id,
        status: initialStatus,
      },
    });

    const deviceCode = `TAB-${storeObj.code}-${cleanUsername.toUpperCase()}`;
    await db.device
      .upsert({
        where: { deviceCode },
        update: {
          deviceName: String(assignedDevice || created.name).trim(),
          status: initialStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
          deviceType: staffRole === "KIOSK_USER" ? "KIOSK_TABLET" : "POS_TERMINAL",
        },
        create: {
          deviceCode,
          storeId: storeObj.id,
          deviceName: String(assignedDevice || created.name).trim(),
          deviceType: staffRole === "KIOSK_USER" ? "KIOSK_TABLET" : "POS_TERMINAL",
          status: initialStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        },
      })
      .catch(() => {});

    let setupUrl: string | undefined;
    if (inviteOnly) {
      const token = await createStaffActionToken({
        staffId: created.id,
        purpose: "INVITE",
        passwordHash: created.passwordHash,
        storeCode: storeObj.code,
        role: created.role,
      });
      setupUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;
      if (created.email) {
        await getEmailService().sendTemplate(created.email, "STAFF_INVITE", {
          name: created.name,
          username: created.username,
          roleLabel: "Store Salesman",
          storeName: storeObj.name,
          setupUrl,
        });
      }
    }

    await recordAuditLog({
      actionCategory: "USER_MANAGEMENT",
      action: inviteOnly ? "SALESMAN_INVITED" : "SALESMAN_CREATED",
      entityType: "StaffUser",
      entityId: created.id,
      description: `${created.name} (@${created.username}) assigned to ${storeObj.code} as ${created.role}`,
      actor: staff,
      storeId: storeObj.id,
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: inviteOnly
          ? `Invitation generated for ${created.name} (@${created.username}).`
          : `${created.name} has been assigned to ${storeObj.code} as ${created.role}.`,
        setupUrl,
        data: {
          id: created.id,
          name: created.name,
          username: created.username,
          email: created.email,
          phone: created.phone,
          role: created.role,
          storeCode: storeObj.code,
          status: created.status,
          setupPending: inviteOnly,
        },
      },
      { status: 201, headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to create salesman account.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}
