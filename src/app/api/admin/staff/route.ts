import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { MOCK_STAFF_USERS } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { hashPassword, normalizeEmail } from "@/lib/authUtils";
import { getSecurityHeaders } from "@/lib/security";
import { StaffRole, StaffStatus } from "@prisma/client";
import {
  createStaffActionToken,
  generateInvitedPasswordPlaceholder,
  getAppBaseUrl,
  isStaffInvitedPending,
} from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

// GET /api/admin/staff - List staff users (SUPER_ADMIN sees all, STORE_MANAGER sees own store)
export async function GET() {
  const headers = getSecurityHeaders();
  const currentStaff = await getStaffOrAdminSession();

  if (
    !currentStaff ||
    (currentStaff.role !== "SUPER_ADMIN" &&
      currentStaff.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Super Admin or Store Manager access required.",
      },
      { status: 403, headers },
    );
  }

  const isSuperAdmin = currentStaff.role === "SUPER_ADMIN";
  const managerStoreId = currentStaff.storeId;
  const managerStoreCode = currentStaff.storeCode?.toUpperCase();

  if (process.env.DATABASE_URL) {
    try {
      const whereClause: Record<string, unknown> = {};
      if (!isSuperAdmin) {
        whereClause.OR = [
          ...(managerStoreId ? [{ storeId: managerStoreId }] : []),
          ...(managerStoreCode ? [{ store: { code: managerStoreCode } }] : []),
        ];
      }

      const users = await db.staffUser.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          role: true,
          storeId: true,
          phone: true,
          employeeCode: true,
          salesTarget: true,
          incentiveRules: true,
          status: true,
          passwordHash: true,
          createdAt: true,
          store: {
            select: {
              id: true,
              name: true,
              code: true,
              city: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      const sanitizedUsers = users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        username: u.username,
        role: u.role,
        storeId: u.storeId,
        phone: u.phone,
        employeeCode: u.employeeCode,
        salesTarget: u.salesTarget,
        incentiveRules: u.incentiveRules,
        status: u.status,
        setupPending: isStaffInvitedPending(u.passwordHash),
        createdAt: u.createdAt,
        store: u.store,
      }));

      return NextResponse.json(
        { success: true, isSuperAdmin, data: sanitizedUsers },
        { headers },
      );
    } catch (error) {
      console.warn("DB error fetching staff, falling back to mock:", error);
    }
  }

  let mockList = Object.values(MOCK_STAFF_USERS).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    username: u.username,
    role: u.role,
    storeId: u.storeId,
    phone: "+91 98765 43210",
    status: u.status,
    setupPending: false,
    createdAt: new Date().toISOString(),
    store: u.storeCode
      ? {
          id: u.storeId,
          name: u.storeName,
          code: u.storeCode,
          city: u.storeCode,
        }
      : null,
  }));

  if (!isSuperAdmin) {
    mockList = mockList.filter(
      (u) =>
        u.storeId === managerStoreId ||
        (u.store?.code && u.store.code.toUpperCase() === managerStoreCode),
    );
  }

  return NextResponse.json(
    { success: true, isSuperAdmin, data: mockList },
    { headers },
  );
}

