import { NextResponse } from "next/server";
import {
  IncentiveRuleType,
  IncentiveStatus,
  OrderStatus,
  Prisma,
  StaffRole,
} from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  calculateOrderProfitAndIncentive,
  round2,
  syncOrderProfitAndIncentives,
} from "@/lib/profitAndIncentive";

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
    const executiveId = searchParams.get("executiveId");
    const statusFilter = searchParams.get("status");
    const channelFilter = searchParams.get("channel");
    const storeIdFilter = searchParams.get("storeId");

    const orderWhere: Prisma.OrderWhereInput = {};
    if (startDate || endDate) {
      orderWhere.createdAt = {};
      if (startDate) orderWhere.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        orderWhere.createdAt.lte = end;
      }
    }
    if (executiveId && executiveId !== "ALL") {
      orderWhere.OR = [
        { salesExecutiveId: executiveId },
        { executiveSplits: { some: { staffUserId: executiveId } } },
      ];
    }
    if (channelFilter && channelFilter !== "ALL") {
      if (channelFilter === "EXECUTIVE_ELIGIBLE") {
        orderWhere.AND = [
          ...(Array.isArray(orderWhere.AND) ? orderWhere.AND : []),
          {
            OR: [
              { customerType: { in: ["B2B", "WALK_IN"] } },
              { salesExecutiveId: { not: null } },
              { executiveSplits: { some: {} } },
            ],
          },
        ];
      } else if (channelFilter === "B2B") {
        orderWhere.customerType = "B2B";
      } else if (channelFilter === "WALK_IN") {
        orderWhere.customerType = "WALK_IN";
      } else {
        orderWhere.customerType = { in: ["B2C", "REGISTERED", "GUEST"] };
      }
    }
    if (staff.role === "STORE_MANAGER" && staff.storeId) {
      orderWhere.storeId = staff.storeId;
    } else if (storeIdFilter && storeIdFilter !== "ALL") {
      orderWhere.storeId = storeIdFilter;
    }

    const [orders, staffMembers, rules, incentiveRecords] = await Promise.all([
      db.order.findMany({
        where: orderWhere,
        take: 200,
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
                  salesmanIncentivePct: true,
                },
              },
            },
          },
          user: { select: { id: true, name: true, email: true, customerType: true } },
          salesExecutive: {
            select: { id: true, name: true, role: true, storeId: true },
          },
          executiveSplits: {
            include: {
              staffUser: { select: { id: true, name: true, role: true } },
            },
          },
          profitDetail: true,
          incentiveRecords: {
            include: {
              staffUser: { select: { id: true, name: true, role: true } },
              payouts: { orderBy: { paidAt: "desc" } },
            },
          },
        },
      }),
      db.staffUser.findMany({
        where: {
          status: "ACTIVE",
          ...(staff.role === "STORE_MANAGER" && staff.storeId
            ? { storeId: staff.storeId }
            : storeIdFilter && storeIdFilter !== "ALL"
              ? { storeId: storeIdFilter }
              : {}),
        },
        select: {
          id: true,
          name: true,
          role: true,
          storeId: true,
          username: true,
          salesTarget: true,
          store: { select: { id: true, name: true, code: true } },
        },
      }),
      db.incentiveRule.findMany({
        orderBy: [{ isActive: "desc" }, { priority: "asc" }, { createdAt: "desc" }],
        include: {
          category: { select: { id: true, name: true } },
          product: { select: { id: true, name: true, sku: true } },
          staffUser: { select: { id: true, name: true, role: true } },
        },
      }),
      db.executiveIncentive.findMany({
        where: {
          ...(executiveId && executiveId !== "ALL"
            ? { staffUserId: executiveId }
            : {}),
          ...(statusFilter &&
          statusFilter !== "ALL" &&
          Object.values(IncentiveStatus).includes(statusFilter as IncentiveStatus)
            ? { status: statusFilter as IncentiveStatus }
            : {}),
          ...(startDate || endDate
            ? {
                createdAt: {
                  ...(startDate ? { gte: new Date(startDate) } : {}),
                  ...(endDate
                    ? {
                        lte: (() => {
                          const d = new Date(endDate);
                          d.setHours(23, 59, 59, 999);
                          return d;
                        })(),
                      }
                    : {}),
                },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              totalAmount: true,
              status: true,
              customerType: true,
              createdAt: true,
              user: { select: { name: true } },
            },
          },
          staffUser: {
            select: { id: true, name: true, role: true, storeId: true },
          },
          rule: { select: { id: true, name: true, ruleType: true } },
          payouts: { orderBy: { paidAt: "desc" } },
        },
      }),
    ]);

    const stores = await db.store.findMany({
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    });

    let totalRevenue = 0;
    let totalCost = 0;
    let totalShipping = 0;
    let totalProfit = 0;

    const attributedOrders = orders.map((order) => {
      const isCancelledOrRefunded = NON_ELIGIBLE_STATUSES.has(order.status);
      const calc = order.profitDetail
        ? {
            sellingPrice: order.profitDetail.sellingPrice,
            purchaseCost: order.profitDetail.purchaseCost,
            shippingCost: order.profitDetail.shippingCost,
            additionalExpenses: order.profitDetail.additionalCharges,
            grossProfit: order.profitDetail.grossProfit,
            netProfit: order.profitDetail.netProfit,
            profitMarginPct: order.profitDetail.profitMarginPct,
            isNegativeProfit: order.profitDetail.isNegativeProfit,
          }
        : calculateOrderProfitAndIncentive({
            items: order.items.map((item) => ({
              quantity: item.quantity,
              price: item.price,
              purchasePriceSnapshot: item.purchasePriceSnapshot,
              purchasePrice: item.product?.purchasePrice ?? null,
            })),
            subtotal: order.subtotal,
            totalAmount: order.totalAmount,
            shippingCost: order.shippingCost,
            additionalCharges: order.additionalCharges,
            refundAmount: order.refundAmount,
          });

      if (!isCancelledOrRefunded) {
        totalRevenue = round2(totalRevenue + calc.sellingPrice);
        totalCost = round2(totalCost + calc.purchaseCost);
        totalShipping = round2(totalShipping + calc.shippingCost);
        totalProfit = round2(totalProfit + calc.netProfit);
      }

      const assignedNames =
        order.executiveSplits.length > 0
          ? order.executiveSplits
              .map((s) => `${s.staffUser.name} (${s.splitPct}%)`)
              .join(", ")
          : order.salesExecutive?.name || "Unassigned";

      const totalOrderIncentive = order.incentiveRecords
        .filter((r) => r.status !== IncentiveStatus.REVERSED && r.status !== IncentiveStatus.REJECTED)
        .reduce((sum, r) => sum + r.incentiveAmount, 0);

      const totalOrderPaid = order.incentiveRecords.reduce(
        (sum, r) => sum + r.paidAmount,
        0,
      );

      const channel =
        order.customerType === "B2B"
          ? "B2B"
          : order.customerType === "WALK_IN"
            ? "WALK-IN"
            : "ONLINE";
      const isMobileApp =
        order.orderNumber.includes("APP") ||
        (order.paymentMethod || "").toLowerCase().includes("mobile");
      const channelLabel =
        channel === "B2B"
          ? "B2B"
          : channel === "WALK-IN"
            ? "Walk-in POS"
            : isMobileApp
              ? "Mobile App"
              : "Website";
      const hasExecutive =
        Boolean(order.salesExecutiveId) || order.executiveSplits.length > 0;
      const isDirectOnline = channel === "ONLINE" && !hasExecutive;

      return {
        id: order.id,
        orderNumber: order.orderNumber,
        date: order.createdAt.toISOString().split("T")[0],
        status: order.status,
        paymentStatus: order.paymentStatus,
        channel,
        channelLabel,
        isDirectOnline,
        salesExecutiveId: order.salesExecutiveId,
        executiveName: isDirectOnline
          ? `Direct (${channelLabel})`
          : assignedNames,
        executiveSplits: order.executiveSplits.map((s) => ({
          staffUserId: s.staffUserId,
          name: s.staffUser.name,
          splitPct: s.splitPct,
        })),
        clientName: order.user?.name || "Customer",
        sellingPrice: calc.sellingPrice,
        purchaseCost: calc.purchaseCost,
        shippingCost: calc.shippingCost,
        additionalExpenses: calc.additionalExpenses,
        grossProfit: calc.grossProfit,
        netProfit: calc.netProfit,
        profitMarginPct: calc.profitMarginPct,
        isNegativeProfit: calc.isNegativeProfit,
        incentiveAmount: round2(totalOrderIncentive),
        paidIncentive: round2(totalOrderPaid),
        category: order.items[0]?.product?.category?.name || "Uncategorized",
      };
    });

    const executiveStats = staffMembers.map((exec) => {
      const execOrders = attributedOrders.filter(
        (o) =>
          !NON_ELIGIBLE_STATUSES.has(o.status as OrderStatus) &&
          (o.salesExecutiveId === exec.id ||
            o.executiveSplits.some((s) => s.staffUserId === exec.id)),
      );
      const achievedSales = round2(
        execOrders.reduce((sum, o) => sum + o.sellingPrice, 0),
      );
      const execProfit = round2(
        execOrders.reduce((sum, o) => sum + o.netProfit, 0),
      );
      const execIncentives = incentiveRecords.filter(
        (r) => r.staffUserId === exec.id,
      );
      const activeIncentives = execIncentives.filter(
        (r) =>
          r.status !== IncentiveStatus.REJECTED &&
          r.status !== IncentiveStatus.REVERSED,
      );
      const earnedIncentive = round2(
        activeIncentives.reduce((sum, r) => sum + r.incentiveAmount, 0),
      );
      const paidIncentive = round2(
        activeIncentives.reduce((sum, r) => sum + r.paidAmount, 0),
      );
      const pendingIncentive = round2(Math.max(0, earnedIncentive - paidIncentive));

      return {
        id: exec.id,
        name: exec.name,
        role: exec.role,
        storeId: exec.storeId,
        storeName: exec.store?.name || "Central Hub",
        monthlyTarget: exec.salesTarget ?? 0,
        achievedSales,
        execProfit,
        earnedIncentive,
        paidIncentive,
        pendingIncentive,
        ordersCount: execOrders.length,
        customersCount: new Set(execOrders.map((o) => o.clientName)).size,
        profitMarginPct:
          achievedSales > 0 ? round2((execProfit / achievedSales) * 100) : 0,
      };
    }).sort((a, b) => {
      if (b.execProfit !== a.execProfit) return b.execProfit - a.execProfit;
      return b.achievedSales - a.achievedSales;
    });

    const activeRecords = incentiveRecords.filter(
      (r) =>
        r.status !== IncentiveStatus.REJECTED &&
        r.status !== IncentiveStatus.REVERSED,
    );
    const totalEarnedIncentive = round2(
      activeRecords.reduce((sum, r) => sum + r.incentiveAmount, 0),
    );
    const totalPaidIncentive = round2(
      activeRecords.reduce((sum, r) => sum + r.paidAmount, 0),
    );
    const totalPendingIncentive = round2(
      Math.max(0, totalEarnedIncentive - totalPaidIncentive),
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            totalRevenue,
            totalCost,
            totalShipping,
            totalProfit,
            averageMarginPct:
              totalRevenue > 0 ? round2((totalProfit / totalRevenue) * 100) : 0,
            earnedIncentive: totalEarnedIncentive,
            paidIncentive: totalPaidIncentive,
            pendingIncentive: totalPendingIncentive,
          },
          executiveStats,
          orders: attributedOrders,
          rules,
          incentiveRecords,
          stores,
          isStoreLocked: staff.role === "STORE_MANAGER",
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
          "Failed to load incentive data.",
      },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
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
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const body = await request.json();
    const action = String(body?.action || "").toUpperCase();

    if (action === "SET_SALESMAN_RATE") {
      if (staff.role !== "SUPER_ADMIN" && staff.role !== "REGIONAL_MANAGER") {
        return NextResponse.json(
          { success: false, message: "Only Super Admin can update commission rates." },
          { status: 403, headers },
        );
      }

      const staffUserId = String(body.staffUserId || "").trim();
      const percentage = Number(body.percentage);
      if (!staffUserId || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
        return NextResponse.json(
          { success: false, message: "Enter a valid commission rate between 0% and 100%." },
          { status: 400, headers },
        );
      }

      const targetStaff = await db.staffUser.findUnique({
        where: { id: staffUserId },
        select: { id: true, name: true },
      });
      if (!targetStaff) {
        return NextResponse.json(
          { success: false, message: "Salesman not found." },
          { status: 404, headers },
        );
      }

      // Find existing direct salesman percentage rule so we update in place (no duplicate rules)
      const existing = await db.incentiveRule.findFirst({
        where: {
          staffUserId,
          ruleType: IncentiveRuleType.PERCENTAGE,
        },
        orderBy: { createdAt: "desc" },
      });

      const rule = existing
        ? await db.incentiveRule.update({
            where: { id: existing.id },
            data: {
              name: `${targetStaff.name} (${percentage}% of Net Profit)`,
              percentage: round2(percentage),
              isActive: true,
              priority: 1,
              effectiveFrom: new Date("2020-01-01T00:00:00.000Z"),
              effectiveTo: null,
            },
          })
        : await db.incentiveRule.create({
            data: {
              name: `${targetStaff.name} (${percentage}% of Net Profit)`,
              ruleType: IncentiveRuleType.PERCENTAGE,
              percentage: round2(percentage),
              staffUserId,
              priority: 1,
              effectiveFrom: new Date("2020-01-01T00:00:00.000Z"),
              effectiveTo: null,
              isActive: true,
              createdById: staff.id,
            },
          });

      // Automatically recalculate this salesman's assigned orders so payouts update immediately
      const linkedOrders = await db.order.findMany({
        where: {
          OR: [
            { salesExecutiveId: staffUserId },
            { executiveSplits: { some: { staffUserId } } },
          ],
          status: {
            notIn: [
              OrderStatus.CANCELLED,
              OrderStatus.RETURNED,
              OrderStatus.REFUNDED,
              OrderStatus.PAYMENT_FAILED,
            ],
          },
        },
        select: { id: true },
        take: 200,
      });

      for (const ord of linkedOrders) {
        await syncOrderProfitAndIncentives(ord.id).catch(() => {});
      }

      return NextResponse.json(
        {
          success: true,
          message: `Set ${targetStaff.name}'s rate to ${round2(percentage)}% of Net Profit.`,
          data: rule,
          recalculatedOrders: linkedOrders.length,
        },
        { headers },
      );
    }

    if (action === "CREATE_RULE") {
      if (staff.role !== "SUPER_ADMIN" && staff.role !== "REGIONAL_MANAGER") {
        return NextResponse.json(
          { success: false, message: "Only Admin can configure incentive rules." },
          { status: 403, headers },
        );
      }

      const ruleType = String(body.ruleType || "").toUpperCase() as IncentiveRuleType;
      if (!Object.values(IncentiveRuleType).includes(ruleType)) {
        return NextResponse.json(
          { success: false, message: "Invalid incentive ruleType." },
          { status: 400, headers },
        );
      }

      const rule = await db.incentiveRule.create({
        data: {
          name: String(body.name || `${ruleType} Rule`).trim(),
          ruleType,
          percentage:
            body.percentage !== undefined && body.percentage !== null && body.percentage !== ""
              ? Number(body.percentage)
              : null,
          fixedAmount:
            body.fixedAmount !== undefined && body.fixedAmount !== null && body.fixedAmount !== ""
              ? Number(body.fixedAmount)
              : null,
          targetRole: body.targetRole ? (String(body.targetRole) as StaffRole) : null,
          staffUserId: body.staffUserId || null,
          categoryId: body.categoryId || null,
          productId: body.productId || null,
          slabConfig: body.slabConfig || Prisma.JsonNull,
          priority: Number.isFinite(Number(body.priority)) ? Number(body.priority) : 10,
          effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : new Date(),
          effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null,
          isActive: body.isActive !== false,
          createdById: staff.id,
        },
      });

      return NextResponse.json({ success: true, data: rule }, { status: 201, headers });
    }

    if (action === "ASSIGN_EXECUTIVE") {
      const orderId = String(body.orderId || "");
      const splitsInput = Array.isArray(body.splits) ? body.splits : null;
      const singleExecId = body.staffUserId ? String(body.staffUserId) : null;

      if (!orderId || (!singleExecId && (!splitsInput || splitsInput.length === 0))) {
        return NextResponse.json(
          { success: false, message: "orderId and executive assignment required." },
          { status: 400, headers },
        );
      }

      const targetOrder = await db.order.findUnique({
        where: { id: orderId },
        select: { customerType: true },
      });
      if (!targetOrder) {
        return NextResponse.json(
          { success: false, message: "Order not found." },
          { status: 404, headers },
        );
      }
      if (
        targetOrder.customerType !== "B2B" &&
        targetOrder.customerType !== "WALK_IN"
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Direct Website and Mobile App orders do not participate in executive profit sharing.",
          },
          { status: 400, headers },
        );
      }

      const normalizedSplits: Array<{ staffUserId: string; splitPct: number }> =
        splitsInput && splitsInput.length > 0
          ? splitsInput.map((s: { staffUserId: string; splitPct: number }) => ({
              staffUserId: String(s.staffUserId),
              splitPct: Number(s.splitPct),
            }))
          : [{ staffUserId: singleExecId as string, splitPct: 100 }];

      const totalSplit = normalizedSplits.reduce((sum, s) => sum + s.splitPct, 0);
      if (Math.abs(totalSplit - 100) > 0.01) {
        return NextResponse.json(
          { success: false, message: "Executive split percentages must total 100%." },
          { status: 400, headers },
        );
      }

      await db.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: orderId },
          data: { salesExecutiveId: normalizedSplits[0].staffUserId },
        });
        await tx.executiveOrderAssignment.deleteMany({ where: { orderId } });
        await tx.executiveOrderAssignment.createMany({
          data: normalizedSplits.map((s) => ({
            orderId,
            staffUserId: s.staffUserId,
            splitPct: s.splitPct,
            assignedById: staff.id,
          })),
        });
      });

      await syncOrderProfitAndIncentives(orderId);
      return NextResponse.json(
        { success: true, message: "Executive assigned and incentives recalculated." },
        { headers },
      );
    }

    if (action === "APPROVE_INCENTIVE" || action === "REJECT_INCENTIVE") {
      const incentiveId = String(body.incentiveId || "");
      const existing = await db.executiveIncentive.findUnique({
        where: { id: incentiveId },
      });
      if (!existing) {
        return NextResponse.json(
          { success: false, message: "Incentive record not found." },
          { status: 404, headers },
        );
      }
      if (existing.status === IncentiveStatus.PAID) {
        return NextResponse.json(
          { success: false, message: "Paid incentives cannot be modified." },
          { status: 400, headers },
        );
      }

      const updated = await db.executiveIncentive.update({
        where: { id: incentiveId },
        data:
          action === "APPROVE_INCENTIVE"
            ? {
                status: IncentiveStatus.APPROVED,
                approvedById: staff.id,
                approvedAt: new Date(),
                rejectedReason: null,
              }
            : {
                status: IncentiveStatus.REJECTED,
                rejectedReason: String(body.reason || "Rejected by Admin"),
              },
      });
      return NextResponse.json({ success: true, data: updated }, { headers });
    }

    if (action === "RECORD_PAYOUT") {
      const incentiveId = String(body.incentiveId || "");
      const amount = round2(Number(body.amount || 0));
      if (!incentiveId || amount <= 0) {
        return NextResponse.json(
          { success: false, message: "Valid incentiveId and positive amount required." },
          { status: 400, headers },
        );
      }

      const result = await db.$transaction(async (tx) => {
        const inc = await tx.executiveIncentive.findUnique({
          where: { id: incentiveId },
        });
        if (!inc) throw new Error("Incentive record not found.");
        if (
          inc.status !== IncentiveStatus.APPROVED &&
          inc.status !== IncentiveStatus.PARTIALLY_PAID &&
          inc.status !== IncentiveStatus.PENDING
        ) {
          throw new Error(`Cannot pay incentive with status ${inc.status}.`);
        }

        const remaining = round2(inc.incentiveAmount - inc.paidAmount);
        if (amount > remaining + 0.01) {
          throw new Error(`Payout exceeds remaining balance (₹${remaining}).`);
        }

        const payout = await tx.incentivePayout.create({
          data: {
            incentiveId: inc.id,
            staffUserId: inc.staffUserId,
            amount,
            paymentMethod: String(body.paymentMethod || "BANK_TRANSFER"),
            referenceNumber: body.referenceNumber ? String(body.referenceNumber) : null,
            notes: body.notes ? String(body.notes) : null,
            paidById: staff.id,
            paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
          },
        });

        const newPaid = round2(inc.paidAmount + amount);
        const isFullyPaid = newPaid >= inc.incentiveAmount - 0.01;

        const updatedInc = await tx.executiveIncentive.update({
          where: { id: inc.id },
          data: {
            paidAmount: newPaid,
            status: isFullyPaid
              ? IncentiveStatus.PAID
              : IncentiveStatus.PARTIALLY_PAID,
            approvedById: inc.approvedById || staff.id,
            approvedAt: inc.approvedAt || new Date(),
          },
        });

        return { payout, incentive: updatedInc };
      });

      return NextResponse.json({ success: true, data: result }, { headers });
    }

    if (action === "RECORD_BULK_PAYOUT") {
      const staffUserId = String(body.staffUserId || "").trim();
      const totalAmount = round2(Number(body.amount || 0));
      if (!staffUserId || totalAmount <= 0) {
        return NextResponse.json(
          { success: false, message: "Valid staffUserId and positive amount required." },
          { status: 400, headers },
        );
      }

      const result = await db.$transaction(async (tx) => {
        const unpaid = await tx.executiveIncentive.findMany({
          where: {
            staffUserId,
            status: {
              in: [
                IncentiveStatus.PENDING,
                IncentiveStatus.APPROVED,
                IncentiveStatus.PARTIALLY_PAID,
              ],
            },
          },
          orderBy: { createdAt: "asc" },
        });

        const totalRemaining = round2(
          unpaid.reduce(
            (sum, r) => sum + Math.max(0, r.incentiveAmount - r.paidAmount),
            0,
          ),
        );
        if (unpaid.length === 0 || totalRemaining <= 0) {
          throw new Error("No pending incentive balance found for this salesman.");
        }
        if (totalAmount > totalRemaining + 0.01) {
          throw new Error(
            `Payout exceeds total pending balance (₹${totalRemaining.toFixed(2)}).`,
          );
        }

        let remainingToAllocate = totalAmount;
        let settledCount = 0;

        for (const inc of unpaid) {
          if (remainingToAllocate <= 0.005) break;
          const incRemaining = round2(inc.incentiveAmount - inc.paidAmount);
          if (incRemaining <= 0) continue;

          const alloc = round2(Math.min(remainingToAllocate, incRemaining));
          await tx.incentivePayout.create({
            data: {
              incentiveId: inc.id,
              staffUserId: inc.staffUserId,
              amount: alloc,
              paymentMethod: String(body.paymentMethod || "BANK_TRANSFER"),
              referenceNumber: body.referenceNumber ? String(body.referenceNumber) : null,
              notes: body.notes ? String(body.notes) : "Bulk salesman payout",
              paidById: staff.id,
              paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
            },
          });

          const newPaid = round2(inc.paidAmount + alloc);
          const isFullyPaid = newPaid >= inc.incentiveAmount - 0.01;
          await tx.executiveIncentive.update({
            where: { id: inc.id },
            data: {
              paidAmount: isFullyPaid ? inc.incentiveAmount : newPaid,
              status: isFullyPaid
                ? IncentiveStatus.PAID
                : IncentiveStatus.PARTIALLY_PAID,
              approvedById: inc.approvedById || staff.id,
              approvedAt: inc.approvedAt || new Date(),
            },
          });

          remainingToAllocate = round2(remainingToAllocate - alloc);
          settledCount += 1;
        }

        return { settledCount, totalPaid: totalAmount };
      });

      return NextResponse.json(
        {
          success: true,
          message: `Paid ₹${result.totalPaid.toFixed(2)} across ${result.settledCount} order(s).`,
          data: result,
        },
        { headers },
      );
    }

    if (action === "RECALCULATE_ORDER") {
      const orderId = String(body.orderId || "");
      if (!orderId) {
        return NextResponse.json(
          { success: false, message: "orderId required." },
          { status: 400, headers },
        );
      }
      await syncOrderProfitAndIncentives(orderId);
      return NextResponse.json(
        { success: true, message: "Order profit & incentives recalculated." },
        { headers },
      );
    }

    return NextResponse.json(
      { success: false, message: "Unsupported action." },
      { status: 400, headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (error instanceof Error ? error.message : String(error)) ||
          "Operation failed.",
      },
      { status: 400, headers },
    );
  }
}

