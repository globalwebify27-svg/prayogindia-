import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSecurityHeaders, checkRateLimit } from "@/lib/security";
import { createStaffActionToken, getAppBaseUrl } from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

// POST /api/staff/auth/forgot-password — Dispatch password reset link to staff email
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const clientIp = request.headers.get("x-forwarded-for") || "127.0.0.1";

  const rl = checkRateLimit(`staff_forgot:${clientIp}`, 5, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Too many reset requests. Please try again in ${rl.resetInSeconds} seconds.`,
      },
      { status: 429, headers },
    );
  }

  try {
    const body = await request.json();
    const identifier = String(body?.identifier || "").trim().toLowerCase();

    if (!identifier) {
      return NextResponse.json(
        { success: false, message: "Please enter your staff username or email." },
        { status: 400, headers },
      );
    }

    if (true) {
      const staff = await db.staffUser.findFirst({
        where: {
          OR: [{ username: identifier }, { email: identifier }],
        },
        include: {
          store: { select: { id: true, code: true, name: true } },
        },
      });

      if (staff && staff.status === "ACTIVE" && staff.email) {
        const token = await createStaffActionToken({
          staffId: staff.id,
          purpose: "RESET_PASSWORD",
          passwordHash: staff.passwordHash,
          storeCode: staff.store?.code || null,
          role: staff.role,
        });

        const baseUrl = getAppBaseUrl(request);
        const resetUrl = `${baseUrl}/staff/setup-password?token=${encodeURIComponent(token)}`;

        await getEmailService().sendTemplate(staff.email, "STAFF_PASSWORD_RESET", {
          name: staff.name,
          resetUrl,
        });

        await recordAuditLog({
          actionCategory: "AUTH",
          action: "STAFF_PASSWORD_RESET_REQUESTED",
          entityType: "StaffUser",
          entityId: staff.id,
          description: `Password reset email dispatched for @${staff.username}`,
          actor: { id: staff.id, name: staff.name, role: staff.role, email: staff.email },
          storeId: staff.storeId,
          req: request,
        });
      }
    }

    // Generic response prevents account enumeration
    return NextResponse.json(
      {
        success: true,
        message:
          "If an active staff account with an email matches that identifier, a password reset link has been sent.",
      },
      { headers },
    );
  } catch (err) {
    console.error("Forgot staff password error:", err);
    return NextResponse.json(
      { success: false, message: "Unable to process password reset request." },
      { status: 500, headers },
    );
  }
}
