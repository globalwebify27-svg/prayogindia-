import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import type { Prisma } from "@prisma/client";

// GET /api/admin/support/tickets - List Support Tickets for Admin Desk
export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");

  if (process.env.DATABASE_URL) {
    try {
      const where: Prisma.SupportTicketWhereInput = {};
      if (status && status !== "all") where.status = status as Prisma.EnumTicketStatusFilter<"SupportTicket"> | Prisma.SupportTicketWhereInput["status"];

      const tickets = await db.supportTicket.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
        orderBy: { updatedAt: "desc" },
      });

      return NextResponse.json({ success: true, data: tickets });
    } catch (error: unknown) {
      return NextResponse.json(
        { success: false, message: (error instanceof Error ? error.message : String(error)) },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ success: true, data: [] });
}
