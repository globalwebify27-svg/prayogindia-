import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/authUtils";
import {
  getPasswordFingerprint,
  verifyStaffActionToken,
} from "@/lib/staffInvites";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";

// GET /api/staff/auth/setup-password?token=... — Verify invite/reset token & return safe metadata
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") || "";

  const payload = await verifyStaffActionToken(token);
  if (!payload) {
    return NextResponse.json(
      { success: false, message: "Invalid or expired setup link." },
      { status: 400, headers },
    );
  }

  try {
    const user = await db.staffUser.findUnique({
      where: { id: payload.staffId },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        passwordHash: true,
        store: {
          select: { id: true, code: true, name: true, status: true },
        },
      },
    });

    if (!user || getPasswordFingerprint(user.passwordHash) !== payload.pwdFingerprint) {
      return NextResponse.json(
        {
          success: false,
          message: "This setup link has already been used or is no longer valid.",
        },
        { status: 400, headers },
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          purpose: payload.purpose,
          name: user.name,
          username: user.username,
          email: user.email,
          role: user.role,
          storeCode: user.store?.code || payload.storeCode || null,
          storeName: user.store?.name || null,
        },
      },
      { headers },
    );
  } catch (err) {
    console.error("Verify setup-password token error:", err);
    return NextResponse.json(
      { success: false, message: "Unable to validate setup link." },
      { status: 500, headers },
    );
  }
}

// POST /api/staff/auth/setup-password — Set password & activate invited account (single-use)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();

  try {
    const body = await request.json();
    const { token, password, confirmPassword } = body;

    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { success: false, message: "Setup token is required." },
        { status: 400, headers },
      );
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        {
          success: false,
          message: "Password must be at least 8 characters long.",
        },
        { status: 400, headers },
      );
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return NextResponse.json(
        { success: false, message: "Passwords do not match." },
        { status: 400, headers },
      );
    }

    const payload = await verifyStaffActionToken(token);
    if (!payload) {
      return NextResponse.json(
        { success: false, message: "Invalid or expired setup link." },
        { status: 400, headers },
      );
    }

    const user = await db.staffUser.findUnique({
      where: { id: payload.staffId },
      include: {
        store: { select: { id: true, code: true, name: true, status: true } },
      },
    });

    if (!user || getPasswordFingerprint(user.passwordHash) !== payload.pwdFingerprint) {
      return NextResponse.json(
        {
          success: false,
          message: "This setup link has already been used or expired.",
        },
        { status: 400, headers },
      );
    }

    const newHash = await hashPassword(password);

    await db.staffUser.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        status: "ACTIVE",
      },
    });

    await recordAuditLog({
      actionCategory: "AUTH",
      action:
        payload.purpose === "INVITE"
          ? "STAFF_INVITE_ACCEPTED"
          : "STAFF_PASSWORD_RESET_COMPLETED",
      entityType: "StaffUser",
      entityId: user.id,
      description: `${user.name} (@${user.username}) set their password via ${payload.purpose} link`,
      actor: { id: user.id, name: user.name, role: user.role, email: user.email },
      storeId: user.storeId,
      req: request,
    });

    const storeSlug = user.store?.code?.toLowerCase() || "ranchi";
    const loginPath =
      user.role === "SUPER_ADMIN"
        ? "/admin/login"
        : user.role === "STORE_MANAGER" || user.role === "REGIONAL_MANAGER"
          ? `/${storeSlug}/storemanager`
          : `/walk-in/${storeSlug}`;

    return NextResponse.json(
      {
        success: true,
        message: "Password saved successfully. You can now sign in.",
        loginPath,
        role: user.role,
        storeCode: user.store?.code || null,
        storeStatus: user.store?.status || null,
      },
      { headers },
    );
  } catch (err) {
    console.error("Setup password error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to save password." },
      { status: 500, headers },
    );
  }
}
