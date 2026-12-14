import { NextRequest, NextResponse } from "next/server";
import pincodesData from "@/data/pincodes.json";

const pincodes = pincodesData as unknown as Record<string, string[]>;

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")?.trim() || "";
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { success: false, message: "Please provide a valid 6-digit PIN code." },
      { status: 400 }
    );
  }

  const entry = pincodes[code];
  if (!entry) {
    return NextResponse.json(
      { success: false, message: "PIN code not found." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      pincode: code,
      city: entry[0],
      state: entry[1],
    },
    {
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    }
  );
}
