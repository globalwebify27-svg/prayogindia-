import { NextResponse } from "next/server";
import {
  getAllServicesContent,
  updateServiceContent,
  EditableServiceContent,
} from "@/lib/servicesContentStore";
import { getSecurityHeaders } from "@/lib/security";
import { getStaffOrAdminSession } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "REGIONAL_MANAGER",
  "STORE_MANAGER",
];

async function requireServicesAdmin(headers: Record<string, string>) {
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
  const authError = await requireServicesAdmin(headers);
  if (authError) return authError;

  return NextResponse.json(
    { success: true, data: getAllServicesContent() },
    { headers },
  );
}

export async function PUT(request: Request) {
  const headers = getSecurityHeaders();
  const authError = await requireServicesAdmin(headers);
  if (authError) return authError;

  try {
    const body = (await request.json()) as Partial<EditableServiceContent> & {
      id?: string;
    };
    if (!body.id) {
      return NextResponse.json(
        { success: false, message: "Service id is required." },
        { status: 400, headers },
      );
    }

    const updated = updateServiceContent({ ...body, id: body.id });
    if (!updated) {
      return NextResponse.json(
        { success: false, message: "Service not found or failed to save." },
        { status: 404, headers },
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: `"${updated.name}" updated and published live.`,
        data: updated,
      },
      { headers },
    );
  } catch (err) {
    console.error("PUT /api/admin/services-content error:", err);
    return NextResponse.json(
      { success: false, message: "Invalid request payload." },
      { status: 400, headers },
    );
  }
}
