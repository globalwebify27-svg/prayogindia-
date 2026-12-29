import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Prisma, SalesChannel } from "@prisma/client";
import { db } from "@/lib/db";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { resolveStoreRecord } from "@/lib/inventoryEngine";
import { recordAuditLog } from "@/lib/auditLogger";
import { syncOrderProfitAndIncentives } from "@/lib/profitAndIncentive";
import {
  evaluateLineDiscount,
  DiscountApprovalItemSnapshot,
} from "@/lib/discountGuard";

export const dynamic = "force-dynamic";

class OrderCheckoutError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "ORDER_ERROR") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

type NormalizedPaymentMethod =
  | "CASH"
  | "UPI"
  | "CARD"
  | "BANK_TRANSFER"
  | "SPLIT";

function normalizePaymentMethod(raw: unknown): NormalizedPaymentMethod | null {
  const val = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (val === "CASH") return "CASH";
  if (val === "UPI") return "UPI";
  if (val === "CARD" || val === "DEBIT_CARD" || val === "CREDIT_CARD") return "CARD";
  if (val === "BANK_TRANSFER" || val === "NEFT" || val === "RTGS" || val === "IMPS") {
    return "BANK_TRANSFER";
  }
  if (val === "SPLIT" || val === "SPLIT_PAYMENT") return "SPLIT";
  return null;
}

function generatePosOrderNumber(storeCode: string): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `POS-${storeCode.toUpperCase()}-${datePart}-${suffix}`;
}

function generatePosInvoiceNumber(storeCode: string): string {
  const prefix = storeCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "STR";
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `INV-${prefix}-${datePart}-${suffix}`;
}

interface DbStoreOrderShape {
  id: string;
  orderNumber: string;
  userId?: string;
  status: string;
  paymentStatus: string;
  customerType?: string;
  paymentMethod?: string | null;
  subtotal: number;
  discountAmount: number;
  couponCode?: string | null;
  couponDiscount?: number;
  gstAmount: number;
  totalAmount: number;
  shippingAddress?: string | null;
  createdAt: Date | string;
  updatedAt?: Date | string;
  user?: {
    id?: string;
    name?: string;
    phone?: string;
    email?: string | null;
    gstin?: string | null;
    companyName?: string | null;
  } | null;
  invoice?: {
    invoiceNumber?: string | null;
    customerGstin?: string | null;
    companyName?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    customerEmail?: string | null;
    paymentMethod?: string | null;
  } | null;
  payment?: {
    id?: string;
    status?: string;
    method?: string | null;
    gatewayPaymentId?: string | null;
    verifiedByStaffId?: string | null;
    verifiedByStaffName?: string | null;
    gatewayResponse?: unknown;
  } | null;
  items?: Array<{
    id?: string;
    productId: string;
    productName?: string;
    productSku?: string;
    quantity: number;
    price: number;
    product?: { id?: string; name?: string; sku?: string; gstRate?: number } | null;
  }>;
}

function extractOrderStoreCode(order: DbStoreOrderShape): string {
  const gw = (order.payment?.gatewayResponse as Record<string, unknown> | null) || null;
  if (gw?.storeCode && typeof gw.storeCode === "string") {
    return gw.storeCode.toUpperCase();
  }
  const addr = String(order.shippingAddress || "");
  const posTagMatch = addr.match(/\[POS:([A-Z0-9_-]+)\]/i);
  if (posTagMatch?.[1]) {
    return posTagMatch[1].toUpperCase();
  }
  const ordNo = String(order.orderNumber || "");
  const numMatch = ordNo.match(/^(?:PRG-)?POS-([A-Z0-9_-]+?)-/i);
  if (numMatch?.[1]) {
    return numMatch[1].toUpperCase();
  }
  return "";
}

function formatDbOrderForUi(order: DbStoreOrderShape, storeRecord?: { name?: string; code?: string; address?: string; city?: string; state?: string; pincode?: string; contactPhone?: string }) {
  const gw = (order.payment?.gatewayResponse as Record<string, unknown> | null) || {};
  const storeCode = extractOrderStoreCode(order) || storeRecord?.code || "";
  const isPaid = order.paymentStatus === "PAID" || order.payment?.status === "PAID";
  const isCancelled = order.status === "CANCELLED" || order.status === "RETURNED" || order.status === "REFUNDED";

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    invoiceNo:
      order.invoice?.invoiceNumber ||
      (typeof gw.invoiceNumber === "string" ? gw.invoiceNumber : null),
    storeId:
      typeof gw.storeId === "string" ? gw.storeId : storeCode.toLowerCase(),
    storeCode,
    storeLocation:
      (typeof gw.storeName === "string" ? gw.storeName : "") ||
      storeRecord?.name ||
      `${storeCode} Branch`,
    storeAddress: storeRecord
      ? `${storeRecord.address || ""}, ${storeRecord.city || ""}, ${storeRecord.state || ""} - ${storeRecord.pincode || ""}`
      : order.shippingAddress,
    storePhone: storeRecord?.contactPhone || undefined,
    customerName: order.invoice?.customerName || order.user?.name || "Walk-in Customer",
    customerPhone: order.invoice?.customerPhone || order.user?.phone || "",
    customerEmail: order.invoice?.customerEmail || order.user?.email || "",
    customerGstin: order.invoice?.customerGstin || order.user?.gstin || undefined,
    companyName: order.invoice?.companyName || order.user?.companyName || undefined,
    customerType: order.customerType || "WALK_IN",
    orderSource: "WALK_IN",
    channelName: "Store Walk-in POS",
    paymentMethod: order.paymentMethod || order.payment?.method || "CASH",
    paymentStatus: order.paymentStatus,
    isPaid,
    orderStatus: order.status,
    status: isCancelled
      ? order.status
      : isPaid
        ? "PAID & BILLED"
        : "NEW KIOSK ORDER",
    subtotal: Number(order.subtotal || 0),
    discount: Number((order.discountAmount || 0) + (order.couponDiscount || 0)),
    discountAmount: Number(order.discountAmount || 0),
    couponCode: order.couponCode || undefined,
    couponDiscount: Number(order.couponDiscount || 0),
    gstAmount: Number(order.gstAmount || 0),
    totalAmount: Number(order.totalAmount || 0),
    grandTotal: Number(order.totalAmount || 0),
    splitBreakdown: gw.splitBreakdown || undefined,
    splitPayments: gw.splitBreakdown || undefined,
    paymentReference:
      order.payment?.gatewayPaymentId ||
      (typeof gw.paymentReference === "string" ? gw.paymentReference : undefined),
    salesmanId:
      order.payment?.verifiedByStaffId ||
      (typeof gw.salesmanId === "string" ? gw.salesmanId : undefined),
    salesmanName:
      order.payment?.verifiedByStaffName ||
      (typeof gw.salesmanName === "string" ? gw.salesmanName : undefined),
    salesmanRole:
      typeof gw.salesmanRole === "string" ? gw.salesmanRole : undefined,
    deviceId: typeof gw.deviceId === "string" ? gw.deviceId : undefined,
    items: (order.items || []).map((it) => {
      const origRate =
        typeof (it as { originalUnitPrice?: number | null }).originalUnitPrice === "number"
          ? Number((it as { originalUnitPrice?: number | null }).originalUnitPrice)
          : it.price;
      const lineDiscPct = Number((it as { discountPct?: number | null }).discountPct || 0);
      const lineDiscAmt = Number((it as { discountAmount?: number | null }).discountAmount || 0);
      return {
        id: it.id,
        productId: it.productId,
        name: it.productName || it.product?.name || "Product",
        sku: it.productSku || it.product?.sku || "",
        quantity: it.quantity,
        rate: origRate,
        originalUnitPrice: origRate,
        unitPrice: it.price,
        price: it.price,
        discount: lineDiscAmt,
        discountPct: lineDiscPct,
        gstRate: it.product?.gstRate ?? 18,
        total: Number(it.price || 0) * Number(it.quantity || 0),
      };
    }),
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
  };
}

