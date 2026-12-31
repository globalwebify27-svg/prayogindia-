import { NextResponse } from "next/server";
import { isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { expireOverdueReservations } from "@/lib/stockFreezeEngine";

// POST /api/stock-freeze/expire — Auto-expire overdue reservations (Admin or CRON_SECRET)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  const isCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isCron) {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 403, headers },
      );
    }
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const summary = await expireOverdueReservations();
    return NextResponse.json(
      {
        success: true,
        message:
          summary.expiredCount > 0
            ? `Expired ${summary.expiredCount} reservation(s) and restored ${summary.releasedUnits} unit(s).`
            : "No overdue reservations found.",
        data: summary,
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Expiry job failed.",
      },
      { status: 500, headers },
    );
  }
}
