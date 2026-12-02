import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { resolveStoreRecord } from "@/lib/inventoryEngine";
import {
  aggregateStoreAnalytics,
  fetchScopedStoreOrders,
} from "@/lib/storeAnalytics";

export const dynamic = "force-dynamic";

/**
 * GET /api/store/reports
 * Real database sales, product-wise, salesman-wise, payment breakdown,
 * return/cancellation, and inventory alert reports scoped strictly to assigned store.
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

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden: insufficient role for store reports" },
        { status: 403 },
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
        { success: false, error: "Forbidden: cross-store reports access denied" },
        { status: 403 },
      );
    }

    const [orders, inventoryRows] = await Promise.all([
      fetchScopedStoreOrders(storeRecord),
      db.storeInventory.findMany({
        where: { storeId: storeRecord.id },
        include: {
          product: { select: { id: true, name: true, sku: true, price: true } },
        },
      }),
    ]);

    const analytics = aggregateStoreAnalytics(orders);

    const inventoryAlerts = inventoryRows
      .filter(
        (r) =>
          Math.max(0, r.quantity - r.reservedQuantity) <=
          (r.reorderLevel || r.lowStockThreshold || 10),
      )
      .map((r) => {
        const avail = Math.max(0, r.quantity - r.reservedQuantity);
        return {
          productId: r.productId,
          sku: r.product?.sku || "",
          name: r.product?.name || "Product",
          currentStock: avail,
          threshold: r.reorderLevel || r.lowStockThreshold || 10,
          status: avail <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
        };
      })
      .sort((a, b) => a.currentStock - b.currentStock);

    const completedCount = analytics.paidOrders.length;
    const totalAttempts = completedCount + analytics.pendingOrders.length;
    const conversionPct =
      totalAttempts > 0
        ? `${Math.round((completedCount / totalAttempts) * 100)}%`
        : "0%";

    return NextResponse.json({
      success: true,
      store: storeRecord.code,
      storeName: storeRecord.name,
      data: {
        summary: {
          dailySales: analytics.todaySales,
          weeklySales: analytics.weeklySales,
          monthlySales: analytics.monthlySales,
          totalRevenue: analytics.totalRevenue,
          totalOrders: analytics.paidOrders.length,
          dailyOrders: analytics.todayOrders.length,
          weeklyOrders: analytics.weeklyOrders.length,
          monthlyOrders: analytics.monthlyOrders.length,
          avgOrderValue: analytics.avgOrderValue,
          returnCount: analytics.returnedOrCancelled.length,
          refundAmount: analytics.refundAmount,
          totalInventoryUnits: inventoryRows.reduce(
            (s, r) => s + Math.max(0, r.quantity - r.reservedQuantity),
            0,
          ),
          totalInventoryValue: inventoryRows.reduce(
            (s, r) =>
              s +
              Math.max(0, r.quantity - r.reservedQuantity) *
                Number(r.product?.price || 0),
            0,
          ),
        },
        paymentBreakdown: analytics.paymentBreakdown,
        topProducts: analytics.topProducts,
        salesmanStats: analytics.salesmanStats,
        inventoryAlerts,
        performanceMetric: {
          conversionRate: conversionPct,
          pendingQueue: analytics.pendingOrders.length,
        },
      },
    });
  } catch (error) {
    console.error("GET /api/store/reports failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store reports" },
      { status: 500 },
    );
  }
}
