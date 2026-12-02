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
 * GET /api/store/dashboard
 * 100% real database-backed store manager dashboard KPIs scoped strictly to assigned store.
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
        { success: false, error: "Forbidden: Store dashboard requires Manager or Admin role" },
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
        { success: false, error: "No physical store assigned" },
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
        { success: false, error: "Forbidden: cross-store dashboard access denied" },
        { status: 403 },
      );
    }

    const [
      orders,
      inventoryRows,
      transfersCount,
      devices,
      recentTxns,
      branchStaff,
    ] = await Promise.all([
      fetchScopedStoreOrders(storeRecord),
      db.storeInventory.findMany({
        where: { storeId: storeRecord.id },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              price: true,
            },
          },
        },
      }),
      db.stockTransfer.count({
        where: {
          OR: [
            { destinationStoreId: storeRecord.id, status: { in: ["REQUESTED", "APPROVED", "IN_TRANSIT"] } },
            { sourceStoreId: storeRecord.id, status: { in: ["REQUESTED", "APPROVED", "IN_TRANSIT"] } },
          ],
        },
      }),
      db.device.findMany({
        where: { storeId: storeRecord.id },
        select: { id: true, deviceName: true, deviceCode: true, status: true, lastLogin: true },
      }),
      db.inventoryTransaction.findMany({
        where: { storeId: storeRecord.id },
        include: { product: { select: { name: true, sku: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      db.staffUser.findMany({
        where: { storeId: storeRecord.id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
        },
      }),
    ]);

    const analytics = aggregateStoreAnalytics(orders);

    const totalStock = inventoryRows.reduce(
      (sum, r) => sum + Math.max(0, r.quantity - r.reservedQuantity),
      0,
    );
    const lowStockItems = inventoryRows.filter((r) => {
      const avail = Math.max(0, r.quantity - r.reservedQuantity);
      return avail <= (r.reorderLevel || r.lowStockThreshold || 10);
    });
    const outOfStockCount = inventoryRows.filter(
      (r) => Math.max(0, r.quantity - r.reservedQuantity) <= 0,
    ).length;
    const totalSkus = inventoryRows.length;
    const inStockSkus = totalSkus - outOfStockCount;
    const inventoryHealthScore =
      totalSkus > 0 ? Math.round((inStockSkus / totalSkus) * 100) : 0;

    const paymentMap = Object.fromEntries(
      analytics.paymentBreakdown.map((pm) => [pm.method, pm.amount]),
    );
    const paymentsTotal =
      (paymentMap.CASH || 0) +
      (paymentMap.UPI || 0) +
      (paymentMap.CARD || 0) +
      (paymentMap.BANK_TRANSFER || 0) +
      (paymentMap.SPLIT || 0);

    // Enrich staff leaderboard with all salesmen registered at this store
    const salesByStaffMap = new Map(
      analytics.salesmanStats.map((s) => [s.staffId, s]),
    );
    const staffRosterLeaderboard = branchStaff
      .filter((s) => ["STORE_MANAGER", "POS_CASHIER", "KIOSK_USER"].includes(s.role))
      .map((member) => {
        const stats = salesByStaffMap.get(member.id);
        return {
          staffId: member.id,
          name: member.name,
          role: member.role,
          status: member.status,
          ordersCount: stats?.ordersCount || 0,
          achieved: stats?.revenue || 0,
        };
      })
      .sort((a, b) => b.achieved - a.achieved);

    const recentActivities = recentTxns.map((tx) => ({
      id: tx.id,
      type: tx.transactionType,
      title: `${tx.transactionType.replace(/_/g, " ")} • ${tx.product?.name || "SKU"}`,
      detail: `${tx.quantityChange > 0 ? "+" : ""}${tx.quantityChange} units (${tx.quantityBefore} -> ${tx.quantityAfter})`,
      reference: tx.referenceId || undefined,
      notes: tx.notes || undefined,
      createdAt: tx.createdAt,
    }));

    return NextResponse.json({
      success: true,
      store: storeRecord.code,
      storeName: storeRecord.name,
      storeStatus: storeRecord.status,
      data: {
        kpis: {
          todaySales: analytics.todaySales,
          todayGrowth: analytics.todayGrowth,
          weeklySales: analytics.weeklySales,
          monthlySales: analytics.monthlySales,
          totalRevenue: analytics.totalRevenue,
          totalOrders: analytics.paidOrders.length,
          todayOrdersCount: analytics.todayOrders.length,
          avgOrderValue: analytics.avgOrderValue,
          pendingOrders: analytics.pendingOrders.length,
          pendingOrdersCount: analytics.pendingOrders.length,
          cancelledOrReturnedCount: analytics.returnedOrCancelled.length,
          totalStock,
          totalStoreUnits: totalStock,
          totalSkus,
          inStockSkus,
          inventoryHealthScore,
          lowStockCount: lowStockItems.length,
          outOfStockCount,
          incomingTransfers: transfersCount,
          pendingTransfersCount: transfersCount,
          activeDevices: devices.filter((d) => d.status === "ACTIVE").length,
          totalDevices: devices.length,
          staffCount: branchStaff.length,
        },
        payments: {
          cash: paymentMap.CASH || 0,
          upi: paymentMap.UPI || 0,
          card: paymentMap.CARD || 0,
          bankTransfer: paymentMap.BANK_TRANSFER || 0,
          split: paymentMap.SPLIT || 0,
          total: paymentsTotal,
        },
        lowStockItems: lowStockItems.slice(0, 12).map((r) => ({
          productId: r.productId,
          name: r.product?.name || "Product",
          sku: r.product?.sku || "",
          stock: Math.max(0, r.quantity - r.reservedQuantity),
          minThreshold: r.reorderLevel || r.lowStockThreshold || 10,
        })),
        topProducts: analytics.topProducts,
        staffLeaderboard: staffRosterLeaderboard,
        recentActivities,
      },
    });
  } catch (error) {
    console.error("GET /api/store/dashboard failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store dashboard metrics" },
      { status: 500 },
    );
  }
}
