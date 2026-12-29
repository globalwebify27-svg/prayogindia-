import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";
import { recordQuotationEvent } from "@/lib/quotationEvents";
import {
  getStoredQuotations,
  saveStoredQuotation,
  updateStoredQuotationStatus,
  deleteStoredQuotation,
  type StoredQuotation,
} from "@/data/quotationsStore";
import type { Prisma } from "@prisma/client";

// GET /api/admin/quotations/[id] — Full quotation detail with items, store, revisions, and linked order
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff = (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  const { id } = await params;

  if (isDatabaseAvailable()) {
    try {
      const quotation = await db.quotation.findUnique({
        where: { id },
        include: {
          store: true,
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  images: true,
                  sku: true,
                  mrp: true,
                },
              },
            },
          },
          revisions: {
            orderBy: { revisionNumber: "desc" },
          },
          proformaInvoices: {
            orderBy: { createdAt: "desc" },
          },
          invoices: {
            orderBy: { createdAt: "desc" },
          },
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              totalAmount: true,
              createdAt: true,
              invoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  status: true,
                  paidAmount: true,
                  totalAmount: true,
                  createdAt: true,
                },
              },
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              customerType: true,
            },
          },
        },
      });

      if (quotation) {
        return NextResponse.json({ success: true, data: quotation }, { headers });
      }
    } catch (error: unknown) {
      console.warn("Database quotation lookup failed, checking stored fallback:", (error instanceof Error ? error.message : undefined));
    }
  }

  // Check stored quotations
  const storedList = getStoredQuotations();
  const storedQuote = storedList.find(
    (q) => q.id === id || q.quoteNumber === id,
  );

  if (storedQuote) {
    return NextResponse.json({ success: true, data: storedQuote }, { headers });
  }

  return NextResponse.json(
    { success: false, message: "Quotation not found" },
    { status: 404, headers },
  );
}

