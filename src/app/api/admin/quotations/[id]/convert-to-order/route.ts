import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { recordQuotationEvent } from "@/lib/quotationEvents";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { syncOrderProfitAndIncentives } from "@/lib/profitAndIncentive";
import { convertReservationsForQuotationTx } from "@/lib/stockFreezeEngine";
import { invalidateProductsApiCache } from "@/lib/productsCache";
import {
  getStoredQuotations,
  saveStoredQuotation,
  updateStoredQuotationStatus,
} from "@/data/quotationsStore";

function generateOrderNumber(): string {
  const year = new Date().getFullYear();
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `PRG-${year}-${randomDigits}`;
}

async function generateInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const count = await db.invoice.count();
  const seq = String(count + 1).padStart(5, "0");
  return `INV-${year}-${seq}`;
}

// POST /api/admin/quotations/[id]/convert-to-order — Converts an ACCEPTED quotation into an Order atomically
export async function POST(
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
          items: true,
          store: true,
          order: true,
          user: true,
          revisions: { orderBy: { revisionNumber: "desc" } },
          proformaInvoices: { orderBy: { createdAt: "desc" } },
          invoices: true,
        },
      });

      if (!quotation) {
        const storedMatch = getStoredQuotations().find(
          (q) => q.id === id || q.quoteNumber === id,
        );
        if (!storedMatch) {
          return NextResponse.json(
            { success: false, message: "Quotation not found" },
            { status: 404, headers },
          );
        }

        if (storedMatch.status === "CONVERTED" || storedMatch.order) {
          return NextResponse.json(
            {
              success: false,
              message: `Quotation is already converted to order #${storedMatch.order?.orderNumber || "EXISTING"}.`,
            },
            { status: 400, headers },
          );
        }

        // Resolve or create user account for this B2B customer
        const emailLower = (
          storedMatch.customerEmail || `b2b-${storedMatch.id}@prayogindia.in`
        ).toLowerCase();
        let customerUser = await db.user.findUnique({
          where: { email: emailLower },
        });
        if (!customerUser) {
          customerUser = await db.user.create({
            data: {
              name: storedMatch.customerName || "B2B Customer",
              email: emailLower,
              phone: storedMatch.customerPhone || "0000000000",
              passwordHash: "B2B_GENERATED_ACCOUNT",
              customerType: "B2B",
              companyName: storedMatch.companyName,
              gstin: storedMatch.gstin || null,
              role: "CUSTOMER",
            },
          });
        }

        const orderNumber = generateOrderNumber();
        const invoiceNumber = await generateInvoiceNumber();
        const fallbackProduct = await db.product.findFirst();
        const candidateIds = (storedMatch.items || [])
          .map((it) => it.productId)
          .filter((pid): pid is string => Boolean(pid));
        const existingProducts = candidateIds.length
          ? await db.product.findMany({
              where: { id: { in: candidateIds } },
              select: { id: true },
            })
          : [];
        const validProductIds = new Set(existingProducts.map((p) => p.id));

        const shippingAddr =
          storedMatch.shippingAddress ||
          storedMatch.billingAddress ||
          `${storedMatch.companyName}, ${storedMatch.store?.city || "Ranchi"}`;

        const halfTax = Math.round(((storedMatch.taxAmount || 0) / 2) * 100) / 100;
        const activeStoredPi = Array.isArray(storedMatch.proformaInvoices)
          ? storedMatch.proformaInvoices.find((pi) => pi.status !== "CANCELLED")
          : undefined;

        const storedResult = await db.$transaction(async (tx) => {
          const order = await tx.order.create({
            data: {
              orderNumber,
              userId: customerUser.id,
              customerType: "B2B",
              status: "PROCESSING",
              paymentStatus: "PENDING",
              paymentMethod: "bank_transfer",
              subtotal: storedMatch.subtotal || 0,
              gstAmount: storedMatch.taxAmount || 0,
              discountAmount: storedMatch.discountAmount || 0,
              shippingCost: storedMatch.shippingCharge || 0,
              totalAmount: storedMatch.grandTotal || 0,
              shippingAddress: shippingAddr,
              items: {
                create: (storedMatch.items || []).map((item) => ({
                  productId:
                    (item.productId && validProductIds.has(item.productId)
                      ? item.productId
                      : fallbackProduct?.id) || "fallback-product",
                  variantId: item.variantId || null,
                  productName: item.productName,
                  productSku: item.productSku || "PRG-CUSTOM",
                  price: item.unitPrice,
                  quantity: item.quantity,
                })),
              },
            },
            include: { items: true },
          });

          const invoice = await tx.invoice.create({
            data: {
              invoiceNumber,
              orderId: order.id,
              revisionId: storedMatch.approvedRevisionId || null,
              userId: customerUser.id,
              customerName: storedMatch.customerName,
              customerEmail: storedMatch.customerEmail,
              customerPhone: storedMatch.customerPhone,
              customerGstin: storedMatch.gstin || null,
              companyName: storedMatch.companyName,
              billingAddress: storedMatch.billingAddress || shippingAddr,
              shippingAddress: shippingAddr,
              items: (storedMatch.items || []).map((item) => ({
                productId:
                  (item.productId && validProductIds.has(item.productId)
                    ? item.productId
                    : fallbackProduct?.id) || "custom-item",
                productName: item.productName,
                productSku: item.productSku || "PRG-CUSTOM",
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                total: item.total || item.unitPrice * item.quantity,
              })),
              subtotal: storedMatch.subtotal || 0,
              discountAmount: storedMatch.discountAmount || 0,
              gstBreakup: { cgst: halfTax, sgst: halfTax, igst: 0 },
              gstAmount: storedMatch.taxAmount || 0,
              shippingCost: storedMatch.shippingCharge || 0,
              totalAmount: storedMatch.grandTotal || 0,
              status: "ISSUED",
              paymentMethod: "bank_transfer",
              createdById: staff.id,
              createdByName: staff.name,
            },
          });

          return { order, invoice };
        });

        const convertedAt = new Date().toISOString();
        saveStoredQuotation({
          ...storedMatch,
          status: "CONVERTED",
          convertedAt,
          invoices: [
            {
              id: storedResult.invoice.id,
              invoiceNumber: storedResult.invoice.invoiceNumber,
              status: storedResult.invoice.status,
              paidAmount: storedResult.invoice.paidAmount,
              totalAmount: storedResult.invoice.totalAmount,
              proformaInvoiceId: activeStoredPi?.id || null,
              createdAt: storedResult.invoice.createdAt.toISOString(),
            },
          ],
          order: {
            id: storedResult.order.id,
            orderNumber: storedResult.order.orderNumber,
            status: storedResult.order.status,
            totalAmount: storedResult.order.totalAmount,
            invoice: {
              invoiceNumber: storedResult.invoice.invoiceNumber,
              createdAt: storedResult.invoice.createdAt.toISOString(),
            },
          },
        });

        return NextResponse.json(
          {
            success: true,
            message: `Quotation successfully converted to Order ${storedResult.order.orderNumber}.`,
            data: storedResult,
          },
          { status: 201, headers },
        );
      }

      // Prevent duplicate order conversions
      if (quotation.status === "CONVERTED" || quotation.order) {
        return NextResponse.json(
          {
            success: false,
            message: `Quotation is already converted to order #${quotation.order?.orderNumber || "EXISTING"}.`,
          },
          { status: 400, headers },
        );
      }

      // Security: Store manager scoping
      if (
        staff.role === "STORE_MANAGER" &&
        staff.storeId &&
        quotation.storeId !== staff.storeId
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Unauthorized for this store's quotations",
          },
          { status: 403, headers },
        );
      }

      // Resolve or create user account for this B2B customer
      let customerUser = quotation.user;
      if (!customerUser && quotation.customerEmail) {
        customerUser = await db.user.findUnique({
          where: { email: quotation.customerEmail.toLowerCase() },
        });
      }
      if (!customerUser) {
        customerUser = await db.user.create({
          data: {
            name: quotation.customerName,
            email: quotation.customerEmail.toLowerCase(),
            phone: quotation.customerPhone,
            passwordHash: "B2B_GENERATED_ACCOUNT",
            customerType: "B2B",
            companyName: quotation.companyName,
            gstin: quotation.gstin,
            role: "CUSTOMER",
          },
        });
      }

      const orderNumber = generateOrderNumber();
      const invoiceNumber = await generateInvoiceNumber();

      // Find fallback product in case custom quotation item does not specify an existing product ID
      const fallbackProduct = await db.product.findFirst();

      // Transaction: Create Order, OrderItems, Invoice, update Quotation to CONVERTED
      const result = await db.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            orderNumber,
            userId: customerUser.id,
            customerType: "B2B",
            salesChannel: "B2B",
            incentiveEligible: true,
            salesExecutiveId: quotation.salesExecutiveId || null,
            storeId: quotation.storeId,
            status: "PROCESSING",
            paymentStatus: "PENDING",
            paymentMethod: "bank_transfer",
            subtotal: quotation.subtotal,
            gstAmount: quotation.taxAmount,
            discountAmount: quotation.discountAmount,
            shippingCost: quotation.shippingCharge,
            totalAmount: quotation.grandTotal,
            shippingAddress:
              quotation.shippingAddress ||
              quotation.billingAddress ||
              `${quotation.companyName}, ${quotation.store?.city || "Ranchi"}`,
            quotationId: quotation.id,
            items: {
              create: quotation.items.map((item) => ({
                productId: item.productId || fallbackProduct?.id || "fallback-product",
                variantId: item.variantId || null,
                productName: item.productName,
                productSku: item.productSku || "PRG-CUSTOM",
                price: item.unitPrice,
                quantity: item.quantity,
              })),
            },
          },
          include: {
            items: true,
          },
        });

        // Create official Tax Invoice record linked to Quotation, Revision & Proforma Invoice
        const activeProforma = quotation.proformaInvoices.find(
          (pi) => pi.status !== "CANCELLED",
        );
        const approvedRev =
          quotation.revisions.find((r) => r.id === quotation.approvedRevisionId) ||
          quotation.revisions.find((r) => r.isApproved) ||
          quotation.revisions[0] ||
          null;
        const halfTaxDb = Math.round((quotation.taxAmount / 2) * 100) / 100;

        const invoice = await tx.invoice.create({
          data: {
            invoiceNumber,
            orderId: order.id,
            quotationId: quotation.id,
            revisionId: approvedRev?.id || null,
            proformaInvoiceId: activeProforma?.id || null,
            userId: customerUser.id,
            customerName: quotation.customerName,
            customerEmail: quotation.customerEmail,
            customerPhone: quotation.customerPhone,
            customerGstin: quotation.gstin,
            companyName: quotation.companyName,
            billingAddress: quotation.billingAddress || order.shippingAddress,
            shippingAddress: order.shippingAddress,
            items: quotation.items.map((item) => ({
              productId: item.productId || fallbackProduct?.id || "custom-item",
              productName: item.productName,
              productSku: item.productSku || "PRG-CUSTOM",
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              total: item.total || item.unitPrice * item.quantity,
            })),
            subtotal: quotation.subtotal,
            discountAmount: quotation.discountAmount,
            gstBreakup: { cgst: halfTaxDb, sgst: halfTaxDb, igst: 0 },
            gstAmount: quotation.taxAmount,
            shippingCost: quotation.shippingCharge,
            totalAmount: quotation.grandTotal,
            status: "ISSUED",
            paymentMethod: "bank_transfer",
            createdById: staff.id,
            createdByName: staff.name,
          },
        });

        // Convert any active approved Stock Freeze Reservations into this order allocation (zero double deduction)
        await convertReservationsForQuotationTx(tx, {
          quotationId: quotation.id,
          orderId: order.id,
          orderNumber,
          actor: {
            id: staff.id,
            name: staff.name || "Staff",
            role: "role" in staff ? String(staff.role) : "SUPER_ADMIN",
          },
        });

        // Update quotation status and convertedAt
        const updatedQuotation = await tx.quotation.update({
          where: { id: quotation.id },
          data: {
            status: "CONVERTED",
            inquiryStatus: "CONVERTED",
            convertedAt: new Date(),
            revisions: {
              create: {
                revisionNumber: 99,
                snapshotJson: JSON.stringify({
                  orderId: order.id,
                  orderNumber,
                }),
                changedByRole: staff.role,
                changeNotes: `Quotation converted to Order ${orderNumber} by ${staff.name}`,
              },
            },
          },
        });

        await recordQuotationEvent(tx, {
          quotationId: updatedQuotation.id,
          quoteNumber: updatedQuotation.quoteNumber,
          storeId: updatedQuotation.storeId,
          type: "UPDATED",
          payload: {
            status: updatedQuotation.status,
            previousStatus: quotation.status,
            orderNumber,
            updatedByName: staff.name,
          },
        });

        return { order, invoice, quotation: updatedQuotation };
      });

      updateStoredQuotationStatus(id, "CONVERTED");
      invalidateProductsApiCache();

      await syncOrderProfitAndIncentives(result.order.id).catch((err) => {
        console.warn("B2B quotation conversion profit/incentive sync skipped:", err);
      });

      return NextResponse.json(
        {
          success: true,
          message: `Quotation successfully converted to Order ${result.order.orderNumber}.`,
          data: result,
        },
        { status: 201, headers },
      );
    } catch (error: unknown) {
      console.error("[ConvertQuotationToOrder] Error:", error);
      return NextResponse.json(
        { success: false, message: (error instanceof Error ? error.message : String(error)) || "Failed to convert quotation to order." },
        { status: 500, headers },
      );
    }
  }

  updateStoredQuotationStatus(id, "CONVERTED");

  return NextResponse.json(
    {
      success: true,
      message: "Quotation converted (Mock Mode).",
      data: { orderNumber: generateOrderNumber() },
    },
    { headers },
  );
}
