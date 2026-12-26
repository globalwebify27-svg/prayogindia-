import { NextResponse } from "next/server";
import { IncentiveStatus, OrderStatus, Prisma, SalesChannel } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { calculateOrderProfitAndIncentive, round2 } from "@/lib/profitAndIncentive";

const MANAGER_ROLES = new Set<string>([
  "SUPER_ADMIN",
  "REGIONAL_MANAGER",
  "STORE_MANAGER",
]);

const NON_ELIGIBLE_STATUSES = new Set<OrderStatus>([
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.REFUNDED,
  OrderStatus.PAYMENT_FAILED,
]);

export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (!staff || !MANAGER_ROLES.has(staff.role)) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Manager or Admin access required." },
      { status: 403, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database service unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const storeIdParam = searchParams.get("storeId");
    const executiveId = searchParams.get("executiveId");
    const categoryId = searchParams.get("categoryId");
    const productId = searchParams.get("productId");
    const customerType = searchParams.get("customerType");
    const orderStatus = searchParams.get("orderStatus");
    const paymentStatus = searchParams.get("paymentStatus");
    const search = searchParams.get("search")?.trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));
    const skip = (page - 1) * limit;

    const where: Prisma.OrderWhereInput = {
      status: { notIn: Array.from(NON_ELIGIBLE_STATUSES) },
    };

    if (orderStatus && orderStatus !== "ALL") {
      where.status = orderStatus as OrderStatus;
    }
    if (paymentStatus && paymentStatus !== "ALL") {
      where.paymentStatus = paymentStatus as Prisma.EnumPaymentStatusFilter;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (executiveId && executiveId !== "ALL") {
      where.OR = [
        { salesExecutiveId: executiveId },
        { executiveSplits: { some: { staffUserId: executiveId } } },
      ];
    }

    if (customerType && customerType !== "ALL") {
      if (customerType === "B2B") where.customerType = "B2B";
      else if (customerType === "WALK_IN") where.customerType = "WALK_IN";
      else if (customerType === "PHONE_CALL") where.salesChannel = SalesChannel.PHONE_CALL;
      else if (customerType === "B2C") where.customerType = { in: ["B2C", "REGISTERED", "GUEST"] };
    }

    if (categoryId && categoryId !== "ALL") {
      where.items = {
        some: {
          product: {
            OR: [{ categoryId }, { category: { parentId: categoryId } }],
          },
        },
      };
    }

    if (productId && productId !== "ALL") {
      where.items = { some: { productId } };
    }

    if (search) {
      where.AND = [
        {
          OR: [
            { orderNumber: { contains: search, mode: "insensitive" } },
            { user: { name: { contains: search, mode: "insensitive" } } },
            { user: { phone: { contains: search } } },
          ],
        },
      ];
    }

    if (staff.role === "STORE_MANAGER" && staff.storeId) {
      where.storeId = staff.storeId;
    } else if (storeIdParam && storeIdParam !== "ALL") {
      where.storeId = storeIdParam;
    }

    const [orders, totalCount, executives, categories, stores] = await Promise.all([
      db.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  categoryId: true,
                  category: { select: { id: true, name: true } },
                  purchasePrice: true,
                },
              },
            },
          },
          user: { select: { id: true, name: true, email: true, phone: true } },
          store: { select: { id: true, name: true, code: true } },
          salesExecutive: {
            select: { id: true, name: true, store: { select: { name: true } } },
          },
          profitDetail: true,
          incentiveRecords: {
            where: { status: { notIn: [IncentiveStatus.REJECTED, IncentiveStatus.REVERSED] } },
          },
        },
      }),
      db.order.count({ where }),
      db.staffUser.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, name: true, role: true },
        orderBy: { name: "asc" },
      }),
      db.category.findMany({
        select: { id: true, name: true, parentId: true },
        orderBy: { name: "asc" },
      }),
      db.store.findMany({
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const rows = orders.map((ord) => {
      const calc = ord.profitDetail
        ? {
            sellingPrice: ord.profitDetail.sellingPrice,
            purchaseCost: ord.profitDetail.purchaseCost,
            shippingCost: ord.profitDetail.shippingCost,
            additionalExpenses: ord.profitDetail.additionalCharges,
            grossProfit: ord.profitDetail.grossProfit,
            netProfit: ord.profitDetail.netProfit,
            profitMarginPct: ord.profitDetail.profitMarginPct,
            isNegativeProfit: ord.profitDetail.isNegativeProfit,
          }
        : calculateOrderProfitAndIncentive({
            items: ord.items.map((it) => ({
              quantity: it.quantity,
              price: it.price,
              purchasePriceSnapshot: it.purchasePriceSnapshot,
              purchasePrice: it.product?.purchasePrice ?? null,
            })),
            subtotal: ord.subtotal,
            totalAmount: ord.totalAmount,
            shippingCost: ord.shippingCost,
            additionalCharges: ord.additionalCharges,
            refundAmount: ord.refundAmount,
          });

      const incentiveAmount = round2(
        ord.incentiveRecords.reduce((s, r) => s + r.incentiveAmount, 0),
      );
      const incentivePct =
        calc.netProfit > 0 && incentiveAmount > 0
          ? round2((incentiveAmount / calc.netProfit) * 100)
          : 0;

      return {
        id: ord.id,
        orderNumber: ord.orderNumber,
        salesChannel: ord.salesChannel,
        customerName: ord.user?.name || "Customer",
        customerType:
          ord.salesChannel === SalesChannel.PHONE_CALL
            ? "Phone Call"
            : ord.customerType === "B2B"
              ? "B2B"
              : ord.customerType === "WALK_IN"
                ? "Walk-in"
                : "B2C",
        storeLocation: ord.store?.name || ord.salesExecutive?.store?.name || "Central Hub",
        salesExecutive: ord.salesExecutive?.name || "Direct Website",
        date: ord.createdAt.toISOString().split("T")[0],
        sellingPrice: calc.sellingPrice,
        purchaseCost: calc.purchaseCost,
        shippingCost: calc.shippingCost,
        additionalCharges: calc.additionalExpenses,
        grossProfit: calc.grossProfit,
        netProfit: calc.netProfit,
        profitMarginPct: calc.profitMarginPct,
        isNegativeProfit: calc.isNegativeProfit,
        incentivePct,
        incentiveAmount,
        category: ord.items[0]?.product?.category?.name || "Uncategorized",
        items: ord.items.map((it) => {
          const purchaseSnapshot =
            it.purchasePriceSnapshot ?? it.product?.purchasePrice ?? 0;
          const computedLineProfit =
            typeof it.lineNetProfit === "number"
              ? round2(it.lineNetProfit)
              : round2((it.price - purchaseSnapshot) * it.quantity);
          return {
            id: it.id,
            productName: it.product?.name || "Product",
            quantity: it.quantity,
            originalUnitPrice: it.originalUnitPrice ?? it.price,
            discountPct: it.discountPct ?? 0,
            discountAmount: it.discountAmount ?? 0,
            soldPrice: it.price,
            purchasePriceSnapshot: purchaseSnapshot,
            minSellingPriceSnapshot: it.minSellingPriceSnapshot ?? null,
            lineNetProfit: computedLineProfit,
            approvedByAdminId: it.approvedByAdminId ?? null,
          };
        }),
      };
    });

    const totals = rows.reduce(
      (acc, r) => {
        acc.totalRevenue = round2(acc.totalRevenue + r.sellingPrice);
        acc.totalPurchaseCost = round2(acc.totalPurchaseCost + r.purchaseCost);
        acc.totalShippingCost = round2(acc.totalShippingCost + r.shippingCost);
        acc.totalAdditionalCharges = round2(acc.totalAdditionalCharges + r.additionalCharges);
        acc.totalNetProfit = round2(acc.totalNetProfit + r.netProfit);
        acc.totalIncentives = round2(acc.totalIncentives + r.incentiveAmount);
        return acc;
      },
      {
        totalRevenue: 0,
        totalPurchaseCost: 0,
        totalShippingCost: 0,
        totalAdditionalCharges: 0,
        totalNetProfit: 0,
        totalIncentives: 0,
      },
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          orders: rows,
          totals: {
            ...totals,
            overallMarginPct:
              totals.totalRevenue > 0
                ? round2((totals.totalNetProfit / totals.totalRevenue) * 100)
                : 0,
          },
          filters: { executives, categories, stores },
          pagination: {
            page,
            limit,
            totalCount,
            totalPages: Math.max(1, Math.ceil(totalCount / limit)),
          },
        },
      },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (error instanceof Error ? error.message : String(error)) || "Failed to load profit data.",
      },
      { status: 500, headers },
    );
  }
}
