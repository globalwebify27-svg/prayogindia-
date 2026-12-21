import {
  IncentiveRuleType,
  IncentiveStatus,
  OrderStatus,
  Prisma,
  SalesChannel,
  StaffRole,
} from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";

export const DEFAULT_COST_RATIO = 0; // No fake cost ratio fallback
export const DEFAULT_INCENTIVE_PCT = 0; // No hardcoded incentive % when no rule matches

export function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export interface OrderCostItemInput {
  quantity: number;
  price: number;
  purchasePriceSnapshot?: number | null;
  purchasePrice?: number | null;
  productId?: string;
  categoryId?: string;
  salesmanIncentivePct?: number | null;
}

export interface OrderProfitResult {
  sellingPrice: number;
  purchaseCost: number;
  shippingCost: number;
  additionalExpenses: number;
  grossProfit: number;
  netProfit: number;
  profitMarginPct: number;
  isNegativeProfit: boolean;
  incentiveAmount: number;
}

/**
 * Computes line-item purchase cost using the historical purchasePriceSnapshot
 * captured at sale time, falling back to Product.purchasePrice only if snapshot is absent.
 * Never fabricates a synthetic 65% cost ratio.
 */
export function calculateItemPurchaseCost(item: OrderCostItemInput): number {
  const qty = Math.max(1, item.quantity || 1);
  const unitCost =
    typeof item.purchasePriceSnapshot === "number" && item.purchasePriceSnapshot >= 0
      ? item.purchasePriceSnapshot
      : typeof item.purchasePrice === "number" && item.purchasePrice >= 0
        ? item.purchasePrice
        : 0;
  return round2(unitCost * qty);
}

/**
 * Single source of truth for order-level profit and profit-based incentive calculation.
 * Net Profit = Selling Price - Purchase Cost - Shipping Cost - Additional Charges.
 * Preserves zero and negative profit values accurately; never clamps netProfit to 0.
 */
export function calculateOrderProfitAndIncentive(params: {
  items: OrderCostItemInput[];
  subtotal: number;
  totalAmount: number;
  shippingCost?: number | null;
  additionalCharges?: number | null;
  refundAmount?: number | null;
  incentivePct?: number;
  fixedIncentiveAmount?: number | null;
}): OrderProfitResult {
  const refund = Math.max(0, Number(params.refundAmount || 0));
  const sellingPrice = round2(Math.max(0, (params.totalAmount || 0) - refund));
  const purchaseCost =
    params.items.length > 0
      ? round2(params.items.reduce((sum, item) => sum + calculateItemPurchaseCost(item), 0))
      : 0;

  const shippingCost = round2(Math.max(0, params.shippingCost || 0));
  const additionalExpenses = round2(Math.max(0, params.additionalCharges || 0));
  const grossProfit = round2(sellingPrice - purchaseCost);
  const netProfit = round2(sellingPrice - purchaseCost - shippingCost - additionalExpenses);
  const profitMarginPct =
    sellingPrice > 0 ? round2((netProfit / sellingPrice) * 100) : 0;
  const isNegativeProfit = netProfit < 0;

  let incentiveAmount = 0;
  if (netProfit > 0) {
    if (typeof params.fixedIncentiveAmount === "number" && params.fixedIncentiveAmount > 0) {
      incentiveAmount = round2(params.fixedIncentiveAmount);
    } else {
      const pct = Math.max(0, params.incentivePct ?? DEFAULT_INCENTIVE_PCT);
      incentiveAmount = round2(netProfit * (pct / 100));
    }
  }

  return {
    sellingPrice,
    purchaseCost,
    shippingCost,
    additionalExpenses,
    grossProfit,
    netProfit,
    profitMarginPct,
    isNegativeProfit,
    incentiveAmount,
  };
}

/**
 * Computes unit-level profit and salesman incentive for a single product.
 */