export async function PATCH(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (!staff || (staff.role !== "SUPER_ADMIN" && staff.role !== "REGIONAL_MANAGER")) {
    return NextResponse.json(
      { success: false, message: "Forbidden." },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const id = String(body?.id || "");
    if (!id) {
      return NextResponse.json(
        { success: false, message: "Rule id required." },
        { status: 400, headers },
      );
    }

    const updated = await db.incentiveRule.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name) } : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
        ...(body.priority !== undefined ? { priority: Number(body.priority) } : {}),
        ...(body.percentage !== undefined
          ? { percentage: body.percentage === null ? null : Number(body.percentage) }
          : {}),
        ...(body.fixedAmount !== undefined
          ? { fixedAmount: body.fixedAmount === null ? null : Number(body.fixedAmount) }
          : {}),
        ...(body.slabConfig !== undefined ? { slabConfig: body.slabConfig } : {}),
        ...(body.effectiveFrom !== undefined
          ? { effectiveFrom: new Date(body.effectiveFrom) }
          : {}),
        ...(body.effectiveTo !== undefined
          ? { effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null }
          : {}),
      },
    });

    return NextResponse.json({ success: true, data: updated }, { headers });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (error instanceof Error ? error.message : String(error)) || "Failed to update rule.",
      },
      { status: 400, headers },
    );
  }
}

export async function DELETE(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (!staff || staff.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { success: false, message: "Forbidden." },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json(
      { success: false, message: "Rule id required." },
      { status: 400, headers },
    );
  }

  try {
    const usedCount = await db.executiveIncentive.count({
      where: { ruleId: id },
    });
    if (usedCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This rule is linked to existing incentive payouts. Deactivate it instead of deleting.",
        },
        { status: 409, headers },
      );
    }

    await db.incentiveRule.delete({ where: { id } });
    return NextResponse.json(
      { success: true, message: "Incentive rule deleted." },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          "Failed to delete rule.",
      },
      { status: 500, headers },
    );
  }
}
