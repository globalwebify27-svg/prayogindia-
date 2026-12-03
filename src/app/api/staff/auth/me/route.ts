import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";

export async function GET() {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Staff session required." },
      { status: 401, headers },
    );
  }

  if (staff.role !== "SUPER_ADMIN" && (staff.storeId || staff.storeCode) && isDatabaseAvailable()) {
    try {
      const store = await db.store.findFirst({
        where: staff.storeId
          ? { id: staff.storeId }
          : { code: String(staff.storeCode).toUpperCase() },
        select: { status: true, name: true, code: true },
      });
      if (store && store.status !== "Operational") {
        return NextResponse.json(
          {
            success: false,
            message: `Store access for ${store.name} (${store.code}) is currently ${store.status}.`,
          },
          { status: 403, headers },
        );
      }
    } catch {
      // Keep fallback compatibility when DB is offline
    }
  }

  return NextResponse.json(
    {
      success: true,
      user: staff,
    },
    { headers },
  );
}