export function calculateProductUnitEconomics(params: {
  sellingPrice: number;
  purchasePrice: number | null;
  incentivePct?: number;
}) {
  const hasCost =
    typeof params.purchasePrice === "number" && params.purchasePrice >= 0;
  const cost = hasCost ? (params.purchasePrice as number) : 0;
  const profit = round2((params.sellingPrice || 0) - cost);
  const marginPct =
    params.sellingPrice > 0 && hasCost
      ? round2((profit / params.sellingPrice) * 100)
      : 0;
  const pct = Math.max(0, params.incentivePct ?? DEFAULT_INCENTIVE_PCT);
  const incentive = hasCost && profit > 0 ? round2((profit * pct) / 100) : 0;

  return {
    hasCost,
    purchasePrice: cost,
    profit,
    marginPct,
    incentive,
    netProfitAfterIncentive: round2(profit - incentive),
  };
}

interface SlabTier {
  minSales: number;
  maxSales?: number | null;
  pct: number;
}

const RULE_SPECIFICITY_RANK: Record<IncentiveRuleType, number> = {
  PRODUCT_WISE: 1,
  CATEGORY_WISE: 2,
  ROLE_WISE: 3,
  SLAB_TIERED: 4,
  FIXED_AMOUNT: 5,
  PERCENTAGE: 6,
};

const NON_ELIGIBLE_ORDER_STATUSES = new Set<OrderStatus>([
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.REFUNDED,
  OrderStatus.PAYMENT_FAILED,
]);

/**
 * Evaluates which single active IncentiveRule applies using deterministic priority
 * (priority ASC, then specificity: Product > Category > Role > Slab > Fixed > Percentage).
 */
