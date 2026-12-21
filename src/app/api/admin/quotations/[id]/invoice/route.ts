import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";
import type { InvoiceStatus } from "@prisma/client";

// PATCH /api/admin/quotations/[id]/invoice — Update Tax Invoice status & paidAmount
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff =
    (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  await params;

  try {
    const body = await request.json();
    const { invoiceId, status, paidAmount } = body as {
      invoiceId: string;
      status: InvoiceStatus;
      paidAmount?: number;
    };

    const allowed: InvoiceStatus[] = [
      "DRAFT",
      "ISSUED",
      "PARTIALLY_PAID",
      "PAID",
      "OVERDUE",
      "CANCELLED",
    ];
    if (!allowed.includes(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid Tax Invoice status" },
        { status: 400, headers },
      );
    }

    if (!isDatabaseAvailable() || !invoiceId) {
      return NextResponse.json(
        { success: false, message: "Invoice not found" },
        { status: 404, headers },
      );
    }

    const existing = await db.invoice.findUnique({
      where: { id: invoiceId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Invoice not found" },
        { status: 404, headers },
      );
    }

    const nextPaid =
      status === "PAID"
        ? existing.totalAmount
        : typeof paidAmount === "number" && paidAmount >= 0
          ? Math.min(existing.totalAmount, paidAmount)
          : existing.paidAmount;

    const updated = await db.$transaction(async (tx) => {
      const inv = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status,
          paidAmount: nextPaid,
        },
      });

      if (status === "PAID" && existing.orderId) {
        await tx.order.update({
          where: { id: existing.orderId },
          data: { paymentStatus: "PAID" },
        });
      }

      return inv;
    });

    await recordAuditLog({
      actionCategory: "QUOTATION_B2B",
      action: `INVOICE_STATUS_${status}`,
      entityType: "Invoice",
      entityId: updated.id,
      description: `Tax Invoice ${updated.invoiceNumber} status updated to ${status} (Paid: ₹${nextPaid.toLocaleString("en-IN")}) by ${staff.name}`,
      actor: staff,
      req: request,
    });

    return NextResponse.json({ success: true, data: updated }, { headers });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to update invoice",
      },
      { status: 500, headers },
    );
  }
}
