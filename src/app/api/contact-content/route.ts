import { NextResponse } from "next/server";
import { getContactContent } from "@/lib/contactContentStore";
import { getSecurityHeaders } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = getSecurityHeaders();
  const data = getContactContent();
  return NextResponse.json({ success: true, data }, { headers });
}
