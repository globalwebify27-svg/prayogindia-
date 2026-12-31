import { NextResponse } from "next/server";
import { Prisma, QuotationStatus } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import {
  getLatestQuotationEventId,
  recordQuotationEvent,
} from "@/lib/quotationEvents";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  getStoredQuotations,
  saveStoredQuotation,
  clearAllStoredQuotations,
  StoredQuotation,
} from "@/data/quotationsStore";

function getQuoteErrMsg(err: unknown, fallback = ""): string {
  return err instanceof Error ? err.message : fallback;
}

async function generateQuoteNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `PRG-QT-${year}-${randomSuffix}`;
}

// GET /api/admin/quotations — List all quotations with filters & multi-store scoping
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "all";
  const storeFilter = searchParams.get("storeId") || "all";
  const scope = searchParams.get("scope") || "";
  const search = (searchParams.get("search") || "").toLowerCase().trim();
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  const skip = (page - 1) * limit;

  type QuotationWithRelations = Prisma.QuotationGetPayload<{
    include: {
      store: { select: { id: true; name: true; code: true; city: true } };
      salesExecutive: { select: { id: true; name: true; username: true; role: true } };
      items: true;
      order: {
        select: {
          id: true;
          orderNumber: true;
          status: true;
          invoice: {
            select: {
              id: true;
              invoiceNumber: true;
              status: true;
              paidAmount: true;
              totalAmount: true;
              createdAt: true;
            };
          };
        };
      };
      revisions: { orderBy: { revisionNumber: "desc" } };
      proformaInvoices: { orderBy: { createdAt: "desc" } };
      invoices: {
        select: {
          id: true;
          invoiceNumber: true;
          status: true;
          paidAmount: true;
          totalAmount: true;
          createdAt: true;
        };
        orderBy: { createdAt: "desc" };
      };
      _count: { select: { revisions: true } };
    };
  }>;

  let dbQuotations: QuotationWithRelations[] = [];
  let dbTotal = 0;

  if (isDatabaseAvailable()) {
    try {
      const where: Prisma.QuotationWhereInput = {};

      // Role-based store & salesman isolation
      const staffRole = "role" in staff ? String(staff.role || "") : "";
      if (
        staffRole === "STORE_MANAGER" &&
        "storeId" in staff &&
        staff.storeId
      ) {
        where.storeId = staff.storeId;
        if (scope === "store") {
          const branchStaff = await db.staffUser.findMany({
            where: { storeId: staff.storeId },
            select: { id: true },
          });
          const branchStaffIds = branchStaff.map((s) => s.id);
          where.AND = [
            ...(Array.isArray(where.AND) ? where.AND : []),
            {
              OR: [
                { createdByStaffId: { in: branchStaffIds } },
                { salesExecutiveId: { in: branchStaffIds } },
              ],
            },
          ];
        }
      } else if (
        ["SALES_EXECUTIVE", "KIOSK_USER", "POS_CASHIER"].includes(staffRole)
      ) {
        if ("storeId" in staff && staff.storeId) {
          where.storeId = staff.storeId;
        }
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          {
            OR: [
              { createdByStaffId: staff.id },
              { salesExecutiveId: staff.id },
            ],
          },
        ];
      } else if (
        staffRole === "REGIONAL_MANAGER" &&
        "allowedStoreCodes" in staff &&
        Array.isArray(staff.allowedStoreCodes) &&
        staff.allowedStoreCodes.length
      ) {
        const regionalStores = await db.store.findMany({
          where: { code: { in: staff.allowedStoreCodes } },
          select: { id: true },
        });
        where.storeId = { in: regionalStores.map((s) => s.id) };
      } else if (storeFilter !== "all") {
        where.storeId = storeFilter;
      }

      if (status !== "all" && Object.values(QuotationStatus).includes(status as QuotationStatus)) {
        where.status = status as QuotationStatus;
      }

      if (search) {
        where.OR = [
          { quoteNumber: { contains: search, mode: "insensitive" } },
          { companyName: { contains: search, mode: "insensitive" } },
          { customerName: { contains: search, mode: "insensitive" } },
          { customerEmail: { contains: search, mode: "insensitive" } },
          { customerPhone: { contains: search } },
          { gstin: { contains: search, mode: "insensitive" } },
        ];
      }

      const [quotations, total] = await Promise.all([
        db.quotation.findMany({
          where,
          include: {
            store: { select: { id: true, name: true, code: true, city: true } },
            salesExecutive: { select: { id: true, name: true, username: true, role: true } },
            items: true,
            order: {
              select: {
                id: true,
                orderNumber: true,
                status: true,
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
            proformaInvoices: { orderBy: { createdAt: "desc" } },
            invoices: {
              select: {
                id: true,
                invoiceNumber: true,
                status: true,
                paidAmount: true,
                totalAmount: true,
                createdAt: true,
              },
              orderBy: { createdAt: "desc" },
            },
            _count: { select: { revisions: true } },
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
        }),
        db.quotation.count({ where }),
      ]);

      dbQuotations = quotations;
      dbTotal = total;
    } catch (error: unknown) {
      console.warn("DB quotation query failed, using stored fallback:", getQuoteErrMsg(error));
    }
  }

  // Get stored/cached quotations (strictly role-scoped just like DB query)
  const effectiveRole = "role" in staff ? String(staff.role || "") : "";
  const isFieldStaffRole = ["SALES_EXECUTIVE", "KIOSK_USER", "POS_CASHIER"].includes(
    effectiveRole,
  );
  let storedList = getStoredQuotations();

  if (isFieldStaffRole) {
    storedList = storedList.filter(
      (q) =>
        (q as StoredQuotation & { createdByStaffId?: string; salesExecutiveId?: string })
          .createdByStaffId === staff.id ||
        (q as StoredQuotation & { createdByStaffId?: string; salesExecutiveId?: string })
          .salesExecutiveId === staff.id,
    );
  } else if (
    effectiveRole === "STORE_MANAGER" &&
    "storeId" in staff &&
    staff.storeId
  ) {
    storedList = storedList.filter(
      (q) => q.storeId === staff.storeId || q.store?.id === staff.storeId,
    );
  }

  if (status !== "all") {
    storedList = storedList.filter((q) => q.status === status);
  }
  if (storeFilter !== "all") {
    storedList = storedList.filter(
      (q) => q.storeId === storeFilter || q.store?.code === storeFilter,
    );
  }
  if (search) {
    storedList = storedList.filter(
      (q) =>
        q.quoteNumber?.toLowerCase().includes(search) ||
        q.companyName?.toLowerCase().includes(search) ||
        q.customerName?.toLowerCase().includes(search) ||
        q.customerEmail?.toLowerCase().includes(search) ||
        q.customerPhone?.includes(search),
    );
  }

  // Merge: items from DB + any stored items not present in DB
  const dbIds = new Set(dbQuotations.map((q) => q.id));
  const mergedItems = [
    ...dbQuotations,
    ...storedList.filter((q) => !dbIds.has(q.id)),
  ];

  const total = dbQuotations.length > 0 ? Math.max(dbTotal, mergedItems.length) : mergedItems.length;
  let cursor = 0;
  if (isDatabaseAvailable()) {
    try {
      cursor = await getLatestQuotationEventId(
        "role" in staff && staff.role === "STORE_MANAGER" && "storeId" in staff && staff.storeId
          ? [staff.storeId]
          : null,
      );
    } catch {
      cursor = 0;
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        items: mergedItems,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        cursor,
      },
    },
    { headers },
  );
}

