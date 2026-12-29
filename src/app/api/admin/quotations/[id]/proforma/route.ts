import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { recordQuotationEvent } from "@/lib/quotationEvents";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";
import {
  getStoredQuotations,
  saveStoredQuotation,
} from "@/data/quotationsStore";
import type { Prisma, ProformaStatus } from "@prisma/client";

async function generateProformaNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const count = await db.proformaInvoice.count();
  const seq = String(count + 1).padStart(5, "0");
  return `PRG-PI-${year}-${seq}`;
}

// POST /api/admin/quotations/[id]/proforma — Generate a Proforma Invoice from an existing Quotation + Revision
export async function POST(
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

  const { id } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    const { shippingCharge, validUntil, terms, notes, revisionId } = body as {
      shippingCharge?: number;
      validUntil?: string;
      terms?: string;
      notes?: string;
      revisionId?: string;
    };

    if (isDatabaseAvailable()) {
      const quotation = await db.quotation.findUnique({
        where: { id },
        include: {
          items: true,
          store: true,
          revisions: { orderBy: { revisionNumber: "desc" } },
          proformaInvoices: { orderBy: { createdAt: "desc" } },
        },
      });

      if (quotation) {
        if (
          staff.role === "STORE_MANAGER" &&
          staff.storeId &&
          quotation.storeId !== staff.storeId
        ) {
          return NextResponse.json(
            { success: false, message: "Unauthorized for this store" },
            { status: 403, headers },
          );
        }

        if (["REJECTED", "CANCELLED", "EXPIRED"].includes(quotation.status)) {
          return NextResponse.json(
            {
              success: false,
              message: `Cannot generate Proforma Invoice for a ${quotation.status} quotation.`,
            },
            { status: 400, headers },
          );
        }

        // Duplicate prevention: return active Proforma Invoice if one already exists
        const existingActive = quotation.proformaInvoices.find(
          (pi) => pi.status !== "CANCELLED",
        );
        if (existingActive) {
          return NextResponse.json(
            {
              success: true,
              alreadyExists: true,
              message: `Proforma Invoice ${existingActive.proformaNumber} already exists.`,
              data: existingActive,
            },
            { headers },
          );
        }

        const targetRevision =
          (revisionId
            ? quotation.revisions.find((r) => r.id === revisionId)
            : null) ||
          quotation.revisions.find((r) => r.isApproved) ||
          quotation.revisions[0] ||
          null;

        const shipCost =
          typeof shippingCharge === "number" && shippingCharge >= 0
            ? shippingCharge
            : quotation.shippingCharge;
        const netTaxable = quotation.subtotal - quotation.discountAmount;
        const grandTotal =
          Math.round((netTaxable + quotation.taxAmount + shipCost) * 100) / 100;

        const proformaNumber = await generateProformaNumber();

        const result = await db.$transaction(async (tx) => {
          const proforma = await tx.proformaInvoice.create({
            data: {
              proformaNumber,
              quotationId: quotation.id,
              revisionId: targetRevision?.id || null,
              revisionNumber: targetRevision?.revisionNumber || 1,
              storeId: quotation.storeId,
              userId: quotation.userId,
              companyName: quotation.companyName,
              customerName: quotation.customerName,
              customerEmail: quotation.customerEmail,
              customerPhone: quotation.customerPhone,
              customerGstin: quotation.gstin,
              billingAddress: quotation.billingAddress,
              shippingAddress: quotation.shippingAddress,
              items: quotation.items as unknown as Prisma.InputJsonValue,
              subtotal: quotation.subtotal,
              discountAmount: quotation.discountAmount,
              taxRate: quotation.taxRate,
              taxAmount: quotation.taxAmount,
              shippingCharge: shipCost,
              grandTotal,
              status: "ISSUED",
              validUntil: validUntil
                ? new Date(validUntil)
                : quotation.validUntil,
              notes: notes !== undefined ? notes : quotation.notes,
              terms: terms !== undefined ? terms : quotation.terms,
              createdById: staff.id,
              createdByName: staff.name,
            },
          });

          if (targetRevision && !targetRevision.isApproved) {
            await tx.quotationRevision.update({
              where: { id: targetRevision.id },
              data: { isApproved: true },
            });
          }

          if (quotation.status !== "CONVERTED") {
            await tx.quotation.update({
              where: { id: quotation.id },
              data: {
                status: "ACCEPTED",
                approvedRevisionId:
                  targetRevision?.id || quotation.approvedRevisionId,
                shippingCharge: shipCost,
                grandTotal,
                terms: terms !== undefined ? terms : quotation.terms,
              },
            });
          }

          await recordQuotationEvent(tx, {
            quotationId: quotation.id,
            quoteNumber: quotation.quoteNumber,
            storeId: quotation.storeId,
            type: "UPDATED",
            payload: {
              status: quotation.status === "CONVERTED" ? "CONVERTED" : "ACCEPTED",
              previousStatus: quotation.status,
              proformaNumber: proforma.proformaNumber,
              updatedByName: staff.name,
            },
          });

          return proforma;
        });

        await recordAuditLog({
          actionCategory: "QUOTATION_B2B",
          action: "PROFORMA_GENERATED",
          entityType: "ProformaInvoice",
          entityId: result.id,
          description: `Generated Proforma Invoice ${result.proformaNumber} from Quotation #${quotation.quoteNumber} (Rev #${result.revisionNumber}). Amount: ₹${result.grandTotal.toLocaleString("en-IN")}`,
          actor: staff,
          storeId: quotation.storeId,
          metadata: {
            proformaNumber: result.proformaNumber,
            quotationId: quotation.id,
            quoteNumber: quotation.quoteNumber,
            revisionId: result.revisionId,
          },
          req: request,
        });

        return NextResponse.json(
          {
            success: true,
            message: `Proforma Invoice ${result.proformaNumber} generated.`,
            data: result,
          },
          { status: 201, headers },
        );
      }
    }

    // Stored fallback quotation support
    const storedMatch = getStoredQuotations().find(
      (q) => q.id === id || q.quoteNumber === id,
    );
    if (!storedMatch) {
      return NextResponse.json(
        { success: false, message: "Quotation not found" },
        { status: 404, headers },
      );
    }

    const existingStoredPis = Array.isArray(storedMatch.proformaInvoices)
      ? storedMatch.proformaInvoices
      : [];
    const activeStoredPi = existingStoredPis.find(
      (pi) => pi.status !== "CANCELLED",
    );
    if (activeStoredPi) {
      return NextResponse.json(
        {
          success: true,
          alreadyExists: true,
          message: `Proforma Invoice ${String(activeStoredPi.proformaNumber)} already exists.`,
          data: activeStoredPi,
        },
        { headers },
      );
    }

    const shipCost =
      typeof shippingCharge === "number" && shippingCharge >= 0
        ? shippingCharge
        : storedMatch.shippingCharge || 0;
    const netTaxable =
      (storedMatch.subtotal || 0) - (storedMatch.discountAmount || 0);
    const grandTotal =
      Math.round((netTaxable + (storedMatch.taxAmount || 0) + shipCost) * 100) /
      100;
    const piNumber = storedMatch.quoteNumber.includes("-QT-")
      ? storedMatch.quoteNumber.replace("-QT-", "-PI-")
      : `PI-${storedMatch.quoteNumber}`;

    const newPi = {
      id: `pi-stored-${Date.now()}`,
      proformaNumber: piNumber,
      quotationId: storedMatch.id,
      revisionId: storedMatch.approvedRevisionId || null,
      revisionNumber: Array.isArray(storedMatch.revisions)
        ? storedMatch.revisions.length || 1
        : 1,
      companyName: storedMatch.companyName,
      customerName: storedMatch.customerName,
      customerEmail: storedMatch.customerEmail,
      customerPhone: storedMatch.customerPhone,
      customerGstin: storedMatch.gstin,
      shippingAddress: storedMatch.shippingAddress,
      items: storedMatch.items,
      subtotal: storedMatch.subtotal,
      discountAmount: storedMatch.discountAmount,
      taxRate: storedMatch.taxRate,
      taxAmount: storedMatch.taxAmount,
      shippingCharge: shipCost,
      grandTotal,
      status: "ISSUED",
      validUntil: validUntil || storedMatch.validUntil,
      terms: terms !== undefined ? terms : storedMatch.terms,
      issuedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      createdById: staff.id,
      createdByName: staff.name,
    };

    saveStoredQuotation({
      ...storedMatch,
      status: storedMatch.status === "CONVERTED" ? "CONVERTED" : "ACCEPTED",
      shippingCharge: shipCost,
      grandTotal,
      terms: terms !== undefined ? terms : storedMatch.terms,
      proformaInvoices: [newPi, ...existingStoredPis],
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        success: true,
        message: `Proforma Invoice ${piNumber} generated.`,
        data: newPi,
      },
      { status: 201, headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to generate Proforma Invoice",
      },
      { status: 500, headers },
    );
  }
}