// PATCH /api/admin/quotations/[id] — Admin updates quote, modifies items/pricing, changes status, or adds revisions
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff = (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const {
      status,
      storeId,
      institutionType,
      companyName,
      customerName,
      customerEmail,
      customerPhone,
      gstin,
      billingAddress,
      shippingAddress,
      validUntil,
      taxRate,
      shippingCharge,
      notes,
      terms,
      adminNotes,
      revisionReason,
      salesExecutiveId,
      inquiryStatus,
      followUpNotes,
      items, // optional updated items list
    } = body;

    if (process.env.DATABASE_URL) {
      const existing = await db.quotation.findUnique({
        where: { id },
        include: {
          items: true,
          revisions: { orderBy: { revisionNumber: "desc" }, take: 1 },
        },
      });

      if (!existing) {
        const storedMatch = getStoredQuotations().find(
          (q) => q.id === id || q.quoteNumber === id,
        );
        if (!storedMatch) {
          return NextResponse.json(
            { success: false, message: "Quotation not found" },
            { status: 404, headers },
          );
        }

        if (storedMatch.status === "CONVERTED") {
          return NextResponse.json(
            {
              success: false,
              message:
                "Cannot edit a quotation that has already been converted to an order.",
            },
            { status: 400, headers },
          );
        }

        const currentTaxRate =
          typeof taxRate === "number" ? taxRate : storedMatch.taxRate ?? 18;
        const shipCost =
          typeof shippingCharge === "number"
            ? shippingCharge
            : storedMatch.shippingCharge ?? 0;

        let nextItems = storedMatch.items || [];
        let nextSubtotal = storedMatch.subtotal ?? 0;
        let nextDiscount = storedMatch.discountAmount ?? 0;
        let nextTax = storedMatch.taxAmount ?? 0;
        let nextGrandTotal = storedMatch.grandTotal ?? 0;

        if (Array.isArray(items)) {
          let sub = 0;
          let discSum = 0;
          nextItems = (
            items as Array<{
              productId?: string | null;
              variantId?: string | null;
              productName?: string;
              name?: string;
              productSku?: string;
              sku?: string;
              quantity: string | number;
              unitPrice: string | number;
              discountPct?: string | number;
              taxRate?: string | number;
            }>
          ).map((item) => {
            const qty = Math.max(1, parseInt(String(item.quantity), 10) || 1);
            const unitPrice = parseFloat(String(item.unitPrice)) || 0;
            const discountPct = parseFloat(String(item.discountPct ?? 0)) || 0;
            const lineGross = qty * unitPrice;
            const lineDiscount =
              Math.round(lineGross * (discountPct / 100) * 100) / 100;
            const lineTotal = lineGross - lineDiscount;
            sub += lineGross;
            discSum += lineDiscount;
            return {
              productId: item.productId || null,
              variantId: item.variantId || null,
              productName: item.productName || item.name || "Component",
              productSku: item.productSku || item.sku || "PRG-ITEM",
              quantity: qty,
              unitPrice,
              discountPct,
              taxRate:
                parseFloat(String(item.taxRate ?? currentTaxRate)) ||
                currentTaxRate,
              total: lineTotal,
            };
          });
          const netTaxable = sub - discSum;
          nextSubtotal = sub;
          nextDiscount = discSum;
          nextTax =
            Math.round(netTaxable * (currentTaxRate / 100) * 100) / 100;
          nextGrandTotal =
            Math.round((netTaxable + nextTax + shipCost) * 100) / 100;
        }

        const existingRevs = Array.isArray(storedMatch.revisions)
          ? storedMatch.revisions
          : [];
        const nextRevNum = existingRevs.length + 1;
        const resolvedStoredStatus =
          status ||
          (Array.isArray(items) &&
          ["SENT", "VIEWED", "NEGOTIATION"].includes(storedMatch.status)
            ? "REVISED"
            : storedMatch.status);
        const revId = `rev-stored-${Date.now()}`;
        const newRevision = {
          id: revId,
          revisionNumber: nextRevNum,
          changedByRole: staff.role,
          changedById: staff.id,
          changedByName: staff.name,
          changeNotes:
            revisionReason ||
            (status
              ? `Quotation updated to ${status} by ${staff.name}`
              : `Quotation revised by ${staff.name}`),
          isApproved: resolvedStoredStatus === "ACCEPTED",
          subtotal: nextSubtotal,
          discountAmount: nextDiscount,
          taxAmount: nextTax,
          grandTotal: nextGrandTotal,
          createdAt: new Date().toISOString(),
          snapshotJson: JSON.stringify({
            companyName:
              companyName !== undefined ? companyName : storedMatch.companyName,
            customerName:
              customerName !== undefined
                ? customerName
                : storedMatch.customerName,
            status: resolvedStoredStatus,
            subtotal: nextSubtotal,
            discountAmount: nextDiscount,
            taxAmount: nextTax,
            grandTotal: nextGrandTotal,
            items: nextItems,
          }),
        };

        const updatedStored: StoredQuotation = {
          ...storedMatch,
          status: resolvedStoredStatus,
          approvedRevisionId:
            resolvedStoredStatus === "ACCEPTED"
              ? revId
              : storedMatch.approvedRevisionId,
          revisions: [newRevision, ...existingRevs],
          institutionType:
            institutionType !== undefined
              ? institutionType
              : storedMatch.institutionType,
          companyName:
            companyName !== undefined ? companyName : storedMatch.companyName,
          customerName:
            customerName !== undefined
              ? customerName
              : storedMatch.customerName,
          customerEmail:
            customerEmail !== undefined
              ? customerEmail
              : storedMatch.customerEmail,
          customerPhone:
            customerPhone !== undefined
              ? customerPhone
              : storedMatch.customerPhone,
          gstin: gstin !== undefined ? gstin || null : storedMatch.gstin,
          billingAddress:
            billingAddress !== undefined
              ? billingAddress || null
              : storedMatch.billingAddress,
          shippingAddress:
            shippingAddress !== undefined
              ? shippingAddress || null
              : storedMatch.shippingAddress,
          validUntil: validUntil
            ? new Date(validUntil).toISOString()
            : storedMatch.validUntil,
          taxRate: currentTaxRate,
          shippingCharge: shipCost,
          notes: notes !== undefined ? notes : storedMatch.notes,
          terms: terms !== undefined ? terms : storedMatch.terms,
          adminNotes:
            adminNotes !== undefined ? adminNotes : storedMatch.adminNotes,
          items: nextItems,
          subtotal: nextSubtotal,
          discountAmount: nextDiscount,
          taxAmount: nextTax,
          grandTotal: nextGrandTotal,
          updatedAt: new Date().toISOString(),
        };

        saveStoredQuotation(updatedStored);

        return NextResponse.json(
          {
            success: true,
            message: "Quotation updated successfully.",
            data: updatedStored,
          },
          { headers },
        );
      }

      // Prevent edits if already converted
      if (existing.status === "CONVERTED") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Cannot edit a quotation that has already been converted to an order.",
          },
          { status: 400, headers },
        );
      }

      // Store scoping
      if (
        staff.role === "STORE_MANAGER" &&
        staff.storeId &&
        existing.storeId !== staff.storeId
      ) {
        return NextResponse.json(
          { success: false, message: "Unauthorized for this store" },
          { status: 403, headers },
        );
      }

      const updateData: Prisma.QuotationUncheckedUpdateInput = {};
      if (status) updateData.status = status;
      if (storeId && storeId !== existing.storeId) {
        const resolvedStore = await db.store.findFirst({
          where: { OR: [{ id: storeId }, { code: storeId.toUpperCase() }] },
          select: { id: true },
        });
        if (resolvedStore) updateData.storeId = resolvedStore.id;
      }
      if (institutionType !== undefined) updateData.institutionType = institutionType;
      if (companyName !== undefined) updateData.companyName = companyName;
      if (customerName !== undefined) updateData.customerName = customerName;
      if (customerEmail !== undefined) updateData.customerEmail = customerEmail;
      if (customerPhone !== undefined) updateData.customerPhone = customerPhone;
      if (gstin !== undefined) updateData.gstin = gstin || null;
      if (billingAddress !== undefined) updateData.billingAddress = billingAddress || null;
      if (shippingAddress !== undefined) updateData.shippingAddress = shippingAddress || null;
      if (validUntil) updateData.validUntil = new Date(validUntil);
      if (typeof taxRate === "number") updateData.taxRate = taxRate;
      if (typeof shippingCharge === "number")
        updateData.shippingCharge = shippingCharge;
      if (notes !== undefined) updateData.notes = notes;
      if (terms !== undefined) updateData.terms = terms;
      if (adminNotes !== undefined) updateData.adminNotes = adminNotes;

      // If items are being replaced/updated
      if (Array.isArray(items)) {
        let subtotal = 0;
        let totalDiscount = 0;
        const currentTaxRate =
          typeof taxRate === "number" ? taxRate : existing.taxRate;

        // Delete existing items and recreate
        await db.quotationItem.deleteMany({ where: { quotationId: id } });

        interface IncomingQuotationItem {
          productId?: string | null;
          variantId?: string | null;
          productName?: string;
          name?: string;
          productSku?: string;
          sku?: string;
          quantity: string | number;
          unitPrice: string | number;
          discountPct?: string | number;
          taxRate?: string | number;
        }
        const newItemsData = (items as IncomingQuotationItem[]).map((item) => {
          const qty = Math.max(1, parseInt(String(item.quantity), 10) || 1);
          const unitPrice = parseFloat(String(item.unitPrice)) || 0;
          const discountPct = parseFloat(String(item.discountPct ?? 0)) || 0;
          const lineGross = qty * unitPrice;
          const lineDiscount =
            Math.round(lineGross * (discountPct / 100) * 100) / 100;
          const lineTotal = lineGross - lineDiscount;

          subtotal += lineGross;
          totalDiscount += lineDiscount;

          return {
            quotationId: id,
            productId: item.productId || null,
            variantId: item.variantId || null,
            productName: item.productName || item.name || "Component",
            productSku: item.productSku || item.sku || "PRG-ITEM",
            quantity: qty,
            unitPrice,
            discountPct,
            taxRate: parseFloat(String(item.taxRate ?? currentTaxRate)) || currentTaxRate,
            total: lineTotal,
          };
        });

        await db.quotationItem.createMany({ data: newItemsData });

        const netTaxable = subtotal - totalDiscount;
        const taxAmount =
          Math.round(netTaxable * (currentTaxRate / 100) * 100) / 100;
        const shipCost =
          typeof shippingCharge === "number"
            ? shippingCharge
            : existing.shippingCharge;
        const grandTotal =
          Math.round((netTaxable + taxAmount + shipCost) * 100) / 100;

        updateData.subtotal = subtotal;
        updateData.discountAmount = totalDiscount;
        updateData.taxAmount = taxAmount;
        updateData.grandTotal = grandTotal;
      }

      // Record revision with full immutable snapshot
      const lastRev = existing.revisions[0]?.revisionNumber || 0;
      const nextRev = lastRev + 1;
      const changeNote =
        revisionReason ||
        (status
          ? `Quotation updated to ${status}`
          : "Quotation terms or pricing updated");

      if (
        !status &&
        Array.isArray(items) &&
        ["SENT", "VIEWED", "NEGOTIATION"].includes(existing.status)
      ) {
        updateData.status = "REVISED";
      }

      const finalStatus = (updateData.status || existing.status) as string;
      const isApprovedRev = finalStatus === "ACCEPTED";
      const revSubtotal =
        typeof updateData.subtotal === "number"
          ? updateData.subtotal
          : existing.subtotal;
      const revDiscount =
        typeof updateData.discountAmount === "number"
          ? updateData.discountAmount
          : existing.discountAmount;
      const revTax =
        typeof updateData.taxAmount === "number"
          ? updateData.taxAmount
          : existing.taxAmount;
      const revGrandTotal =
        typeof updateData.grandTotal === "number"
          ? updateData.grandTotal
          : existing.grandTotal;

      const fullSnapshot = {
        companyName: updateData.companyName ?? existing.companyName,
        customerName: updateData.customerName ?? existing.customerName,
        customerEmail: updateData.customerEmail ?? existing.customerEmail,
        customerPhone: updateData.customerPhone ?? existing.customerPhone,
        gstin: updateData.gstin !== undefined ? updateData.gstin : existing.gstin,
        shippingAddress:
          updateData.shippingAddress !== undefined
            ? updateData.shippingAddress
            : existing.shippingAddress,
        status: finalStatus,
        taxRate: updateData.taxRate ?? existing.taxRate,
        shippingCharge: updateData.shippingCharge ?? existing.shippingCharge,
        subtotal: revSubtotal,
        discountAmount: revDiscount,
        taxAmount: revTax,
        grandTotal: revGrandTotal,
        terms: updateData.terms !== undefined ? updateData.terms : existing.terms,
        items: Array.isArray(items) ? items : existing.items,
      };

      const updated = await db.quotation.update({
        where: { id },
        data: {
          ...updateData,
          ...(salesExecutiveId !== undefined
            ? {
                salesExecutiveId: salesExecutiveId || null,
                ...(salesExecutiveId && !inquiryStatus && existing.inquiryStatus === "NEW"
                  ? { inquiryStatus: "ASSIGNED" }
                  : {}),
              }
            : {}),
          ...(inquiryStatus !== undefined ? { inquiryStatus } : {}),
          ...(followUpNotes !== undefined ? { followUpNotes } : {}),
          revisions: {
            create: {
              revisionNumber: nextRev,
              snapshotJson: JSON.stringify(fullSnapshot),
              changedByRole: staff.role,
              changedById: staff.id,
              changedByName: staff.name,
              changeNotes: `${changeNote} by ${staff.name}`,
              isApproved: isApprovedRev,
              subtotal: revSubtotal,
              discountAmount: revDiscount,
              taxAmount: revTax,
              grandTotal: revGrandTotal,
            },
          },
        },
        include: {
          items: true,
          store: true,
          proformaInvoices: { orderBy: { createdAt: "desc" } },
          invoices: { orderBy: { createdAt: "desc" } },
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              totalAmount: true,
              invoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  status: true,
                  paidAmount: true,
                  totalAmount: true,
                  createdAt: true,
                },
              },
            },
          },
          revisions: { orderBy: { revisionNumber: "desc" } },
        },
      });

      if (isApprovedRev && updated.revisions[0]?.id) {
        await db.quotation.update({
          where: { id },
          data: { approvedRevisionId: updated.revisions[0].id },
        });
      }

      // Outbox event for real-time admin synchronization
      await recordQuotationEvent(db, {
        quotationId: updated.id,
        quoteNumber: updated.quoteNumber,
        storeId: updated.storeId,
        type: "UPDATED",
        payload: {
          status: updated.status,
          previousStatus: existing.status,
          grandTotal: updated.grandTotal,
          revisionNumber: nextRev,
          updatedByName: staff.name,
        },
      });

      // Immutable Unified Audit Log
      await recordAuditLog({
        actionCategory: "QUOTATION_B2B",
        action:
          status && existing.status !== status
            ? `QUOTATION_STATUS_${status}`
            : "QUOTATION_UPDATE",
        entityType: "Quotation",
        entityId: id,
        description:
          status && existing.status !== status
            ? `Quotation #${existing.quoteNumber} status changed from ${existing.status} to ${status}. Grand Total: ₹${updated.grandTotal.toLocaleString("en-IN")}`
            : `Quotation #${existing.quoteNumber} revised (Rev #${nextRev}). Grand Total: ₹${updated.grandTotal.toLocaleString("en-IN")}`,
        actor: staff,
        storeId: updated.storeId,
        previousValue: {
          status: existing.status,
          grandTotal: existing.grandTotal,
          subtotal: existing.subtotal,
        },
        newValue: {
          status: updated.status,
          grandTotal: updated.grandTotal,
          subtotal: updated.subtotal,
          revisionNumber: nextRev,
        },
        metadata: {
          quoteNumber: existing.quoteNumber,
          customerName: existing.customerName,
          companyName: existing.companyName,
          changeNote,
        },
        req: request,
      });

      saveStoredQuotation(updated as unknown as StoredQuotation);

      return NextResponse.json(
        {
          success: true,
          message: "Quotation updated successfully.",
          data: updated,
        },
        { headers },
      );
    }

    if (status) {
      updateStoredQuotationStatus(id, status, adminNotes || revisionReason);
    }

    return NextResponse.json(
      { success: true, message: "Quotation updated successfully." },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500, headers },
    );
  }
}