// POST /api/admin/quotations — Admin creates a new official quotation
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const staff = (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      storeId: reqStoreId,
      companyName,
      customerName,
      customerEmail,
      customerPhone,
      gstin,
      institutionType = "Corporate",
      billingAddress,
      shippingAddress,
      validUntil: reqValidUntil,
      taxRate = 18,
      shippingCharge = 0,
      notes,
      terms,
      status = "DRAFT",
      items = [],
    } = body;

    if (!companyName || !customerEmail || !customerPhone) {
      return NextResponse.json(
        {
          success: false,
          message: "Company name, email, and phone are required.",
        },
        { status: 400, headers },
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "At least one product line item is required.",
        },
        { status: 400, headers },
      );
    }

    // Determine store & initial status by role
    const postStaffRole = "role" in staff ? String(staff.role || "") : "";
    const isFieldStaff = ["SALES_EXECUTIVE", "KIOSK_USER", "POS_CASHIER"].includes(postStaffRole);
    let finalStoreId = reqStoreId || "str-ranchi-01";
    if (
      (postStaffRole === "STORE_MANAGER" || isFieldStaff) &&
      "storeId" in staff &&
      staff.storeId
    ) {
      finalStoreId = staff.storeId;
    }
    const effectiveStatus = (isFieldStaff ? "REQUESTED" : status) as QuotationStatus;

    const quoteNumber = await generateQuoteNumber();
    const validUntilDate = reqValidUntil
      ? new Date(reqValidUntil)
      : new Date(Date.now() + 30 * 86400000);

    let subtotal = 0;
    let totalDiscount = 0;

    interface QuotationInputItem {
      productId?: string | null;
      variantId?: string | null;
      productName?: string;
      name?: string;
      productSku?: string;
      sku?: string;
      quantity?: string | number;
      unitPrice?: string | number;
      discountPct?: string | number;
      taxRate?: string | number;
    }

    const quotationItemsData = (items as QuotationInputItem[]).map((item) => {
      const qty = Math.max(1, parseInt(String(item.quantity ?? 1), 10) || 1);
      const unitPrice = parseFloat(String(item.unitPrice ?? 0)) || 0;
      const discountPct = parseFloat(String(item.discountPct ?? 0)) || 0;
      const lineGross = qty * unitPrice;
      const lineDiscount =
        Math.round(lineGross * (discountPct / 100) * 100) / 100;
      const lineTotal = lineGross - lineDiscount;

      subtotal += lineGross;
      totalDiscount += lineDiscount;

      return {
        productId: item.productId || null,
        variantId: item.variantId || null,
        productName: item.productName || item.name || "Custom Component",
        productSku: item.productSku || item.sku || "PRG-ITEM",
        quantity: qty,
        unitPrice,
        discountPct,
        taxRate: parseFloat(String(item.taxRate ?? taxRate)) || taxRate,
        total: lineTotal,
      };
    });

    const netTaxable = subtotal - totalDiscount;
    const taxAmount = Math.round(netTaxable * (taxRate / 100) * 100) / 100;
    const shipCost = parseFloat(shippingCharge) || 0;
    const grandTotal =
      Math.round((netTaxable + taxAmount + shipCost) * 100) / 100;

    if (isDatabaseAvailable()) {
      try {
        // Resolve store code/slug (e.g. "ranchi", "patna") or UUID to a real Store.id
        const resolvedStore = await db.store.findFirst({
          where: finalStoreId
            ? {
                OR: [
                  { id: finalStoreId },
                  { code: { equals: finalStoreId, mode: "insensitive" } },
                ],
              }
            : { OR: [{ isCentralHub: true }, { code: "RANCHI" }] },
          select: { id: true },
        });
        if (resolvedStore) {
          finalStoreId = resolvedStore.id;
        } else {
          const fallbackStore = await db.store.findFirst({
            where: { OR: [{ isCentralHub: true }, { code: "RANCHI" }] },
            select: { id: true },
          });
          if (fallbackStore) finalStoreId = fallbackStore.id;
        }

        // Guard against non-DB mock productIds causing QuotationItem_productId_fkey failure
        const candidateProductIds = Array.from(
          new Set(
            quotationItemsData
              .map((it) => it.productId)
              .filter((id): id is string => Boolean(id)),
          ),
        );
        if (candidateProductIds.length > 0) {
          const existingProducts = await db.product.findMany({
            where: { id: { in: candidateProductIds } },
            select: { id: true },
          });
          const validProductIdSet = new Set(existingProducts.map((p) => p.id));
          for (const it of quotationItemsData) {
            if (it.productId && !validProductIdSet.has(it.productId)) {
              it.productId = null;
            }
          }
        }

        const changedByRole = (
          "role" in staff && typeof staff.role === "string"
            ? staff.role
            : "SUPER_ADMIN"
        ) as Prisma.QuotationRevisionCreateWithoutQuotationInput["changedByRole"];

        const quotation = await db.$transaction(async (tx) => {
          const created = await tx.quotation.create({
            data: {
              quoteNumber,
              storeId: finalStoreId,
              institutionType,
              companyName,
              customerName: (customerName || "").trim(),
              customerEmail,
              customerPhone,
              gstin: gstin || null,
              billingAddress: billingAddress || null,
              shippingAddress: shippingAddress || null,
              status: effectiveStatus,
              validUntil: validUntilDate,
              subtotal,
              discountAmount: totalDiscount,
              taxRate,
              taxAmount,
              shippingCharge: shipCost,
              grandTotal,
              notes: notes || "Official Prayog India Institutional Quotation.",
              terms:
                terms ||
                "1. 100% Advance payment via NEFT/RTGS/UPI for dispatch.\n2. Delivery within 5-7 working days from PO confirmation.\n3. Covered under Prayog 1-Year OEM replacement warranty.",
              createdByStaffId: staff.id,
              salesExecutiveId: "username" in staff ? staff.id : null,
              items: {
                create: quotationItemsData,
              },
              revisions: {
                create: {
                  revisionNumber: 1,
                  snapshotJson: JSON.stringify({
                    status,
                    items: quotationItemsData,
                    subtotal,
                    grandTotal,
                  }),
                  changedByRole,
                  changeNotes: `Quotation created by ${staff.name}`,
                },
              },
            },
            include: {
              store: true,
              items: true,
              revisions: true,
            },
          });

          await recordQuotationEvent(tx, {
            quotationId: created.id,
            quoteNumber: created.quoteNumber,
            storeId: created.storeId,
            type: "CREATED",
            payload: {
              status: created.status,
              companyName: created.companyName,
              grandTotal: created.grandTotal,
            },
          });

          return created;
        });

        saveStoredQuotation(quotation as unknown as StoredQuotation);

        return NextResponse.json(
          {
            success: true,
            message: "Quotation created successfully.",
            data: quotation,
          },
          { status: 201, headers },
        );
      } catch (dbErr: unknown) {
        console.warn("DB quotation insert failed, falling back to stored mode:", getQuoteErrMsg(dbErr));
      }
    }

    const mockQuote: StoredQuotation = {
      id: `qt-${Date.now()}`,
      quoteNumber,
      storeId: finalStoreId,
      store: {
        id: finalStoreId,
        name: "Prayog India Ranchi Main Branch & Central Hub",
        code: "RANCHI",
        city: "Ranchi",
      },
      institutionType: institutionType || "Corporate",
      companyName,
      customerName,
      customerEmail,
      customerPhone,
      gstin: gstin || null,
      billingAddress: billingAddress || null,
      shippingAddress: shippingAddress || null,
      status: (status as StoredQuotation["status"]) || "SENT",
      createdAt: new Date().toISOString(),
      validUntil: validUntilDate.toISOString(),
      items: quotationItemsData,
      subtotal,
      discountAmount: totalDiscount,
      taxRate,
      taxAmount,
      shippingCharge: shipCost,
      grandTotal,
      notes: notes || "Official Prayog India Institutional Quotation.",
      terms:
        terms ||
        "1. 100% Advance payment via NEFT/RTGS/UPI for dispatch.\n2. Delivery within 5-7 working days from PO confirmation.\n3. Covered under Prayog 1-Year OEM replacement warranty.",
    };

    saveStoredQuotation(mockQuote);

    return NextResponse.json(
      {
        success: true,
        message: "Quotation created successfully.",
        data: mockQuote,
      },
      { status: 201, headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: getQuoteErrMsg(error, "Failed to create quotation") },
      { status: 500, headers },
    );
  }
}

// DELETE /api/admin/quotations — Delete all quotations or wipe quotes database & cache
export async function DELETE() {
  const headers = getSecurityHeaders();
  const staff =
    (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  try {
    if (isDatabaseAvailable()) {
      // Unlink quotationId from any orders
      await db.order.updateMany({
        where: { quotationId: { not: null } },
        data: { quotationId: null },
      });

      await db.quotationItem.deleteMany({});
      await db.quotationRevision.deleteMany({});
      await db.quotation.deleteMany({});
    }

    clearAllStoredQuotations();

    return NextResponse.json(
      {
        success: true,
        message: "All B2B quotations removed successfully.",
      },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: getQuoteErrMsg(error, "Failed to remove quotations") },
      { status: 500, headers },
    );
  }
}