// PATCH /api/admin/quotations/[id]/proforma — Update Proforma Invoice status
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

  const { id } = await params;

  try {
    const body = await request.json();
    const { proformaId, status } = body as {
      proformaId: string;
      status: ProformaStatus;
    };

    const allowedStatuses: ProformaStatus[] = [
      "DRAFT",
      "ISSUED",
      "SENT",
      "PAID",
      "CANCELLED",
    ];
    if (!allowedStatuses.includes(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid Proforma Invoice status" },
        { status: 400, headers },
      );
    }

    if (isDatabaseAvailable() && proformaId && !proformaId.startsWith("pi-stored-")) {
      const existing = await db.proformaInvoice.findUnique({
        where: { id: proformaId },
      });
      if (existing) {
        const updated = await db.proformaInvoice.update({
          where: { id: proformaId },
          data: {
            status,
            sentAt: status === "SENT" ? new Date() : existing.sentAt,
            paidAt: status === "PAID" ? new Date() : existing.paidAt,
          },
        });

        await recordAuditLog({
          actionCategory: "QUOTATION_B2B",
          action: `PROFORMA_STATUS_${status}`,
          entityType: "ProformaInvoice",
          entityId: updated.id,
          description: `Proforma Invoice ${updated.proformaNumber} marked ${status} by ${staff.name}`,
          actor: staff,
          storeId: existing.storeId || undefined,
          req: request,
        });

        return NextResponse.json(
          { success: true, data: updated },
          { headers },
        );
      }
    }

    // Stored fallback
    const storedMatch = getStoredQuotations().find(
      (q) => q.id === id || q.quoteNumber === id,
    );
    if (!storedMatch || !Array.isArray(storedMatch.proformaInvoices)) {
      return NextResponse.json(
        { success: false, message: "Proforma Invoice not found" },
        { status: 404, headers },
      );
    }

    const updatedPis = storedMatch.proformaInvoices.map((pi) =>
      pi.id === proformaId
        ? {
            ...pi,
            status,
            sentAt: status === "SENT" ? new Date().toISOString() : pi.sentAt,
            paidAt: status === "PAID" ? new Date().toISOString() : pi.paidAt,
          }
        : pi,
    );
    saveStoredQuotation({ ...storedMatch, proformaInvoices: updatedPis });

    return NextResponse.json(
      {
        success: true,
        data: updatedPis.find((pi) => pi.id === proformaId),
      },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Failed to update Proforma",
      },
      { status: 500, headers },
    );
  }
}
