import { NextResponse } from "next/server";
import { TicketStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";

interface Props {
  params: Promise<{ id: string }>;
}

// PATCH /api/admin/support/[id] — Update ticket status
export async function PATCH(request: Request, { params }: Props) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database not configured." },
      { status: 503 },
    );
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const nextStatus = String(body?.status || "").toUpperCase() as TicketStatus;

    if (!Object.values(TicketStatus).includes(nextStatus)) {
      return NextResponse.json(
        { success: false, message: "Invalid ticket status." },
        { status: 400 },
      );
    }

    const updated = await db.supportTicket.update({
      where: { id },
      data: { status: nextStatus },
      select: { id: true, status: true, updatedAt: true },
    });

    return NextResponse.json({
      success: true,
      message: `Ticket marked as ${nextStatus.replaceAll("_", " ")}.`,
      data: updated,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/support/[id]] Error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to update ticket status." },
      { status: 500 },
    );
  }
}

// DELETE /api/admin/support/[id] — Permanently delete a support ticket
export async function DELETE(_request: Request, { params }: Props) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database not configured." },
      { status: 503 },
    );
  }

  try {
    const { id } = await params;
    await db.supportTicket.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      message: "Support inquiry deleted.",
    });
  } catch (err) {
    console.error("[DELETE /api/admin/support/[id]] Error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to delete support inquiry." },
      { status: 500 },
    );
  }
}
