import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedCustomer } from "@/lib/authUtils";

/**
 * GET /api/notifications
 * Returns paginated notifications belonging strictly to the authenticated customer.
 */
export async function GET(request: Request) {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "10", 10)),
  );

  if (process.env.DATABASE_URL) {
    try {
      const total = await db.notification.count({ where: { userId: user.id } });
      const totalPages = Math.ceil(total / limit) || 1;

      const items = await db.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      });

      return NextResponse.json({
        success: true,
        data: {
          items,
          page,
          limit,
          total,
          totalPages,
        },
      });
    } catch (error: unknown) {
      return NextResponse.json(
        {
          success: false,
          message: (error instanceof Error ? error.message : String(error)) || "Failed to fetch notifications.",
        },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      items: [],
      page: 1,
      limit,
      total: 0,
      totalPages: 0,
    },
    source: "mock",
  });
}
