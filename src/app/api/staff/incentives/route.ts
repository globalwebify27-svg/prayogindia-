import { NextResponse } from "next/server";
import { IncentiveStatus, OrderStatus, SalesChannel } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { round2 } from "@/lib/profitAndIncentive";

const NON_ELIGIBLE_STATUSES: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.REFUNDED,
  OrderStatus.PAYMENT_FAILED,
];

/**
 * GET /api/staff/incentives
 * Strictly scoped to the authenticated staff member's own B2B, Walk-in & Phone Call sales,
 * assigned B2B inquiries, discount approval requests, and profit-based incentives.
 * Includes per-product purchase/floor/sold/profit breakdown ONLY for their own orders.
 * NEVER exposes Website/Mobile App profits or other executives' data.
 */
export async function GET() {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database service unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [profile, eligibleOrders, incentives, assignedInquiries, discountApprovals] =
      await Promise.all([
        db.staffUser.findUnique({
          where: { id: staff.id },
          select: { id: true, name: true, role: true, salesTarget: true },
        }),
        db.order.findMany({
          where: {
            OR: [
              { salesExecutiveId: staff.id },
              { executiveSplits: { some: { staffUserId: staff.id } } },
            ],
            salesChannel: {
              in: [SalesChannel.B2B, SalesChannel.WALK_IN, SalesChannel.PHONE_CALL],
            },
            status: { notIn: NON_ELIGIBLE_STATUSES },
          },
          select: {
            id: true,
            userId: true,
            totalAmount: true,
            salesChannel: true,
            createdAt: true,
            profitDetail: {
              select: { netProfit: true },
            },
          },
        }),
        db.executiveIncentive.findMany({
          where: { staffUserId: staff.id },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            basisProfit: true,
            incentivePct: true,
            incentiveAmount: true,
            paidAmount: true,
            status: true,
            createdAt: true,
            approvedAt: true,
            rejectedReason: true,
            reversedReason: true,
            order: {
              select: {
                id: true,
                orderNumber: true,
                totalAmount: true,
                salesChannel: true,
                status: true,
                createdAt: true,
                items: {
                  select: {
                    id: true,
                    quantity: true,
                    price: true,
                    originalUnitPrice: true,
                    discountPct: true,
                    purchasePriceSnapshot: true,
                    minSellingPriceSnapshot: true,
                    lineNetProfit: true,
                    approvedByAdminId: true,
                    product: { select: { name: true, purchasePrice: true } },
                  },
                },
              },
            },
            payouts: {
              orderBy: { paidAt: "desc" },
              select: {
                id: true,
                amount: true,
                paymentMethod: true,
                referenceNumber: true,
                paidAt: true,
              },
            },
          },
        }),
        db.quotation.findMany({
          where: { salesExecutiveId: staff.id },
          orderBy: { updatedAt: "desc" },
          take: 50,
          select: {
            id: true,
            quoteNumber: true,
            companyName: true,
            customerName: true,
            customerPhone: true,
            grandTotal: true,
            status: true,
            inquiryStatus: true,
            createdAt: true,
          },
        }),
        db.discountApprovalRequest.findMany({
          where: { staffUserId: staff.id },
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            salesChannel: true,
            customerName: true,
            customerPhone: true,
            reason: true,
            status: true,
            adminNote: true,
            itemsJson: true,
            createdAt: true,
            reviewedAt: true,
          },
        }),
      ]);

    const totalSales = round2(
      eligibleOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    );
    const b2bSales = round2(
      eligibleOrders
        .filter((o) => o.salesChannel === SalesChannel.B2B)
        .reduce((sum, o) => sum + o.totalAmount, 0),
    );
    const walkInSales = round2(
      eligibleOrders
        .filter((o) => o.salesChannel === SalesChannel.WALK_IN)
        .reduce((sum, o) => sum + o.totalAmount, 0),
    );
    const phoneCallSales = round2(
      eligibleOrders
        .filter((o) => o.salesChannel === SalesChannel.PHONE_CALL)
        .reduce((sum, o) => sum + o.totalAmount, 0),
    );
    const thisMonthOrders = eligibleOrders.filter(
      (o) => o.createdAt >= monthStart,
    );
    const thisMonthSales = round2(
      thisMonthOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    );
    const eligibleProfit = round2(
      eligibleOrders.reduce(
        (sum, o) => sum + (o.profitDetail?.netProfit ?? 0),
        0,
      ),
    );

    const monthlyTarget = round2(profile?.salesTarget ?? 0);
    const achievementPct =
      monthlyTarget > 0 ? round2((thisMonthSales / monthlyTarget) * 100) : 0;

    const validIncentives = incentives.filter(
      (r) =>
        r.status !== IncentiveStatus.REJECTED &&
        r.status !== IncentiveStatus.REVERSED,
    );

    const incentiveEarned = round2(
      validIncentives.reduce((sum, r) => sum + r.incentiveAmount, 0),
    );
    const incentiveApproved = round2(
      validIncentives
        .filter(
          (r) =>
            r.status === IncentiveStatus.APPROVED ||
            r.status === IncentiveStatus.PAID,
        )
        .reduce((sum, r) => sum + r.incentiveAmount, 0),
    );
    const incentivePaid = round2(
      validIncentives.reduce((sum, r) => sum + r.paidAmount, 0),
    );
    const pendingIncentive = round2(Math.max(0, incentiveEarned - incentivePaid));

    return NextResponse.json(
      {
        success: true,
        data: {
          executive: {
            id: staff.id,
            name: profile?.name || staff.name,
            role: profile?.role || staff.role,
            storeCode: staff.storeCode || null,
          },
          performance: {
            totalSales,
            b2bSales,
            walkInSales,
            phoneCallSales,
            thisMonthSales,
            monthlyTarget,
            achievementPct,
            ordersCount: eligibleOrders.length,
            customersCount: new Set(eligibleOrders.map((o) => o.userId)).size,
            eligibleProfit,
            incentiveEarned,
            incentiveApproved,
            incentivePaid,
            pendingIncentive,
          },
          incentives: incentives.map((inc) => ({
            ...inc,
            order: {
              id: inc.order.id,
              orderNumber: inc.order.orderNumber,
              totalAmount: inc.order.totalAmount,
              salesChannel: inc.order.salesChannel,
              status: inc.order.status,
              createdAt: inc.order.createdAt,
              items: inc.order.items.map((it) => {
                const purchase = it.purchasePriceSnapshot ?? it.product?.purchasePrice ?? 0;
                return {
                  id: it.id,
                  productName: it.product?.name || "Product",
                  quantity: it.quantity,
                  originalUnitPrice: it.originalUnitPrice ?? it.price,
                  discountPct: it.discountPct ?? 0,
                  soldPrice: it.price,
                  purchasePriceSnapshot: purchase,
                  minSellingPriceSnapshot: it.minSellingPriceSnapshot ?? null,
                  lineNetProfit:
                    typeof it.lineNetProfit === "number"
                      ? round2(it.lineNetProfit)
                      : round2((it.price - purchase) * it.quantity),
                  approvedByAdminId: it.approvedByAdminId ?? null,
                };
              }),
            },
          })),
          assignedInquiries,
          discountApprovals,
        },
      },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (error instanceof Error ? error.message : String(error)) ||
          "Failed to load executive dashboard.",
      },
      { status: 500, headers },
    );
  }
}