export function resolveIncentiveForExecutiveOrder(params: {
  rules: Array<{
    id: string;
    name: string;
    ruleType: IncentiveRuleType;
    percentage: number | null;
    fixedAmount: number | null;
    targetRole: StaffRole | null;
    staffUserId: string | null;
    categoryId: string | null;
    productId: string | null;
    slabConfig: Prisma.JsonValue | null;
    priority: number;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    isActive: boolean;
  }>;
  orderDate: Date;
  netProfit: number;
  splitPct: number;
  staffUserId: string;
  staffRole: StaffRole;
  executiveMonthlySales: number;
  items: OrderCostItemInput[];
}): {
  ruleId: string | null;
  ruleSnapshot: Prisma.InputJsonValue;
  basisProfit: number;
  incentivePct: number;
  incentiveAmount: number;
} {
  const splitRatio = Math.max(0, Math.min(100, params.splitPct)) / 100;
  const basisProfit = round2(params.netProfit * splitRatio);

  if (basisProfit <= 0) {
    return {
      ruleId: null,
      ruleSnapshot: { reason: "Non-positive net profit" },
      basisProfit,
      incentivePct: 0,
      incentiveAmount: 0,
    };
  }

  const productIds = new Set(params.items.map((i) => i.productId).filter(Boolean));
  const categoryIds = new Set(params.items.map((i) => i.categoryId).filter(Boolean));

  const eligibleRules = params.rules
    .filter((r) => {
      if (!r.isActive) return false;
      if (r.effectiveFrom > params.orderDate) return false;
      if (r.effectiveTo && r.effectiveTo < params.orderDate) return false;
      if (r.staffUserId && r.staffUserId !== params.staffUserId) return false;
      if (r.targetRole && r.targetRole !== params.staffRole) return false;
      if (r.productId && !productIds.has(r.productId)) return false;
      if (r.categoryId && !categoryIds.has(r.categoryId)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (
        (RULE_SPECIFICITY_RANK[a.ruleType] ?? 99) -
        (RULE_SPECIFICITY_RANK[b.ruleType] ?? 99)
      );
    });

  const matched = eligibleRules[0];
  if (!matched) {
    return {
      ruleId: null,
      ruleSnapshot: { reason: "No matching active rule" },
      basisProfit,
      incentivePct: 0,
      incentiveAmount: 0,
    };
  }

  let pct = matched.percentage ?? 0;
  let amount = 0;

  if (matched.ruleType === IncentiveRuleType.FIXED_AMOUNT) {
    const flat = matched.fixedAmount ?? 0;
    amount = round2(flat * splitRatio);
    pct = basisProfit > 0 ? round2((amount / basisProfit) * 100) : 0;
  } else if (matched.ruleType === IncentiveRuleType.SLAB_TIERED) {
    const slabs = Array.isArray(matched.slabConfig)
      ? (matched.slabConfig as unknown as SlabTier[])
      : [];
    const tier = slabs.find(
      (s) =>
        params.executiveMonthlySales >= (s.minSales || 0) &&
        (s.maxSales === null ||
          s.maxSales === undefined ||
          params.executiveMonthlySales <= s.maxSales),
    );
    pct = tier?.pct ?? matched.percentage ?? 0;
    amount = round2(basisProfit * (pct / 100));
  } else {
    amount = round2(basisProfit * (pct / 100));
  }

  return {
    ruleId: matched.id,
    ruleSnapshot: {
      id: matched.id,
      name: matched.name,
      ruleType: matched.ruleType,
      percentage: pct,
      fixedAmount: matched.fixedAmount,
      priority: matched.priority,
      splitPct: params.splitPct,
    },
    basisProfit,
    incentivePct: round2(pct),
    incentiveAmount: amount,
  };
}

/**
 * Transaction-safe profit snapshot & incentive generator/reverser for an Order.
 */
export async function syncOrderProfitAndIncentives(orderId: string): Promise<void> {
  if (!isDatabaseAvailable()) return;

  await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                categoryId: true,
                purchasePrice: true,
                salesmanIncentivePct: true,
              },
            },
          },
        },
        salesExecutive: {
          select: { id: true, role: true },
        },
        executiveSplits: {
          include: {
            staffUser: { select: { id: true, role: true } },
          },
        },
      },
    });

    if (!order) return;

    const costItems: OrderCostItemInput[] = order.items.map((it) => ({
      quantity: it.quantity,
      price: it.price,
      purchasePriceSnapshot: it.purchasePriceSnapshot,
      purchasePrice: it.product?.purchasePrice ?? null,
      productId: it.productId,
      categoryId: it.product?.categoryId,
      salesmanIncentivePct: it.product?.salesmanIncentivePct ?? 0,
    }));

    const profitResult = calculateOrderProfitAndIncentive({
      items: costItems,
      subtotal: order.subtotal,
      totalAmount: order.totalAmount,
      shippingCost: order.shippingCost,
      additionalCharges: order.additionalCharges,
      refundAmount: order.refundAmount,
    });

    await tx.orderProfitDetail.upsert({
      where: { orderId: order.id },
      create: {
        orderId: order.id,
        sellingPrice: profitResult.sellingPrice,
        purchaseCost: profitResult.purchaseCost,
        shippingCost: profitResult.shippingCost,
        additionalCharges: profitResult.additionalExpenses,
        grossProfit: profitResult.grossProfit,
        netProfit: profitResult.netProfit,
        profitMarginPct: profitResult.profitMarginPct,
        isNegativeProfit: profitResult.isNegativeProfit,
      },
      update: {
        sellingPrice: profitResult.sellingPrice,
        purchaseCost: profitResult.purchaseCost,
        shippingCost: profitResult.shippingCost,
        additionalCharges: profitResult.additionalExpenses,
        grossProfit: profitResult.grossProfit,
        netProfit: profitResult.netProfit,
        profitMarginPct: profitResult.profitMarginPct,
        isNegativeProfit: profitResult.isNegativeProfit,
      },
    });

    // Reverse any pending/approved incentives if order is cancelled/returned/refunded
    if (NON_ELIGIBLE_ORDER_STATUSES.has(order.status)) {
      await tx.executiveIncentive.updateMany({
        where: {
          orderId: order.id,
          status: { in: [IncentiveStatus.PENDING, IncentiveStatus.APPROVED] },
        },
        data: {
          status: IncentiveStatus.REVERSED,
          reversedAt: new Date(),
          reversedReason: `Order status changed to ${order.status}`,
        },
      });
      return;
    }

    // Direct Website & Mobile App orders NEVER share profit with executives
    const isExecutiveEligibleChannel =
      order.salesChannel === SalesChannel.B2B ||
      order.salesChannel === SalesChannel.WALK_IN ||
      order.customerType === "B2B" ||
      order.customerType === "WALK_IN";

    if (order.incentiveEligible !== isExecutiveEligibleChannel) {
      await tx.order.update({
        where: { id: order.id },
        data: { incentiveEligible: isExecutiveEligibleChannel },
      });
    }

    if (!isExecutiveEligibleChannel) {
      await tx.executiveIncentive.updateMany({
        where: {
          orderId: order.id,
          status: { in: [IncentiveStatus.PENDING, IncentiveStatus.APPROVED] },
        },
        data: {
          status: IncentiveStatus.REVERSED,
          reversedAt: new Date(),
          reversedReason: "Direct Website/Mobile App order (no profit sharing)",
        },
      });
      return;
    }

    // Only generate/update incentives once order is paid or delivered
    const isCompleted =
      order.status === OrderStatus.DELIVERED || order.paymentStatus === "PAID";
    if (!isCompleted) return;

    const splits: Array<{ staffUserId: string; role: StaffRole; splitPct: number }> =
      order.executiveSplits.length > 0
        ? order.executiveSplits.map((s) => ({
            staffUserId: s.staffUserId,
            role: s.staffUser.role,
            splitPct: s.splitPct,
          }))
        : order.salesExecutive
          ? [
              {
                staffUserId: order.salesExecutive.id,
                role: order.salesExecutive.role,
                splitPct: 100,
              },
            ]
          : [];

    if (splits.length === 0) return;

    const activeRules = await tx.incentiveRule.findMany({
      where: { isActive: true },
    });

    const monthStart = new Date(
      order.createdAt.getFullYear(),
      order.createdAt.getMonth(),
      1,
    );

    for (const split of splits) {
      const existing = await tx.executiveIncentive.findUnique({
        where: {
          orderId_staffUserId: {
            orderId: order.id,
            staffUserId: split.staffUserId,
          },
        },
      });

      // Never mutate already Approved, Paid, or Reversed incentive records
      if (
        existing &&
        (existing.status === IncentiveStatus.APPROVED ||
          existing.status === IncentiveStatus.PAID ||
          existing.status === IncentiveStatus.REVERSED)
      ) {
        continue;
      }

      const monthlySalesAgg = await tx.order.aggregate({
        where: {
          salesExecutiveId: split.staffUserId,
          status: { notIn: Array.from(NON_ELIGIBLE_ORDER_STATUSES) },
          createdAt: { gte: monthStart },
        },
        _sum: { totalAmount: true },
      });

      const resolved = resolveIncentiveForExecutiveOrder({
        rules: activeRules,
        orderDate: order.createdAt,
        netProfit: profitResult.netProfit,
        splitPct: split.splitPct,
        staffUserId: split.staffUserId,
        staffRole: split.role,
        executiveMonthlySales: monthlySalesAgg._sum.totalAmount ?? 0,
        items: costItems,
      });

      if (resolved.incentiveAmount <= 0) continue;

      if (existing) {
        await tx.executiveIncentive.update({
          where: { id: existing.id },
          data: {
            ruleId: resolved.ruleId,
            ruleSnapshot: resolved.ruleSnapshot,
            basisProfit: resolved.basisProfit,
            incentivePct: resolved.incentivePct,
            incentiveAmount: resolved.incentiveAmount,
          },
        });
      } else {
        await tx.executiveIncentive.create({
          data: {
            orderId: order.id,
            staffUserId: split.staffUserId,
            ruleId: resolved.ruleId,
            ruleSnapshot: resolved.ruleSnapshot,
            basisProfit: resolved.basisProfit,
            incentivePct: resolved.incentivePct,
            incentiveAmount: resolved.incentiveAmount,
            status: IncentiveStatus.PENDING,
          },
        });
      }
    }
  });
}