// DELETE /api/admin/quotations/[id] — Delete a specific quotation
export async function DELETE(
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
    if (isDatabaseAvailable()) {
      await db.$transaction(async (tx) => {
        const toDelete = await tx.quotation.findFirst({
          where: {
            OR: [{ id }, { quoteNumber: id }],
          },
          select: { id: true, quoteNumber: true, storeId: true, status: true },
        });

        // Disconnect quotation from any orders first
        await tx.order.updateMany({
          where: { quotationId: id },
          data: { quotationId: null },
        });

        // Delete items and revisions
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });
        await tx.quotationRevision.deleteMany({ where: { quotationId: id } });
        await tx.quotation.deleteMany({
          where: {
            OR: [{ id }, { quoteNumber: id }],
          },
        });

        await recordQuotationEvent(tx, {
          quotationId: toDelete?.id || id,
          quoteNumber: toDelete?.quoteNumber || null,
          storeId: toDelete?.storeId || null,
          type: "DELETED",
          payload: {
            previousStatus: toDelete?.status || null,
            deletedByName: staff.name,
          },
        });
      });
    }

    deleteStoredQuotation(id);

    return NextResponse.json(
      { success: true, message: `Quotation ${id} deleted successfully.` },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || "Failed to delete quotation" },
      { status: 500, headers },
    );
  }
}