/**
 * GET /api/store/orders
 * Returns walk-in POS & counter orders scoped strictly to an authorized physical store.
 */
export async function GET(req: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(req.url);
    const requestedStore = (
      searchParams.get("storeId") ||
      staff.storeCode ||
      ""
    ).trim();

    if (!requestedStore) {
      return NextResponse.json(
        { success: false, error: "storeId is required" },
        { status: 400 },
      );
    }

    const storeRecord = await resolveStoreRecord(requestedStore);
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, error: `Store '${requestedStore}' not found` },
        { status: 404 },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: cross-store order access denied" },
        { status: 403 },
      );
    }

    const statusFilter = (searchParams.get("status") || "ALL").toUpperCase();
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const salesmanId = (searchParams.get("salesmanId") || "").trim();
    const limit = Math.min(250, Math.max(1, Number(searchParams.get("limit")) || 100));

    const dbOrders = await db.order.findMany({
      where: {
        OR: [
          { customerType: "WALK_IN" },
          { orderNumber: { startsWith: "POS-" } },
          { orderNumber: { startsWith: "PRG-POS-" } },
        ],
      },
      include: {
        user: { select: { id: true, name: true, phone: true, email: true, gstin: true, companyName: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, gstRate: true } },
          },
        },
        payment: true,
        invoice: true,
      },
      orderBy: { createdAt: "desc" },
      take: 400,
    });

    const storeCodeUpper = storeRecord.code.toUpperCase();
    let scoped = dbOrders
      .filter((o) => {
        const gw = (o.payment?.gatewayResponse as Record<string, unknown> | null) || null;
        if (gw?.storeId && gw.storeId === storeRecord.id) return true;
        return extractOrderStoreCode(o) === storeCodeUpper;
      })
      .map((o) => formatDbOrderForUi(o, storeRecord));

    if (statusFilter === "PAID") {
      scoped = scoped.filter((o) => o.isPaid);
    } else if (statusFilter === "PENDING") {
      scoped = scoped.filter((o) => !o.isPaid && o.orderStatus !== "CANCELLED");
    } else if (statusFilter === "CANCELLED") {
      scoped = scoped.filter((o) => o.orderStatus === "CANCELLED" || o.orderStatus === "RETURNED");
    }

    if (salesmanId) {
      scoped = scoped.filter((o) => o.salesmanId === salesmanId);
    }

    if (search) {
      scoped = scoped.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(search) ||
          (o.invoiceNo || "").toLowerCase().includes(search) ||
          o.customerName.toLowerCase().includes(search) ||
          o.customerPhone.toLowerCase().includes(search) ||
          (o.salesmanName || "").toLowerCase().includes(search) ||
          o.items.some(
            (i: { name: string; sku: string }) =>
              i.name.toLowerCase().includes(search) ||
              i.sku.toLowerCase().includes(search),
          ),
      );
    }

    const totalRevenue = scoped
      .filter((o) => o.isPaid && o.orderStatus !== "CANCELLED" && o.orderStatus !== "REFUNDED")
      .reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);

    return NextResponse.json({
      success: true,
      data: {
        store: {
          id: storeRecord.id,
          code: storeRecord.code,
          name: storeRecord.name,
          status: storeRecord.status,
        },
        items: scoped.slice(0, limit),
        totalCount: scoped.length,
        paidCount: scoped.filter((o) => o.isPaid).length,
        pendingCount: scoped.filter((o) => !o.isPaid && o.orderStatus !== "CANCELLED").length,
        totalRevenue,
      },
    });
  } catch (error) {
    console.error("GET /api/store/orders failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store orders" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/store/orders
 * Atomic offline POS checkout:
 * - Verifies authenticated staff & store-level isolation (ignores/rejects unauthorized storeId)
 * - Prevents duplicate checkouts via idempotencyKey
 * - Rejects failed or unpaid completed-sale attempts
 * - Reads authoritative product pricing and validates store-specific inventory inside db.$transaction
 * - Deducts stock ONLY from the assigned physical store
 * - Records Order, OrderItem, Payment, Invoice, InventoryTransaction, and AuditLog
 */
export async function POST(req: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
        "SALES_EXECUTIVE",
        "POS_CASHIER",
        "KIOSK_USER",
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden: role cannot create POS orders" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const {
      storeId: requestedStoreId,
      items: rawItems,
      customer,
      customerName: flatCustomerName,
      customerPhone: flatCustomerPhone,
      customerEmail: flatCustomerEmail,
      customerGstin: flatCustomerGstin,
      companyName: flatCompanyName,
      paymentMethod: rawPaymentMethod,
      paymentStatus: rawPaymentStatus,
      isFailed,
      markAsPending,
      splitPayments: rawSplitPayments,
      splitBreakdown: rawSplitBreakdown,
      discountAmount: rawDiscountAmount,
      couponCode: rawCouponCode,
      salesChannel: rawSalesChannel,
      discountApprovalRequestId: rawApprovalRequestId,
      paymentReference,
      deviceId,
      notes,
      idempotencyKey: bodyIdempotencyKey,
    } = body || {};

    const resolvedStoreInput = String(
      requestedStoreId || staff.storeCode || "",
    ).trim();

    if (!resolvedStoreInput) {
      return NextResponse.json(
        { success: false, error: "No store assigned to this account" },
        { status: 400 },
      );
    }

    const storeRecord = await resolveStoreRecord(resolvedStoreInput);
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, error: `Store '${resolvedStoreInput}' not found` },
        { status: 404 },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        {
          success: false,
          error: `Forbidden: you cannot process POS orders for store ${storeRecord.code}`,
        },
        { status: 403 },
      );
    }

    if (storeRecord.status !== "Operational") {
      return NextResponse.json(
        {
          success: false,
          error: `Store '${storeRecord.name}' is currently '${storeRecord.status}' and cannot process walk-in sales.`,
        },
        { status: 400 },
      );
    }

    // Validate items payload
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return NextResponse.json(
        { success: false, error: "Order must include at least one item" },
        { status: 400 },
      );
    }

    const normalizedItems: Array<{
      productId?: string;
      sku?: string;
      quantity: number;
      discountPct: number;
    }> = [];
    for (const row of rawItems) {
      const qty = Number(row?.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return NextResponse.json(
          { success: false, error: "Item quantities must be positive whole numbers" },
          { status: 400 },
        );
      }
      if (!row?.productId && !row?.sku) {
        return NextResponse.json(
          { success: false, error: "Each item must specify productId or sku" },
          { status: 400 },
        );
      }
      const rawDiscPct = Number(row?.discountPct ?? 0);
      const safeDiscPct = Number.isFinite(rawDiscPct)
        ? Math.max(0, Math.min(100, rawDiscPct))
        : 0;
      normalizedItems.push({
        productId: row.productId ? String(row.productId).trim() : undefined,
        sku: row.sku ? String(row.sku).trim() : undefined,
        quantity: qty,
        discountPct: safeDiscPct,
      });
    }

    // Reject failed or unpaid completed sales
    const upperPayStatus = String(rawPaymentStatus || "").toUpperCase();
    if (
      isFailed === true ||
      upperPayStatus === "FAILED" ||
      upperPayStatus === "REJECTED" ||
      upperPayStatus === "UNPAID"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Failed or unpaid transactions cannot be marked as completed sales.",
        },
        { status: 400 },
      );
    }

    const paymentMethod = normalizePaymentMethod(rawPaymentMethod || "CASH");
    if (!paymentMethod) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid payment method. Supported: Cash, UPI, Card, Bank Transfer, Split Payment.",
        },
        { status: 400 },
      );
    }

    const isPendingKioskTicket = markAsPending === true && upperPayStatus === "PENDING";
    const idempotencyKey = String(
      bodyIdempotencyKey || req.headers.get("x-idempotency-key") || "",
    ).trim();

    if (idempotencyKey) {
      const existingPayment = await db.payment.findFirst({
        where: { gatewayOrderId: idempotencyKey },
        include: {
          order: {
            include: {
              user: true,
              items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
              payment: true,
              invoice: true,
            },
          },
        },
      });
      if (existingPayment?.order) {
        return NextResponse.json({
          success: true,
          duplicatePrevented: true,
          data: formatDbOrderForUi(existingPayment.order, storeRecord),
        });
      }
    }

    const custName = String(customer?.name || flatCustomerName || "Walk-in Customer").trim() || "Walk-in Customer";
    const custPhoneRaw = String(customer?.phone || flatCustomerPhone || "").trim();
    const custPhone = custPhoneRaw || "0000000000";
    const custEmailRaw = String(customer?.email || flatCustomerEmail || "").trim().toLowerCase();
    const custGstin = String(customer?.gstin || flatCustomerGstin || "").trim() || null;
    const custCompany = String(customer?.companyName || flatCompanyName || "").trim() || null;
    const billingAddr = String(
      customer?.billingAddress ||
        `[POS:${storeRecord.code}] ${storeRecord.address}, ${storeRecord.city}, ${storeRecord.state} - ${storeRecord.pincode}`,
    ).trim();

    const result = await db.$transaction(async (tx) => {
      // Double-check idempotency inside transaction boundary
      if (idempotencyKey) {
        const duplicate = await tx.payment.findFirst({
          where: { gatewayOrderId: idempotencyKey },
          include: {
            order: {
              include: {
                user: true,
                items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
                payment: true,
                invoice: true,
              },
            },
          },
        });
        if (duplicate?.order) {
          return { duplicatePrevented: true, order: duplicate.order };
        }
      }

      // Resolve products and aggregate duplicate cart lines safely
      const consolidatedByProduct = new Map<
        string,
        {
          product: {
            id: string;
            name: string;
            sku: string;
            price: number;
            purchasePrice: number | null;
            minSellingPrice: number | null;
            gstRate: number;
          };
          listPrice: number;
          unitPrice: number;
          discountPct: number;
          lineDiscountTotal: number;
          floorPrice: number;
          lineNetProfit: number;
          isBelowFloor: boolean;
          quantity: number;
          availableStock: number;
        }
      >();

      for (const line of normalizedItems) {
        const product = await tx.product.findFirst({
          where: line.productId
            ? { id: line.productId }
            : { sku: line.sku },
          include: {
            storeInventory: { where: { storeId: storeRecord.id } },
            storeSettings: { where: { storeId: storeRecord.id } },
          },
        });

        if (!product) {
          throw new OrderCheckoutError(
            `Product not found (${line.productId || line.sku})`,
            404,
            "PRODUCT_NOT_FOUND",
          );
        }

        const setting = product.storeSettings?.[0];
        if (setting && setting.isEnabled === false) {
          throw new OrderCheckoutError(
            `'${product.name}' is disabled for sale at ${storeRecord.name}`,
            400,
            "PRODUCT_DISABLED_FOR_STORE",
          );
        }

        const inv = product.storeInventory?.[0];
        const availableStock = Math.max(0, (inv?.quantity ?? 0) - (inv?.reservedQuantity ?? 0));
        // Authoritative canonical list price from DB
        const listPrice = Number(product.price);
        const lineDiscountPctRaw = line.discountPct;

        const existing = consolidatedByProduct.get(product.id);
        const cumulativeQty = (existing?.quantity ?? 0) + line.quantity;

        if (availableStock < cumulativeQty) {
          throw new OrderCheckoutError(
            `Insufficient stock for '${product.name}' at ${storeRecord.name}. Available: ${availableStock}, Requested: ${cumulativeQty}.`,
            409,
            "INSUFFICIENT_STOCK",
          );
        }

        const evalLine = evaluateLineDiscount({
          listPrice,
          discountPct: lineDiscountPctRaw,
          quantity: cumulativeQty,
          purchasePrice: product.purchasePrice,
          minSellingPrice: product.minSellingPrice,
        });

        consolidatedByProduct.set(product.id, {
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            price: product.price,
            purchasePrice: product.purchasePrice ?? null,
            minSellingPrice: product.minSellingPrice ?? null,
            gstRate: product.gstRate ?? 18,
          },
          listPrice: evalLine.listPrice,
          unitPrice: evalLine.discountedUnitPrice,
          discountPct: evalLine.discountPct,
          lineDiscountTotal: evalLine.lineDiscountTotal,
          floorPrice: evalLine.floorPrice,
          lineNetProfit: evalLine.lineNetProfit,
          isBelowFloor: evalLine.isBelowFloor,
          quantity: cumulativeQty,
          availableStock,
        });
      }

      // Check floor price guard & optional SUPER_ADMIN approval request
      const lineItems = Array.from(consolidatedByProduct.values());
      const belowFloorItems = lineItems.filter((li) => li.isBelowFloor);
      let approvedByAdminId: string | null = null;
      let approvalRequestToConsumeId: string | null = null;

      if (belowFloorItems.length > 0) {
        const cleanApprovalId = String(rawApprovalRequestId || "").trim();
        if (!cleanApprovalId) {
          const first = belowFloorItems[0];
          throw new OrderCheckoutError(
            `Discounted price (₹${first.unitPrice}) for '${first.product.name}' is below the allowed minimum price (₹${first.floorPrice}). Please reduce the discount or request Super Admin approval.`,
            400,
            "BELOW_FLOOR_PRICE",
          );
        }

        const approvalReq = await tx.discountApprovalRequest.findUnique({
          where: { id: cleanApprovalId },
        });
        if (
          !approvalReq ||
          approvalReq.staffUserId !== staff.id ||
          approvalReq.status !== "APPROVED" ||
          approvalReq.expiresAt < new Date()
        ) {
          throw new OrderCheckoutError(
            "Valid, unexpired Super Admin approval is required to sell below the minimum allowed price.",
            403,
            "INVALID_APPROVAL_REQUEST",
          );
        }

        const approvedItems = Array.isArray(approvalReq.itemsJson)
          ? (approvalReq.itemsJson as unknown as DiscountApprovalItemSnapshot[])
          : [];

        for (const bfi of belowFloorItems) {
          const match = approvedItems.find((a) => a.productId === bfi.product.id);
          if (
            !match ||
            bfi.unitPrice + 0.01 < match.requestedUnitPrice ||
            bfi.quantity > match.quantity
          ) {
            throw new OrderCheckoutError(
              `Super Admin approval does not cover the requested price/quantity for '${bfi.product.name}'.`,
              403,
              "APPROVAL_MISMATCH",
            );
          }
        }

        approvedByAdminId = approvalReq.reviewedById || null;
        approvalRequestToConsumeId = approvalReq.id;
      }

      // Calculate authoritative subtotal, discounts, GST, and grand total
      const subtotal = lineItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      );
      const totalLineDiscountAmount = lineItems.reduce(
        (sum, item) => sum + item.lineDiscountTotal,
        0,
      );

      let couponDiscount = 0;
      let appliedCouponCode: string | null = null;
      const cleanCoupon = String(rawCouponCode || "").trim().toUpperCase();
      if (cleanCoupon) {
        const dbOffer = await tx.offer.findFirst({
          where: { couponCode: cleanCoupon },
        });
        if (dbOffer && dbOffer.status !== "Active") {
          throw new OrderCheckoutError(
            `Coupon '${cleanCoupon}' is not active`,
            400,
            "INACTIVE_COUPON",
          );
        }

        if (cleanCoupon === "PRAYOG10") {
          couponDiscount = Math.round(subtotal * 0.1);
          appliedCouponCode = cleanCoupon;
        } else if (cleanCoupon === "STORE50") {
          couponDiscount = Math.min(subtotal, 50);
          appliedCouponCode = cleanCoupon;
        } else if (cleanCoupon === "STOREPOS500") {
          if (subtotal < 3000) {
            throw new OrderCheckoutError(
              "Minimum order ₹3,000 required for STOREPOS500",
              400,
              "COUPON_MIN_NOT_MET",
            );
          }
          couponDiscount = Math.min(subtotal, 500);
          appliedCouponCode = cleanCoupon;
        } else if (cleanCoupon === "MAKERB2C10") {
          if (subtotal < 1500) {
            throw new OrderCheckoutError(
              "Minimum order ₹1,500 required for MAKERB2C10",
              400,
              "COUPON_MIN_NOT_MET",
            );
          }
          couponDiscount = Math.min(500, Math.round(subtotal * 0.1));
          appliedCouponCode = cleanCoupon;
        } else if (dbOffer) {
          couponDiscount = Math.round(subtotal * 0.1);
          appliedCouponCode = cleanCoupon;
        } else {
          throw new OrderCheckoutError(
            `Coupon '${cleanCoupon}' is invalid or expired`,
            400,
            "INVALID_COUPON",
          );
        }
      }

      let manualDiscount = Number(rawDiscountAmount || 0);
      if (Number.isNaN(manualDiscount) || manualDiscount < 0) {
        throw new OrderCheckoutError("Discount amount cannot be negative", 400, "INVALID_DISCOUNT");
      }
      // Salesmen cannot apply arbitrary manual discounts beyond 10% without Manager/Admin authority
      const isManagerOrAdmin = hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
      );
      if (!isManagerOrAdmin && manualDiscount > Math.round(subtotal * 0.1)) {
        throw new OrderCheckoutError(
          "Salesmen cannot apply manual discounts above 10% without Store Manager approval.",
          403,
          "DISCOUNT_LIMIT_EXCEEDED",
        );
      }

      const totalDiscount = Math.min(subtotal, Math.round(manualDiscount + couponDiscount));
      manualDiscount = Math.max(0, totalDiscount - couponDiscount);
      const totalAmount = Math.max(0, Math.round(subtotal - totalDiscount));

      // Compute GST included inside retail POS price using weighted product GST rate
      const gstAmount = lineItems.reduce((sum, item) => {
        const lineShare =
          subtotal > 0 ? ((item.unitPrice * item.quantity) / subtotal) * totalAmount : 0;
        const rate = item.product.gstRate || 18;
        return sum + Math.round((lineShare * rate) / (100 + rate));
      }, 0);

      // Validate Split Payment breakdown when paymentMethod === "SPLIT"
      let splitBreakdown: Record<string, number> | null = null;
      if (paymentMethod === "SPLIT" && !isPendingKioskTicket) {
        const rawSplit = rawSplitBreakdown || rawSplitPayments;
        const normalizedSplit: Record<string, number> = {
          CASH: 0,
          UPI: 0,
          CARD: 0,
          BANK_TRANSFER: 0,
        };
        if (Array.isArray(rawSplit)) {
          for (const leg of rawSplit) {
            const m = normalizePaymentMethod(leg?.method);
            const amt = Number(leg?.amount || 0);
            if (!m || m === "SPLIT" || amt < 0 || Number.isNaN(amt)) {
              throw new OrderCheckoutError("Invalid split payment leg", 400, "INVALID_SPLIT_PAYMENT");
            }
            normalizedSplit[m] += amt;
          }
        } else if (rawSplit && typeof rawSplit === "object") {
          normalizedSplit.CASH = Number(rawSplit.cash ?? rawSplit.CASH ?? 0);
          normalizedSplit.UPI = Number(rawSplit.upi ?? rawSplit.UPI ?? 0);
          normalizedSplit.CARD = Number(rawSplit.card ?? rawSplit.CARD ?? 0);
          normalizedSplit.BANK_TRANSFER = Number(
            rawSplit.bankTransfer ?? rawSplit.bank_transfer ?? rawSplit.BANK_TRANSFER ?? 0,
          );
        }

        const values = Object.values(normalizedSplit);
        if (values.some((v) => Number.isNaN(v) || v < 0)) {
          throw new OrderCheckoutError("Split payment amounts cannot be negative", 400, "INVALID_SPLIT_PAYMENT");
        }
        const splitSum = values.reduce((a, b) => a + b, 0);
        if (Math.abs(splitSum - totalAmount) > 1) {
          throw new OrderCheckoutError(
            `Split payment total (₹${splitSum}) must match grand total (₹${totalAmount}).`,
            400,
            "SPLIT_TOTAL_MISMATCH",
          );
        }
        splitBreakdown = Object.fromEntries(
          Object.entries(normalizedSplit).filter(([, amt]) => amt > 0),
        );
        if (Object.keys(splitBreakdown).length === 0) {
          throw new OrderCheckoutError("Split payment breakdown is empty", 400, "INVALID_SPLIT_PAYMENT");
        }
      }

      // Resolve or create Customer User record for walk-in history
      const cleanPhoneDigits = custPhone.replace(/\D/g, "").slice(-10) || "0000000000";
      const normalizedEmail = custEmailRaw ? custEmailRaw.trim().toLowerCase() : "";
      const syntheticEmail = normalizedEmail || `walkin.${cleanPhoneDigits}@pos.prayogindia.local`;

      let customerUser = await tx.user.findFirst({
        where: normalizedEmail
          ? { email: { equals: normalizedEmail, mode: "insensitive" } }
          : { phone: { contains: cleanPhoneDigits } },
      });

      if (!customerUser) {
        customerUser = await tx.user.create({
          data: {
            name: custName,
            email: syntheticEmail,
            phone: custPhone,
            passwordHash: `!WALKIN!${crypto.randomBytes(16).toString("hex")}`,
            role: "CUSTOMER",
            customerType: "WALK_IN",
            gstin: custGstin,
            companyName: custCompany,
          },
        });
      }

      // Validate device if passed
      let validDeviceId: string | null = null;
      if (deviceId) {
        const dev = await tx.device.findFirst({
          where: { id: String(deviceId), storeId: storeRecord.id },
          select: { id: true },
        });
        if (dev) validDeviceId = dev.id;
      }

      const orderNumber = generatePosOrderNumber(storeRecord.code);
      const invoiceNumber = isPendingKioskTicket
        ? null
        : generatePosInvoiceNumber(storeRecord.code);
      const shippingTag = `[POS:${storeRecord.code}] ${storeRecord.address}, ${storeRecord.city}, ${storeRecord.state} - ${storeRecord.pincode}`;

      const requestedChannelUpper = String(rawSalesChannel || "WALK_IN").toUpperCase();
      const resolvedSalesChannel: SalesChannel =
        requestedChannelUpper === "PHONE_CALL"
          ? SalesChannel.PHONE_CALL
          : requestedChannelUpper === "B2B"
            ? SalesChannel.B2B
            : SalesChannel.WALK_IN;

      const createdOrder = await tx.order.create({
        data: {
          orderNumber,
          userId: customerUser.id,
          customerType: resolvedSalesChannel === SalesChannel.B2B ? "B2B" : "WALK_IN",
          salesChannel: resolvedSalesChannel,
          incentiveEligible: true,
          salesExecutiveId: staff.id,
          storeId: storeRecord.id,
          status: isPendingKioskTicket ? "ORDER_PLACED" : "DELIVERED",
          paymentStatus: isPendingKioskTicket ? "PENDING" : "PAID",
          paymentMethod,
          paymentId: paymentReference ? String(paymentReference).trim() : invoiceNumber,
          subtotal,
          discountAmount: manualDiscount + totalLineDiscountAmount,
          couponCode: appliedCouponCode,
          couponDiscount,
          gstAmount,
          shippingCost: 0,
          totalAmount,
          shippingAddress: shippingTag,
          items: {
            create: lineItems.map((li) => ({
              productId: li.product.id,
              productName: li.product.name,
              productSku: li.product.sku,
              price: li.unitPrice,
              originalUnitPrice: li.listPrice,
              discountPct: li.discountPct,
              discountAmount: li.lineDiscountTotal,
              purchasePriceSnapshot: li.product.purchasePrice,
              minSellingPriceSnapshot: li.floorPrice,
              lineNetProfit: li.lineNetProfit,
              approvedByAdminId: li.isBelowFloor ? approvedByAdminId : null,
              quantity: li.quantity,
            })),
          },
        },
      });

      if (approvalRequestToConsumeId) {
        await tx.discountApprovalRequest.update({
          where: { id: approvalRequestToConsumeId },
          data: {
            status: "USED",
            orderId: createdOrder.id,
          },
        });
      }

      // Deduct stock atomically ONLY when sale is completed & paid
      const invTxRecords: Array<{
        storeId: string;
        productId: string;
        orderId: string;
        transactionType: string;
        quantityBefore: number;
        quantityChange: number;
        quantityAfter: number;
        userId: string;
        deviceId: string | null;
        referenceId: string;
        notes: string;
      }> = [];

      if (!isPendingKioskTicket) {
        const stockResults = await Promise.all(
          lineItems.map((li) =>
            tx.storeInventory.updateMany({
              where: {
                storeId: storeRecord.id,
                productId: li.product.id,
                quantity: { gte: li.quantity },
              },
              data: { quantity: { decrement: li.quantity } },
            }),
          ),
        );

        for (let idx = 0; idx < lineItems.length; idx++) {
          const li = lineItems[idx];
          if (stockResults[idx].count === 0) {
            throw new OrderCheckoutError(
              `Stock changed concurrently for '${li.product.name}' at ${storeRecord.name}. Please retry.`,
              409,
              "CONCURRENT_STOCK_CONFLICT",
            );
          }

          invTxRecords.push({
            storeId: storeRecord.id,
            productId: li.product.id,
            orderId: createdOrder.id,
            transactionType: "SALE",
            quantityBefore: li.availableStock,
            quantityChange: -li.quantity,
            quantityAfter: li.availableStock - li.quantity,
            userId: staff.id,
            deviceId: validDeviceId,
            referenceId: orderNumber,
            notes: notes
              ? `${String(notes).slice(0, 120)} • Walk-in POS Sale ${orderNumber}`
              : `Walk-in POS Sale ${orderNumber} by ${staff.name}`,
          });
        }
      }

      const gatewayMetadata = {
        storeId: storeRecord.id,
        storeCode: storeRecord.code,
        storeName: storeRecord.name,
        salesmanId: staff.id,
        salesmanName: staff.name,
        salesmanRole: staff.role,
        deviceId: validDeviceId,
        splitBreakdown,
        paymentReference: paymentReference ? String(paymentReference).trim() : null,
        invoiceNumber,
        idempotencyKey: idempotencyKey || null,
      };

      const postOrderWrites: Array<Promise<unknown>> = [
        tx.payment.create({
          data: {
            orderId: createdOrder.id,
            gatewayOrderId: idempotencyKey || orderNumber,
            gatewayPaymentId: paymentReference
              ? String(paymentReference).trim()
              : invoiceNumber || undefined,
            amount: totalAmount,
            currency: "INR",
            method: paymentMethod,
            status: isPendingKioskTicket ? "PENDING" : "PAID",
            verifiedByStaffId: staff.id,
            verifiedByStaffName: staff.name,
            verifiedAt: isPendingKioskTicket ? null : new Date(),
            gatewayResponse: gatewayMetadata as unknown as Prisma.InputJsonValue,
          },
        }),
      ];

      if (invTxRecords.length > 0) {
        for (const data of invTxRecords) {
          postOrderWrites.push(tx.inventoryTransaction.create({ data }));
        }
      }

      if (!isPendingKioskTicket && invoiceNumber) {
        const halfGst = Math.round(gstAmount / 2);
        postOrderWrites.push(
          tx.invoice.create({
            data: {
              invoiceNumber,
              orderId: createdOrder.id,
              userId: customerUser.id,
              customerName: custName,
              customerEmail: normalizedEmail || null,
              customerPhone: custPhone,
              customerGstin: custGstin,
              companyName: custCompany,
              billingAddress: billingAddr,
              shippingAddress: shippingTag,
              items: lineItems.map((li) => ({
                productId: li.product.id,
                name: li.product.name,
                sku: li.product.sku,
                quantity: li.quantity,
                unitPrice: li.unitPrice,
                gstRate: li.product.gstRate,
                total: li.unitPrice * li.quantity,
              })) as unknown as Prisma.InputJsonValue,
              subtotal,
              discountAmount: manualDiscount,
              couponCode: appliedCouponCode,
              couponDiscount,
              gstBreakup: {
                cgst: halfGst,
                sgst: gstAmount - halfGst,
                igst: 0,
              } as Prisma.InputJsonValue,
              gstAmount,
              shippingCost: 0,
              totalAmount,
              paymentMethod,
              paymentRef: paymentReference
                ? String(paymentReference).trim()
                : invoiceNumber,
            },
          }),
        );
      }

      await Promise.all(postOrderWrites);

      const fullOrder = await tx.order.findUnique({
        where: { id: createdOrder.id },
        include: {
          user: true,
          items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
          payment: true,
          invoice: true,
        },
      });

      return { duplicatePrevented: false, order: fullOrder };
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    if (!result.duplicatePrevented && result.order) {
      await recordAuditLog({
        actionCategory: "ORDER_FULFILLMENT",
        action: isPendingKioskTicket ? "POS_KIOSK_ORDER_QUEUED" : "POS_WALKIN_SALE_COMPLETED",
        entityType: "Order",
        entityId: result.order.id,
        description: `${isPendingKioskTicket ? "Queued pending kiosk order" : "Completed walk-in POS sale"} ${result.order.orderNumber} (₹${result.order.totalAmount}) at ${storeRecord.code} by ${staff.name}`,
        actor: {
          id: staff.id,
          name: staff.name,
          email: staff.email,
          role: staff.role,
        },
        storeId: storeRecord.id,
        newValue: {
          orderNumber: result.order.orderNumber,
          invoiceNo: result.order.invoice?.invoiceNumber || null,
          totalAmount: result.order.totalAmount,
          paymentMethod,
          paymentStatus: result.order.paymentStatus,
        },
        req,
      });

      await syncOrderProfitAndIncentives(result.order.id).catch((err) => {
        console.warn("Store POS profit/incentive sync skipped:", err);
      });
    }

    return NextResponse.json(
      {
        success: true,
        duplicatePrevented: result.duplicatePrevented,
        data: result.order ? formatDbOrderForUi(result.order, storeRecord) : null,
      },
      { status: result.duplicatePrevented ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof OrderCheckoutError) {
      return NextResponse.json(
        { success: false, code: error.code, error: error.message },
        { status: error.statusCode },
      );
    }
    console.error("POST /api/store/orders failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to process store checkout" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/store/orders
 * Updates a store walk-in order:
 * - Complete payment on a PENDING kiosk ticket (atomically validates & deducts store inventory + issues invoice)
 * - Cancel or refund a completed order (Manager/Admin only; atomically restores store inventory)
 */
export async function PATCH(req: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
        "SALES_EXECUTIVE",
        "POS_CASHIER",
        "KIOSK_USER",
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const {
      orderId,
      paymentMethod: rawMethod,
      status: requestedStatus,
      paymentReference,
      cancelReason,
    } = body || {};

    if (!orderId) {
      return NextResponse.json(
        { success: false, error: "orderId is required" },
        { status: 400 },
      );
    }

    const existingOrder = await db.order.findFirst({
      where: {
        OR: [
          { id: String(orderId) },
          { orderNumber: String(orderId) },
        ],
      },
      include: {
        user: true,
        items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
        payment: true,
        invoice: true,
      },
    });

    if (!existingOrder) {
      return NextResponse.json(
        { success: false, error: `Order '${orderId}' not found` },
        { status: 404 },
      );
    }

    const orderStoreCode = extractOrderStoreCode(existingOrder);
    if (!orderStoreCode) {
      return NextResponse.json(
        { success: false, error: "Order is not scoped to a physical store" },
        { status: 400 },
      );
    }

    const storeRecord = await resolveStoreRecord(orderStoreCode);
    if (!storeRecord || !hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: cannot modify another store's order" },
        { status: 403 },
      );
    }

    const targetAction = String(requestedStatus || "PAID").toUpperCase();

    if (targetAction === "CANCELLED" || targetAction === "RETURNED" || targetAction === "REFUNDED") {
      if (
        !hasRequiredRole(staff, "SUPER_ADMIN", "REGIONAL_MANAGER", "STORE_MANAGER")
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Only Store Manager or Super Admin can cancel or refund POS orders.",
          },
          { status: 403 },
        );
      }

      const cancelledOrder = await db.$transaction(async (tx) => {
        if (existingOrder.status === "CANCELLED" || existingOrder.status === "RETURNED") {
          return existingOrder;
        }

        const wasPaid = existingOrder.paymentStatus === "PAID";

        if (wasPaid) {
          for (const item of existingOrder.items) {
            const inv = await tx.storeInventory.findUnique({
              where: {
                storeId_productId: {
                  storeId: storeRecord.id,
                  productId: item.productId,
                },
              },
            });
            const beforeQty = inv?.quantity ?? 0;
            const afterQty = beforeQty + item.quantity;

            if (inv) {
              await tx.storeInventory.update({
                where: { id: inv.id },
                data: { quantity: { increment: item.quantity } },
              });
            } else {
              await tx.storeInventory.create({
                data: {
                  storeId: storeRecord.id,
                  productId: item.productId,
                  quantity: item.quantity,
                },
              });
            }

            await tx.inventoryTransaction.create({
              data: {
                storeId: storeRecord.id,
                productId: item.productId,
                orderId: existingOrder.id,
                transactionType: "RETURN",
                quantityBefore: beforeQty,
                quantityChange: item.quantity,
                quantityAfter: afterQty,
                userId: staff.id,
                referenceId: existingOrder.orderNumber,
                notes: `${targetAction} POS Order ${existingOrder.orderNumber}: ${cancelReason || "Manager action"}`,
              },
            });
          }
        }

        await tx.order.update({
          where: { id: existingOrder.id },
          data: {
            status: targetAction === "RETURNED" ? "RETURNED" : "CANCELLED",
            paymentStatus: wasPaid ? "REFUNDED" : "FAILED",
            cancelledAt: new Date(),
            cancelReason: cancelReason ? String(cancelReason) : "Cancelled at store counter",
            refundStatus: wasPaid ? "PROCESSED" : null,
            refundAmount: wasPaid ? existingOrder.totalAmount : 0,
            refundedAt: wasPaid ? new Date() : null,
          },
        });

        if (existingOrder.payment) {
          await tx.payment.update({
            where: { id: existingOrder.payment.id },
            data: {
              status: wasPaid ? "REFUNDED" : "FAILED",
              refundAmount: wasPaid ? existingOrder.totalAmount : 0,
              refundedAt: wasPaid ? new Date() : null,
            },
          });
        }

        return tx.order.findUnique({
          where: { id: existingOrder.id },
          include: {
            user: true,
            items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
            payment: true,
            invoice: true,
          },
        });
      });

      await recordAuditLog({
        actionCategory: "ORDER_FULFILLMENT",
        action: `POS_ORDER_${targetAction}`,
        entityType: "Order",
        entityId: existingOrder.id,
        description: `${targetAction} POS order ${existingOrder.orderNumber} at ${storeRecord.code}`,
        actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
        storeId: storeRecord.id,
        req,
      });

      return NextResponse.json({
        success: true,
        data: cancelledOrder ? formatDbOrderForUi(cancelledOrder, storeRecord) : null,
      });
    }

    // Completing payment on a pending kiosk ticket
    const method = normalizePaymentMethod(rawMethod || existingOrder.paymentMethod || "CASH");
    if (!method) {
      return NextResponse.json(
        { success: false, error: "Invalid payment method" },
        { status: 400 },
      );
    }

    const updatedPaidOrder = await db.$transaction(async (tx) => {
      if (existingOrder.paymentStatus === "PAID") {
        return existingOrder;
      }

      if (existingOrder.status === "CANCELLED" || existingOrder.status === "RETURNED") {
        throw new OrderCheckoutError("Cannot mark a cancelled order as paid", 400, "ORDER_CANCELLED");
      }

      // Deduct inventory atomically now that payment is collected
      for (const item of existingOrder.items) {
        const inv = await tx.storeInventory.findUnique({
          where: {
            storeId_productId: {
              storeId: storeRecord.id,
              productId: item.productId,
            },
          },
        });
        const available = Math.max(0, (inv?.quantity ?? 0) - (inv?.reservedQuantity ?? 0));
        if (available < item.quantity) {
          throw new OrderCheckoutError(
            `Insufficient stock for '${item.productName}' at ${storeRecord.name}. Available: ${available}`,
            409,
            "INSUFFICIENT_STOCK",
          );
        }

        const dec = await tx.storeInventory.updateMany({
          where: {
            storeId: storeRecord.id,
            productId: item.productId,
            quantity: { gte: item.quantity },
          },
          data: { quantity: { decrement: item.quantity } },
        });
        if (dec.count === 0) {
          throw new OrderCheckoutError(
            `Stock changed concurrently for '${item.productName}'`,
            409,
            "CONCURRENT_STOCK_CONFLICT",
          );
        }

        await tx.inventoryTransaction.create({
          data: {
            storeId: storeRecord.id,
            productId: item.productId,
            orderId: existingOrder.id,
            transactionType: "SALE",
            quantityBefore: available,
            quantityChange: -item.quantity,
            quantityAfter: available - item.quantity,
            userId: staff.id,
            referenceId: existingOrder.orderNumber,
            notes: `Counter payment confirmed (${method}) for ${existingOrder.orderNumber}`,
          },
        });
      }

      const invoiceNumber =
        existingOrder.invoice?.invoiceNumber || generatePosInvoiceNumber(storeRecord.code);

      await tx.order.update({
        where: { id: existingOrder.id },
        data: {
          status: "DELIVERED",
          paymentStatus: "PAID",
          paymentMethod: method,
          paymentId: paymentReference ? String(paymentReference) : invoiceNumber,
        },
      });

      const existingGw =
        (existingOrder.payment?.gatewayResponse as Record<string, unknown> | null) || {};
      const nextGw = {
        ...existingGw,
        storeId: storeRecord.id,
        storeCode: storeRecord.code,
        storeName: storeRecord.name,
        salesmanId: existingGw.salesmanId || staff.id,
        salesmanName: existingGw.salesmanName || staff.name,
        invoiceNumber,
      };

      if (existingOrder.payment) {
        await tx.payment.update({
          where: { id: existingOrder.payment.id },
          data: {
            method,
            status: "PAID",
            gatewayPaymentId: paymentReference ? String(paymentReference) : invoiceNumber,
            verifiedByStaffId: staff.id,
            verifiedByStaffName: staff.name,
            verifiedAt: new Date(),
            gatewayResponse: nextGw as unknown as Prisma.InputJsonValue,
          },
        });
      } else {
        await tx.payment.create({
          data: {
            orderId: existingOrder.id,
            gatewayOrderId: existingOrder.orderNumber,
            gatewayPaymentId: paymentReference ? String(paymentReference) : invoiceNumber,
            amount: existingOrder.totalAmount,
            method,
            status: "PAID",
            verifiedByStaffId: staff.id,
            verifiedByStaffName: staff.name,
            verifiedAt: new Date(),
            gatewayResponse: nextGw as unknown as Prisma.InputJsonValue,
          },
        });
      }

      if (!existingOrder.invoice) {
        const halfGst = Math.round(existingOrder.gstAmount / 2);
        await tx.invoice.create({
          data: {
            invoiceNumber,
            orderId: existingOrder.id,
            userId: existingOrder.userId,
            customerName: existingOrder.user?.name || "Walk-in Customer",
            customerEmail: existingOrder.user?.email || null,
            customerPhone: existingOrder.user?.phone || "0000000000",
            customerGstin: existingOrder.user?.gstin || null,
            companyName: existingOrder.user?.companyName || null,
            billingAddress: existingOrder.shippingAddress,
            shippingAddress: existingOrder.shippingAddress,
            items: existingOrder.items.map((it) => ({
              productId: it.productId,
              name: it.productName,
              sku: it.productSku,
              quantity: it.quantity,
              unitPrice: it.price,
              total: it.price * it.quantity,
            })) as unknown as Prisma.InputJsonValue,
            subtotal: existingOrder.subtotal,
            discountAmount: existingOrder.discountAmount,
            couponCode: existingOrder.couponCode,
            couponDiscount: existingOrder.couponDiscount,
            gstBreakup: {
              cgst: halfGst,
              sgst: existingOrder.gstAmount - halfGst,
              igst: 0,
            } as Prisma.InputJsonValue,
            gstAmount: existingOrder.gstAmount,
            shippingCost: 0,
            totalAmount: existingOrder.totalAmount,
            paymentMethod: method,
            paymentRef: paymentReference ? String(paymentReference) : invoiceNumber,
          },
        });
      }

      return tx.order.findUnique({
        where: { id: existingOrder.id },
        include: {
          user: true,
          items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
          payment: true,
          invoice: true,
        },
      });
    });

    await recordAuditLog({
      actionCategory: "PAYMENT_FINANCE",
      action: "POS_ORDER_PAYMENT_CONFIRMED",
      entityType: "Order",
      entityId: existingOrder.id,
      description: `Confirmed ${method} payment for ${existingOrder.orderNumber} at ${storeRecord.code}`,
      actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
      storeId: storeRecord.id,
      req,
    });

    return NextResponse.json({
      success: true,
      data: updatedPaidOrder ? formatDbOrderForUi(updatedPaidOrder, storeRecord) : null,
    });
  } catch (error) {
    if (error instanceof OrderCheckoutError) {
      return NextResponse.json(
        { success: false, code: error.code, error: error.message },
        { status: error.statusCode },
      );
    }
    console.error("PATCH /api/store/orders failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update store order" },
      { status: 500 },
    );
  }
}
