import { NextResponse } from "next/server";
import {
  getAllServicesContent,
  getServiceContentBySlug,
} from "@/lib/servicesContentStore";
import { getSecurityHeaders } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug")?.trim();

  if (slug) {
    return NextResponse.json(
      { success: true, data: getServiceContentBySlug(slug) },
      { headers },
    );
  }

  return NextResponse.json(
    { success: true, data: getAllServicesContent() },
    { headers },
  );
}