// POST /api/admin/staff - Invite or Create Staff / Manager / Salesman
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const currentStaff = await getStaffOrAdminSession();

  if (
    !currentStaff ||
    (currentStaff.role !== "SUPER_ADMIN" &&
      currentStaff.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Super Admin or Store Manager access required.",
      },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      name,
      email,
      username,
      password,
      employeeCode,
      salesTarget,
      incentiveRules,
      inviteOnly = !password,
      role,
      storeId: requestedStoreId,
      phone,
    } = body;

    if (!name || !username || !role) {
      return NextResponse.json(
        {
          success: false,
          message: "Name, username, and role are required.",
        },
        { status: 400, headers },
      );
    }

    if (!inviteOnly && (!password || String(password).length < 8)) {
      return NextResponse.json(
        {
          success: false,
          message: "Password must be at least 8 characters (or send an invitation instead).",
        },
        { status: 400, headers },
      );
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const cleanEmail = email ? normalizeEmail(String(email)) : null;
    const staffRole = role as StaffRole;

    let assignedStoreId = requestedStoreId ? String(requestedStoreId) : null;

    if (currentStaff.role === "STORE_MANAGER") {
      if (staffRole !== "KIOSK_USER" && staffRole !== "POS_CASHIER") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Forbidden. Store Managers can only create Salesman / POS Cashier / Kiosk accounts.",
          },
          { status: 403, headers },
        );
      }

      if (
        requestedStoreId &&
        requestedStoreId !== currentStaff.storeId &&
        String(requestedStoreId).toUpperCase() !== currentStaff.storeCode?.toUpperCase()
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `Forbidden. You can only create staff for your assigned store.`,
          },
          { status: 403, headers },
        );
      }

      assignedStoreId = currentStaff.storeId || currentStaff.storeCode || null;
    } else if (staffRole === "SUPER_ADMIN") {
      assignedStoreId = null;
    } else if (!assignedStoreId) {
      return NextResponse.json(
        {
          success: false,
          message: "Store assignment is required for Store Managers and Salesmen.",
        },
        { status: 400, headers },
      );
    }

    if (assignedStoreId && process.env.DATABASE_URL) {
      const storeObj = await db.store.findFirst({
        where: {
          OR: [
            { id: assignedStoreId },
            { code: assignedStoreId.toUpperCase() },
          ],
        },
      });
      if (!storeObj) {
        return NextResponse.json(
          { success: false, message: "Assigned store not found." },
          { status: 404, headers },
        );
      }
      assignedStoreId = storeObj.id;
    }

    const passwordHash = inviteOnly
      ? generateInvitedPasswordPlaceholder()
      : await hashPassword(String(password));
    const initialStatus: StaffStatus = inviteOnly ? "SUSPENDED" : "ACTIVE";

    if (process.env.DATABASE_URL) {
      const existingUser = await db.staffUser.findUnique({
        where: { username: cleanUsername },
      });
      if (existingUser) {
        return NextResponse.json(
          {
            success: false,
            message: `Username "${cleanUsername}" is already taken.`,
          },
          { status: 409, headers },
        );
      }

      if (cleanEmail) {
        const existingEmail = await db.staffUser.findUnique({
          where: { email: cleanEmail },
        });
        if (existingEmail) {
          return NextResponse.json(
            {
              success: false,
              message: `Email "${cleanEmail}" is already registered.`,
            },
            { status: 409, headers },
          );
        }
      }

      const created = await db.staffUser.create({
        data: {
          name: String(name).trim(),
          email: cleanEmail,
          username: cleanUsername,
          passwordHash,
          role: staffRole,
          storeId: assignedStoreId,
          phone: phone ? String(phone).trim() : null,
          employeeCode: employeeCode ? String(employeeCode).trim() : null,
          salesTarget:
            salesTarget !== undefined && salesTarget !== null && salesTarget !== ""
              ? Number(salesTarget)
              : null,
          incentiveRules: incentiveRules ? String(incentiveRules).trim() : null,
          status: initialStatus,
        },
        include: {
          store: {
            select: { id: true, name: true, code: true, city: true },
          },
        },
      });

      if (
        (staffRole === "KIOSK_USER" || staffRole === "POS_CASHIER") &&
        assignedStoreId
      ) {
        const deviceCode = `TAB-${created.store?.code || "STR"}-${cleanUsername.toUpperCase()}`;
        await db.device
          .upsert({
            where: { deviceCode },
            update: {
              deviceName: created.name,
              status: initialStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
              deviceType:
                staffRole === "KIOSK_USER" ? "KIOSK_TABLET" : "POS_TERMINAL",
            },
            create: {
              deviceCode,
              storeId: assignedStoreId,
              deviceName: created.name,
              deviceType:
                staffRole === "KIOSK_USER" ? "KIOSK_TABLET" : "POS_TERMINAL",
              status: initialStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
            },
          })
          .catch((e) => console.warn("Device register warning:", e));
      }

      let setupUrl: string | undefined;
      if (inviteOnly) {
        const token = await createStaffActionToken({
          staffId: created.id,
          purpose: "INVITE",
          passwordHash: created.passwordHash,
          storeCode: created.store?.code || null,
          role: created.role,
        });
        setupUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;

        if (created.email) {
          await getEmailService().sendTemplate(created.email, "STAFF_INVITE", {
            name: created.name,
            username: created.username,
            roleLabel: created.role.replace(/_/g, " "),
            storeName: created.store?.name || "Prayog India Store",
            setupUrl,
          });
        }
      }

      await recordAuditLog({
        actionCategory: "USER_MANAGEMENT",
        action: inviteOnly ? "STAFF_INVITED" : "STAFF_CREATED",
        entityType: "StaffUser",
        entityId: created.id,
        description: `${inviteOnly ? "Invited" : "Created"} ${created.role} @${created.username} for ${created.store?.name || "HQ"}`,
        actor: currentStaff,
        storeId: created.storeId,
        req: request,
      });

      return NextResponse.json(
        {
          success: true,
          message: inviteOnly
            ? `Invitation created for @${created.username}. Share the setup link to activate.`
            : `Staff account @${created.username} created.`,
          data: {
            id: created.id,
            name: created.name,
            username: created.username,
            email: created.email,
            role: created.role,
            status: created.status,
            setupPending: inviteOnly,
            store: created.store,
          },
          setupUrl,
        },
        { status: 201, headers },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Database not configured. Staff creation requires database connectivity.",
      },
      { status: 503, headers },
    );
  } catch (error) {
    console.error("Error creating staff user:", error);
    const msg = error instanceof Error ? error.message : "Failed to create staff account.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}
