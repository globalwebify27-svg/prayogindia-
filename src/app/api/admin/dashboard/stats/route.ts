import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { StoreId } from "@/data/storeConfig";

const STORE_COLORS: Record<string, string> = {
  ranchi: "#0084FF",
  patna: "#10B981",
  delhi: "#8B5CF6",
  mumbai: "#F59E0B",
};

const PALETTE = ["#0084FF", "#10B981", "#8B5CF6", "#F59E0B", "#06B6D4", "#EC4899"];

// Short 20s in-memory cache so repeated dashboard loads are instant (<5ms)
const STATS_CACHE_TTL_MS = 20 * 1000;
let cachedStatsPayload: { data: unknown; expiresAt: number } | null = null;

function formatInLakhs(amount: number): string {
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)}Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)}L`;
  }
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatRelativeTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

/**
 * GET /api/admin/dashboard/stats
 * Returns 100% live operational dashboard metrics from PostgreSQL.
 */
export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 }
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const bypassCache = searchParams.get("fresh") === "1";
  if (!bypassCache && cachedStatsPayload && cachedStatsPayload.expiresAt > Date.now()) {
    return NextResponse.json(cachedStatsPayload.data, {
      headers: { "Cache-Control": "private, max-age=15", "X-Cache": "HIT" },
    });
  }

  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      totalProducts,
      activeProducts,
      lowStockProducts,
      outOfStockProducts,
      totalOrders,
      pendingDispatchOrders,
      totalCustomers,
      openSupportTickets,
      allProductsForValuation,
      recentOrders,
      recentTickets,
      dbStores,
      dbStoreInventory,
      dbTransfers,
      dbLowStockItems,
      recentOrderItems,
      weeklyOrdersList,
    ] = await Promise.all([
      db.product.count(),
      db.product.count({ where: { inStock: true, stock: { gt: 0 } } }),
      db.product.count({ where: { stock: { gt: 0, lte: 5 } } }),
      db.product.count({ where: { OR: [{ inStock: false }, { stock: { lte: 0 } }] } }),
      db.order.count(),
      db.order.count({
        where: {
          status: {
            in: ["ORDER_PLACED", "PAYMENT_CONFIRMED", "PROCESSING", "PACKED"],
          },
        },
      }),
      db.user.count({ where: { role: "CUSTOMER" } }),
      db.supportTicket.count({
        where: {
          status: { in: ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER"] },
        },
      }),
      db.product.findMany({
        select: { price: true, stock: true },
      }),
      db.order.findMany({
        take: 5,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true, email: true } } },
      }),
      db.supportTicket.findMany({
        take: 5,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true, email: true } } },
      }),
      db.store.findMany({
        select: { id: true, code: true, name: true, status: true, totalStockUnits: true },
        orderBy: { totalStockUnits: "desc" },
      }),
      db.storeInventory.findMany({
        select: {
          storeId: true,
          quantity: true,
          status: true,
          product: { select: { price: true } },
        },
      }),
      db.stockTransfer.findMany({
        take: 4,
        orderBy: { createdAt: "desc" },
        include: {
          sourceStore: { select: { name: true } },
          destinationStore: { select: { name: true } },
        },
      }),
      db.product.findMany({
        where: { stock: { lte: 5 } },
        orderBy: { stock: "asc" },
        take: 4,
        select: { id: true, name: true, stock: true },
      }),
      db.orderItem.findMany({
        where: {
          order: {
            status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
          },
        },
        select: {
          productId: true,
          productName: true,
          productSku: true,
          quantity: true,
          price: true,
        },
      }),
      db.order.findMany({
        where: {
          createdAt: { gte: startOfYesterday < sevenDaysAgo ? startOfYesterday : sevenDaysAgo },
          status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
        },
        select: {
          totalAmount: true,
          createdAt: true,
        },
      }),
    ]);

    // 1. Real Today & Yesterday Revenue
    let todayRevenue = 0;
    let todayOrdersCount = 0;
    let yesterdayRevenue = 0;

    for (const o of weeklyOrdersList) {
      if (o.createdAt >= startOfToday) {
        todayRevenue += o.totalAmount || 0;
        todayOrdersCount += 1;
      } else if (o.createdAt >= startOfYesterday && o.createdAt < startOfToday) {
        yesterdayRevenue += o.totalAmount || 0;
      }
    }

    const growthRatePct =
      yesterdayRevenue > 0
        ? Number((((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100).toFixed(1))
        : null;

    // 2. Real 7-Day Sales Trend
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const trendBuckets = Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(startOfToday);
      d.setDate(startOfToday.getDate() - (6 - i));
      const nextD = new Date(d);
      nextD.setDate(d.getDate() + 1);

      let revenue = 0;
      let orders = 0;
      for (const o of weeklyOrdersList) {
        if (o.createdAt >= d && o.createdAt < nextD) {
          revenue += o.totalAmount || 0;
          orders += 1;
        }
      }

      return {
        day: i === 6 ? "Today" : dayNames[d.getDay()],
        date: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        revenue: Math.round(revenue),
        formattedRevenue: `₹ ${Math.round(revenue).toLocaleString("en-IN")}`,
        orders,
        heightPct: 0,
      };
    });

    const maxDailyRev = Math.max(...trendBuckets.map((b) => b.revenue), 1);
    const salesTrend = trendBuckets.map((b) => ({
      ...b,
      heightPct: b.revenue > 0 ? Math.max(Math.round((b.revenue / maxDailyRev) * 100), 8) : 0,
    }));

    const weeklyRevenue = salesTrend.reduce((s, b) => s + b.revenue, 0);
    const weeklyOrders = salesTrend.reduce((s, b) => s + b.orders, 0);

    // 3. Real Total Inventory Valuation
    const totalCatalogValue = Math.round(
      allProductsForValuation.reduce(
        (sum, p) => sum + (p.price || 0) * Math.max(p.stock || 0, 0),
        0
      )
    );

    // 4. Real Multi-Location Stock & Valuation by Store
    const inventoryByStore = new Map<
      string,
      { inStock: number; lowStock: number; outOfStock: number; totalUnits: number; value: number }
    >();

    for (const inv of dbStoreInventory) {
      const cur = inventoryByStore.get(inv.storeId) ?? {
        inStock: 0,
        lowStock: 0,
        outOfStock: 0,
        totalUnits: 0,
        value: 0,
      };
      const qty = Math.max(inv.quantity || 0, 0);
      cur.totalUnits += qty;
      cur.value += qty * (inv.product?.price || 0);
      if (inv.status === "OUT_OF_STOCK" || qty === 0) {
        cur.outOfStock += 1;
      } else if (inv.status === "LOW_STOCK") {
        cur.lowStock += qty;
      } else {
        cur.inStock += qty;
      }
      inventoryByStore.set(inv.storeId, cur);
    }

    const storeTotalUnitsSum = dbStores.reduce(
      (s, st) => s + (inventoryByStore.get(st.id)?.totalUnits ?? st.totalStockUnits ?? 0),
      0
    );
    const maxStoreUnits = Math.max(
      ...dbStores.map((st) => inventoryByStore.get(st.id)?.totalUnits ?? st.totalStockUnits ?? 0),
      1
    );

    let highestCapacityStore = { name: "No stores configured", units: 0 };
    const multiLocationStock = dbStores.map((st) => {
      const inv = inventoryByStore.get(st.id);
      const totalUnits = inv && inv.totalUnits > 0 ? inv.totalUnits : st.totalStockUnits || 0;
      const inStock = inv && inv.totalUnits > 0 ? inv.inStock : totalUnits;
      const lowStock = inv ? inv.lowStock : 0;
      const outOfStock = inv ? inv.outOfStock : 0;

      if (totalUnits >= highestCapacityStore.units) {
        highestCapacityStore = { name: st.name, units: totalUnits };
      }

      return {
        code: st.code.toLowerCase() as StoreId,
        name: st.name,
        inStock,
        lowStock,
        outOfStock,
        totalUnits,
        inStockHeightPct: totalUnits > 0 ? Math.max(Math.round((inStock / maxStoreUnits) * 95), 6) : 0,
        lowStockHeightPct: lowStock > 0 ? Math.max(Math.round((lowStock / maxStoreUnits) * 95), 6) : 0,
        outOfStockHeightPct: outOfStock > 0 ? Math.max(Math.round((outOfStock / maxStoreUnits) * 95), 6) : 0,
      };
    });

    const overallInStockRate =
      totalProducts > 0 ? Number(((activeProducts / totalProducts) * 100).toFixed(1)) : 0;

    // Value by Location Donut
    const circumference = 238.76;
    let runningOffset = 0;
    const totalStoreValuation = dbStores.reduce((s, st) => {
      const inv = inventoryByStore.get(st.id);
      if (inv && inv.value > 0) return s + inv.value;
      const units = st.totalStockUnits || 0;
      return s + (storeTotalUnitsSum > 0 ? (totalCatalogValue * units) / storeTotalUnitsSum : 0);
    }, 0);

    const valuationLocations = dbStores.map((st, idx) => {
      const inv = inventoryByStore.get(st.id);
      const units = inv && inv.totalUnits > 0 ? inv.totalUnits : st.totalStockUnits || 0;
      const storeVal =
        inv && inv.value > 0
          ? Math.round(inv.value)
          : storeTotalUnitsSum > 0
            ? Math.round(totalCatalogValue * (units / storeTotalUnitsSum))
            : 0;
      const pct =
        totalStoreValuation > 0
          ? Math.round((storeVal / totalStoreValuation) * 100)
          : dbStores.length > 0
            ? Math.round(100 / dbStores.length)
            : 0;

      const segmentLength = (circumference * pct) / 100;
      const dashArray = `${segmentLength.toFixed(1)} ${circumference.toFixed(1)}`;
      const dashOffset = -runningOffset;
      runningOffset += segmentLength;

      const codeLower = st.code.toLowerCase();
      return {
        code: codeLower,
        name: st.name,
        value: storeVal,
        formattedValue: formatInLakhs(storeVal),
        percentage: pct,
        color: STORE_COLORS[codeLower] || PALETTE[idx % PALETTE.length],
        dashArray,
        dashOffset,
      };
    });

    // 5. Real Store Transfers
    const recentTransfers = dbTransfers.map((t) => ({
      id: t.id,
      code: t.transferNumber,
      route: `${t.sourceStore?.name || "Hub"} → ${t.destinationStore?.name || "Branch"}`,
      status:
        t.status === "COMPLETED"
          ? "Completed"
          : t.status === "IN_TRANSIT"
            ? "In Transit"
            : t.status === "APPROVED"
              ? "Approved"
              : "Pending",
      color:
        t.status === "COMPLETED"
          ? "emerald"
          : t.status === "IN_TRANSIT"
            ? "blue"
            : "amber",
      time: formatRelativeTime(t.createdAt),
    }));

    // 6. Real Low Stock Alerts
    const lowStockAlerts = dbLowStockItems.map((item) => ({
      id: item.id,
      name: item.name,
      loc: "Catalog Stock",
      units: `${item.stock} Units`,
    }));

    // 7. Real Top Selling Products from OrderItem
    const productSalesMap = new Map<
      string,
      { name: string; sku: string; units: number; revenue: number }
    >();
    for (const item of recentOrderItems) {
      const cur = productSalesMap.get(item.productId) ?? {
        name: item.productName,
        sku: item.productSku,
        units: 0,
        revenue: 0,
      };
      cur.units += item.quantity || 0;
      cur.revenue += (item.price || 0) * (item.quantity || 0);
      productSalesMap.set(item.productId, cur);
    }

    const sortedTopProducts = Array.from(productSalesMap.values())
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, 10);

    const maxSoldUnits = Math.max(sortedTopProducts[0]?.units || 0, 1);

    const topSellingProducts = sortedTopProducts.map((p, idx) => ({
      rank: String(idx + 1).padStart(2, "0"),
      name: p.name,
      sku: p.sku,
      units: p.units,
      revenueAmount: Math.round(p.revenue),
      sharePct: Math.max(8, Math.round((p.units / maxSoldUnits) * 100)),
      sold: `${p.units.toLocaleString("en-IN")} Units`,
      revenue: `₹ ${Math.round(p.revenue).toLocaleString("en-IN")}`,
    }));

    // 8. Real Operational Activity Stream
    const activityEntries: Array<{
      action: string;
      time: string;
      dot: string;
      createdAt: Date;
    }> = [];

    for (const ord of recentOrders.slice(0, 3)) {
      activityEntries.push({
        action: `Order #${ord.orderNumber} (${ord.status.replace(/_/g, " ")}) — ₹${Math.round(
          ord.totalAmount
        ).toLocaleString("en-IN")} by ${ord.user?.name || ord.user?.email || "Customer"}`,
        time: formatRelativeTime(ord.createdAt),
        dot: ord.status === "DELIVERED" ? "bg-[#10B981]" : "bg-[#0084FF]",
        createdAt: ord.createdAt,
      });
    }

    for (const tkt of recentTickets.slice(0, 2)) {
      activityEntries.push({
        action: `Support ticket "${tkt.subject}" (${tkt.status}) from ${
          tkt.user?.name || tkt.user?.email || "Customer"
        }`,
        time: formatRelativeTime(tkt.createdAt),
        dot: "bg-[#8B5CF6]",
        createdAt: tkt.createdAt,
      });
    }

    for (const trf of dbTransfers.slice(0, 2)) {
      activityEntries.push({
        action: `Transfer ${trf.transferNumber}: ${trf.sourceStore?.name || "Hub"} → ${
          trf.destinationStore?.name || "Branch"
        } (${trf.status})`,
        time: formatRelativeTime(trf.createdAt),
        dot: "bg-[#F59E0B]",
        createdAt: trf.createdAt,
      });
    }

    const recentActivity = activityEntries
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 5)
      .map(({ action, time, dot }) => ({ action, time, dot }));

    const activeHubsCount = dbStores.filter((s) => s.status === "Operational").length || dbStores.length;
    const operationsHealth =
      outOfStockProducts === 0
        ? "Optimal"
        : outOfStockProducts <= 5
          ? "Attention"
          : "Critical";

    const responsePayload = {
      success: true,
      data: {
        metrics: {
          totalProducts,
          activeProducts,
          lowStockProducts,
          outOfStockProducts,
          totalOrders,
          pendingDispatchOrders,
          totalCustomers,
          openSupportTickets,
          activeStoresCount: activeHubsCount,
          totalStoresCount: dbStores.length,
          operationsHealth,
        },
        totalInventoryValueFormatted: `₹ ${totalCatalogValue.toLocaleString("en-IN")}`,
        multiLocationStock,
        overallInStockRate,
        highestCapacityStore,
        valueByLocation: {
          totalValuation: Math.round(totalStoreValuation || totalCatalogValue),
          formattedTotal: formatInLakhs(totalStoreValuation || totalCatalogValue),
          locations: valuationLocations,
        },
        recentTransfers,
        lowStockAlerts,
        topSellingProducts,
        recentActivity,
        salesAnalytics: {
          weeklyRevenue,
          formattedWeeklyRevenue: `₹ ${weeklyRevenue.toLocaleString("en-IN")}`,
          weeklyOrders,
          todayRevenue: Math.round(todayRevenue),
          formattedTodayRevenue: `₹ ${Math.round(todayRevenue).toLocaleString("en-IN")}`,
          todayOrders: todayOrdersCount,
          avgOrderValue:
            weeklyOrders > 0 ? Math.round(weeklyRevenue / weeklyOrders) : 0,
          formattedAvgOrderValue: `₹ ${(weeklyOrders > 0
            ? Math.round(weeklyRevenue / weeklyOrders)
            : 0
          ).toLocaleString("en-IN")}`,
          growthRatePct,
          trend: salesTrend,
        },
        recentOrders,
        recentTickets,
        generatedAt: now.toISOString(),
      },
    };
    cachedStatsPayload = {
      data: responsePayload,
      expiresAt: Date.now() + STATS_CACHE_TTL_MS,
    };
    return NextResponse.json(responsePayload, {
      headers: { "Cache-Control": "private, max-age=15", "X-Cache": "MISS" },
    });
  } catch (err) {
    console.error("[GET /api/admin/dashboard/stats] Error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load live dashboard metrics." },
      { status: 500 }
    );
  }
}
