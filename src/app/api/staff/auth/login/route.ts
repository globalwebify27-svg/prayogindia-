import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/authUtils";
import {
  AUTH_STAFF_COOKIE_NAME,
  sanitizeStaffUser,
  StaffSessionUser,
} from "@/lib/staffAuth";
import { isStaffInvitedPending } from "@/lib/staffInvites";
import { checkRateLimit, getSecurityHeaders } from "@/lib/security";
import { signSessionToken } from "@/lib/jwt";
import { recordAuditLog } from "@/lib/auditLogger";

export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const clientIp = request.headers.get("x-forwarded-for") || "127.0.0.1";

  const rateLimit = checkRateLimit(`staff_login:${clientIp}`, 10, 60 * 1000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Too many login attempts. Please try again in ${rateLimit.resetInSeconds} seconds.`,
      },
      { status: 429, headers },
    );
  }

  try {
    const body = await request.json();
    const { username, password } = body;

    if (
      !username ||
      !password ||
      typeof username !== "string" ||
      typeof password !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Please enter your username/email and password.",
        },
        { status: 400, headers },
      );
    }

    const cleanIdentifier = username.trim().toLowerCase();
    const normalizedIdentifier = cleanIdentifier
      .replace(/^tab-[a-z0-9]+-/, "")
      .replace(/^@/, "");

    let staffUserRecord: {
      id: string;
      name: string;
      email: string | null;
      username: string;
      passwordHash?: string;
      role: StaffSessionUser["role"];
      storeId: string | null;
      status: StaffSessionUser["status"];
      store?: { id: string; code: string; name: string; status?: string } | null;
      deviceId?: string | null;
      deviceLabel?: string | null;
    } | null = null;
    let isAuthenticated = false;

    // 1. Authoritative Database Lookup (no hardcoded plaintext or passwordless fallbacks)
    try {
      const dbUser = await db.staffUser.findFirst({
        where: {
          OR: [
            { username: cleanIdentifier },
            { username: normalizedIdentifier },
            { email: cleanIdentifier },
          ],
        },
        include: {
          store: {
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
            },
          },
        },
      });

      if (dbUser) {
        if (isStaffInvitedPending(dbUser.passwordHash)) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Account setup is pending. Please open your invitation link to set your password before logging in.",
            },
            { status: 403, headers },
          );
        }

        if (dbUser.status !== "ACTIVE") {
          return NextResponse.json(
            {
              success: false,
              message:
                "This staff account is currently suspended. Please contact your Store Manager or Super Admin.",
            },
            { status: 403, headers },
          );
        }

        if (
          dbUser.role !== "SUPER_ADMIN" &&
          dbUser.store &&
          dbUser.store.status !== "Operational"
        ) {
          await recordAuditLog({
            actionCategory: "AUTH",
            action: "STAFF_LOGIN_BLOCKED_STORE_INACTIVE",
            entityType: "Store",
            entityId: dbUser.store.id,
            description: `Blocked login for ${dbUser.username} — store ${dbUser.store.code} is ${dbUser.store.status}`,
            actor: {
              id: dbUser.id,
              name: dbUser.name,
              role: dbUser.role,
              email: dbUser.email,
            },
            storeId: dbUser.store.id,
            req: request,
          });
          return NextResponse.json(
            {
              success: false,
              message: `Store access for ${dbUser.store.name} (${dbUser.store.code}) is currently ${dbUser.store.status}. Please contact Super Admin.`,
            },
            { status: 403, headers },
          );
        }

        const isMatch = await verifyPassword(password, dbUser.passwordHash);
        if (!isMatch) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Invalid credentials. Please verify your username/email and password.",
            },
            { status: 401, headers },
          );
        }

        staffUserRecord = {
          id: dbUser.id,
          name: dbUser.name,
          email: dbUser.email,
          username: dbUser.username,
          role: dbUser.role,
          storeId: dbUser.storeId,
          status: dbUser.status,
          store: dbUser.store,
        };
        isAuthenticated = true;

        // Update lastLogin on matching device record if present
        const storeCodeUpper = dbUser.store?.code?.toUpperCase();
        if (storeCodeUpper) {
          const devCode = `TAB-${storeCodeUpper}-${dbUser.username.toUpperCase()}`;
          await db.device
            .updateMany({
              where: { OR: [{ deviceCode: devCode }, { deviceCode: cleanIdentifier.toUpperCase() }] },
              data: { lastLogin: new Date() },
            })
            .catch(() => {});
        }
      }
    } catch (dbErr) {
      console.warn("Prisma staff lookup warning:", dbErr);
    }

    if (!isAuthenticated || !staffUserRecord) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid credentials or account does not exist.",
        },
        { status: 401, headers },
      );
    }

    if (staffUserRecord.status && staffUserRecord.status !== "ACTIVE") {
      return NextResponse.json(
        {
          success: false,
          message:
            "This staff account is currently suspended. Please contact Super Admin.",
        },
        { status: 403, headers },
      );
    }

    const sessionPayload: StaffSessionUser = sanitizeStaffUser(staffUserRecord);
    if (staffUserRecord.deviceId) sessionPayload.deviceId = staffUserRecord.deviceId;
    if (staffUserRecord.deviceLabel) sessionPayload.deviceLabel = staffUserRecord.deviceLabel;

    let redirectTo = "/admin/dashboard";
    if (
      sessionPayload.role === "STORE_MANAGER" ||
      sessionPayload.role === "REGIONAL_MANAGER"
    ) {
      redirectTo = "/store/dashboard";
    } else if (
      sessionPayload.role === "KIOSK_USER" ||
      sessionPayload.role === "POS_CASHIER"
    ) {
      const storeSlug = sessionPayload.storeCode?.toLowerCase() || "ranchi";
      redirectTo = `/walk-in/${storeSlug}`;
    }

    await recordAuditLog({
      actionCategory: "AUTH",
      action: "STAFF_LOGIN_SUCCESS",
      entityType: "StaffUser",
      entityId: sessionPayload.id,
      description: `Staff login: ${sessionPayload.name} (@${sessionPayload.username}, ${sessionPayload.role})`,
      actor: sessionPayload,
      storeId: sessionPayload.storeId,
      req: request,
    });

    const isFieldStaff =
      sessionPayload.role === "KIOSK_USER" || sessionPayload.role === "POS_CASHIER";
    const maxAgeSeconds = isFieldStaff
      ? 60 * 60 * 12
      : sessionPayload.role === "STORE_MANAGER"
        ? 60 * 60 * 10
        : 60 * 60 * 12;

    const sessionJwt = await signSessionToken(
      sessionPayload,
      sessionPayload.role === "STORE_MANAGER" ? "10h" : "12h",
    );

    const response = NextResponse.json(
      {
        success: true,
        message: `Welcome back, ${sessionPayload.name}!`,
        user: sessionPayload,
        redirectTo,
      },
      { headers },
    );

    response.cookies.set({
      name: AUTH_STAFF_COOKIE_NAME,
      value: sessionJwt,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: maxAgeSeconds,
    });

    return response;
  } catch (error) {
    console.error("Staff login error:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Authentication server error. Please try again.",
      },
      { status: 500, headers },
    );
  }
}
