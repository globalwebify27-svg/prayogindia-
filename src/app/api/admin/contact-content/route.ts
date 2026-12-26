import { NextResponse } from "next/server";
import {
  getContactContent,
  saveContactContent,
  sanitizeContactContent,
  ContactPageContent,
} from "@/lib/contactContentStore";
import { getSecurityHeaders } from "@/lib/security";
import { getStaffOrAdminSession } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "REGIONAL_MANAGER",
  "STORE_MANAGER",
];

async function requireContactAdmin(headers: Record<string, string>) {
  const session = await getStaffOrAdminSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Admin authentication required." },
      { status: 401, headers },
    );
  }
  if (!ALLOWED_ROLES.includes(String(session.role || ""))) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Admin privileges required." },
      { status: 403, headers },
    );
  }
  return null;
}

export async function GET() {
  const headers = getSecurityHeaders();
  const authError = await requireContactAdmin(headers);
  if (authError) return authError;

  const data = getContactContent();
  return NextResponse.json({ success: true, data }, { headers });
}

export async function PUT(request: Request) {
  const headers = getSecurityHeaders();
  const authError = await requireContactAdmin(headers);
  if (authError) return authError;

  try {
    const body = (await request.json()) as Partial<ContactPageContent>;
    const sanitized = sanitizeContactContent(body);
    const saved = saveContactContent(sanitized);

    if (!saved) {
      return NextResponse.json(
        { success: false, message: "Failed to save contact page content." },
        { status: 500, headers },
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Contact page content saved successfully.",
        data: sanitized,
      },
      { headers },
    );
  } catch (err) {
    console.error("PUT /api/admin/contact-content error:", err);
    return NextResponse.json(
      { success: false, message: "Invalid request payload." },
      { status: 400, headers },
    );
  }
}
