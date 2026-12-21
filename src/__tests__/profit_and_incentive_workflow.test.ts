import { describe, expect, it } from "vitest";
import { IncentiveRuleType, StaffRole } from "@prisma/client";
import {
  calculateItemPurchaseCost,
  calculateOrderProfitAndIncentive,
  resolveIncentiveForExecutiveOrder,
} from "@/lib/profitAndIncentive";

describe("Unified Profit & Executive Incentive Workflow", () => {
  it("calculates net profit and margin using historical purchasePriceSnapshot", () => {
    const res = calculateOrderProfitAndIncentive({
      items: [
        {
          quantity: 2,
          price: 50000,
          purchasePriceSnapshot: 35000,
          purchasePrice: 40000, // updated later, must NOT overwrite snapshot
        },
      ],
      subtotal: 100000,
      totalAmount: 100000,
      shippingCost: 5000,
      additionalCharges: 0,
      incentivePct: 7,
    });

    expect(res.purchaseCost).toBe(70000);
    expect(res.grossProfit).toBe(30000);
    expect(res.netProfit).toBe(25000);
    expect(res.profitMarginPct).toBe(25);
    expect(res.incentiveAmount).toBe(1750);
    expect(res.isNegativeProfit).toBe(false);
  });

  it("preserves negative and zero profit without clamping netProfit to 0, while yielding 0 incentive", () => {
    const lossOrder = calculateOrderProfitAndIncentive({
      items: [{ quantity: 1, price: 200, purchasePriceSnapshot: 250 }],
      subtotal: 200,
      totalAmount: 200,
      shippingCost: 20,
      incentivePct: 7,
    });

    expect(lossOrder.netProfit).toBe(-70);
    expect(lossOrder.isNegativeProfit).toBe(true);
    expect(lossOrder.incentiveAmount).toBe(0);

    const zeroOrder = calculateOrderProfitAndIncentive({
      items: [{ quantity: 1, price: 250, purchasePriceSnapshot: 250 }],
      subtotal: 250,
      totalAmount: 250,
      shippingCost: 0,
      incentivePct: 7,
    });

    expect(zeroOrder.netProfit).toBe(0);
    expect(zeroOrder.isNegativeProfit).toBe(false);
    expect(zeroOrder.incentiveAmount).toBe(0);
  });

  it("handles partial and full refunds accurately", () => {
    const partialRefund = calculateOrderProfitAndIncentive({
      items: [{ quantity: 1, price: 1000, purchasePriceSnapshot: 600 }],
      subtotal: 1000,
      totalAmount: 1000,
      refundAmount: 200,
      incentivePct: 10,
    });
    expect(partialRefund.sellingPrice).toBe(800);
    expect(partialRefund.netProfit).toBe(200);
    expect(partialRefund.incentiveAmount).toBe(20);

    const fullRefund = calculateOrderProfitAndIncentive({
      items: [{ quantity: 1, price: 1000, purchasePriceSnapshot: 600 }],
      subtotal: 1000,
      totalAmount: 1000,
      refundAmount: 1000,
      incentivePct: 10,
    });
    expect(fullRefund.sellingPrice).toBe(0);
    expect(fullRefund.netProfit).toBe(-600);
    expect(fullRefund.incentiveAmount).toBe(0);
  });

  it("does not fabricate a 65% cost ratio when purchasePrice is missing", () => {
    expect(calculateItemPurchaseCost({ quantity: 2, price: 500, purchasePrice: null })).toBe(0);
  });

  it("applies highest-priority rule without stacking multiple percentages", () => {
    const now = new Date();
    const rules = [
      {
        id: "r-role",
        name: "Sales Exec 7%",
        ruleType: IncentiveRuleType.ROLE_WISE,
        percentage: 7,
        fixedAmount: null,
        targetRole: StaffRole.SALES_EXECUTIVE,
        staffUserId: null,
        categoryId: null,
        productId: null,
        slabConfig: null,
        priority: 10,
        effectiveFrom: new Date(now.getTime() - 86400000),
        effectiveTo: null,
        isActive: true,
      },
      {
        id: "r-cat",
        name: "Drone Category 5%",
        ruleType: IncentiveRuleType.CATEGORY_WISE,
        percentage: 5,
        fixedAmount: null,
        targetRole: null,
        staffUserId: null,
        categoryId: "cat-drone",
        productId: null,
        slabConfig: null,
        priority: 5,
        effectiveFrom: new Date(now.getTime() - 86400000),
        effectiveTo: null,
        isActive: true,
      },
    ];

    const resolved = resolveIncentiveForExecutiveOrder({
      rules,
      orderDate: now,
      netProfit: 1000,
      splitPct: 100,
      staffUserId: "exec-1",
      staffRole: StaffRole.SALES_EXECUTIVE,
      executiveMonthlySales: 40000,
      items: [{ quantity: 1, price: 2000, productId: "p-1", categoryId: "cat-drone" }],
    });

    // Priority 5 (Drone 5%) wins alone — never 5% + 7% = 12%
    expect(resolved.ruleId).toBe("r-cat");
    expect(resolved.incentivePct).toBe(5);
    expect(resolved.incentiveAmount).toBe(50);
  });

  it("supports multi-executive split allocation (70% / 30%) and slab-tiered rules", () => {
    const now = new Date();
    const slabRules = [
      {
        id: "r-slab",
        name: "Monthly Sales Slab",
        ruleType: IncentiveRuleType.SLAB_TIERED,
        percentage: null,
        fixedAmount: null,
        targetRole: null,
        staffUserId: null,
        categoryId: null,
        productId: null,
        slabConfig: [
          { minSales: 0, maxSales: 50000, pct: 2 },
          { minSales: 50001, maxSales: 100000, pct: 3 },
          { minSales: 100001, maxSales: null, pct: 5 },
        ],
        priority: 10,
        effectiveFrom: new Date(now.getTime() - 86400000),
        effectiveTo: null,
        isActive: true,
      },
    ];

    const execA = resolveIncentiveForExecutiveOrder({
      rules: slabRules,
      orderDate: now,
      netProfit: 20000, // 5% slab = ₹1,000 total pool
      splitPct: 70,
      staffUserId: "exec-a",
      staffRole: StaffRole.SALES_EXECUTIVE,
      executiveMonthlySales: 150000, // > 1,00,000 -> 5%
      items: [{ quantity: 1, price: 50000, productId: "p-1" }],
    });

    const execB = resolveIncentiveForExecutiveOrder({
      rules: slabRules,
      orderDate: now,
      netProfit: 20000,
      splitPct: 30,
      staffUserId: "exec-b",
      staffRole: StaffRole.SALES_EXECUTIVE,
      executiveMonthlySales: 150000,
      items: [{ quantity: 1, price: 50000, productId: "p-1" }],
    });

    expect(execA.incentiveAmount).toBe(700);
    expect(execB.incentiveAmount).toBe(300);
  });
});
