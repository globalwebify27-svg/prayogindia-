import { db } from "@/lib/db";

export interface ScopedStoreInfo {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  status: string;
  isCentral?: boolean;
}

export function resolveOrderStoreCode(order: {
  orderNumber?: string | null;
  shippingAddress?: string | null;
  payment?: { gatewayResponse?: unknown } | null;
}): string {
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

export async function fetchScopedStoreOrders(store: Pick<ScopedStoreInfo, "id" | "code">) {
  const allPosOrders = await db.order.findMany({
    where: {
      OR: [
        { customerType: "WALK_IN" },
        { orderNumber: { startsWith: "POS-" } },
        { orderNumber: { startsWith: "PRG-POS-" } },
      ],
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          gstin: true,
          companyName: true,
        },
      },
      items: {
        include: {
          product: {
            select: { id: true, name: true, sku: true, gstRate: true },
          },
        },
      },
      payment: true,
      invoice: {
        select: { id: true, invoiceNumber: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const codeUpper = store.code.toUpperCase();
  return allPosOrders.filter((order) => {
    const gw = (order.payment?.gatewayResponse as Record<string, unknown> | null) || null;
    if (gw?.storeId && gw.storeId === store.id) return true;
    return resolveOrderStoreCode(order) === codeUpper;
  });
}

export function buildPaymentMethodBreakdown(
  paidOrders: Awaited<ReturnType<typeof fetchScopedStoreOrders>>,
) {
  const buckets: Record<string, { method: string; amount: number; count: number }> = {
    CASH: { method: "CASH", amount: 0, count: 0 },
    UPI: { method: "UPI", amount: 0, count: 0 },
    CARD: { method: "CARD", amount: 0, count: 0 },
    BANK_TRANSFER: { method: "BANK_TRANSFER", amount: 0, count: 0 },
    SPLIT: { method: "SPLIT", amount: 0, count: 0 },
  };

  for (const order of paidOrders) {
    const method = String(order.paymentMethod || order.payment?.method || "CASH")
      .toUpperCase()
      .replace(/[\s-]+/g, "_");
    const amt = Number(order.totalAmount || 0);
    if (buckets[method]) {
      buckets[method].amount += amt;
      buckets[method].count += 1;
    } else if (method === "NEFT" || method === "RTGS" || method === "IMPS") {
      buckets.BANK_TRANSFER.amount += amt;
      buckets.BANK_TRANSFER.count += 1;
    } else {
      buckets.CASH.amount += amt;
      buckets.CASH.count += 1;
    }
  }

  return Object.values(buckets);
}

export function aggregateStoreAnalytics(
  orders: Awaited<ReturnType<typeof fetchScopedStoreOrders>>,
) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const isCompletedPaid = (o: (typeof orders)[number]) =>
    (o.paymentStatus === "PAID" || o.payment?.status === "PAID") &&
    o.status !== "CANCELLED" &&
    o.status !== "RETURNED" &&
    o.status !== "REFUNDED";

  const paidOrders = orders.filter(isCompletedPaid);
  const pendingOrders = orders.filter(
    (o) => o.paymentStatus === "PENDING" && o.status !== "CANCELLED",
  );
  const returnedOrCancelled = orders.filter(
    (o) =>
      o.status === "CANCELLED" ||
      o.status === "RETURNED" ||
      o.status === "REFUNDED",
  );

  const todayOrders = paidOrders.filter((o) => new Date(o.createdAt) >= startOfToday);
  const yesterdayOrders = paidOrders.filter(
    (o) =>
      new Date(o.createdAt) >= startOfYesterday &&
      new Date(o.createdAt) < startOfToday,
  );
  const weeklyOrders = paidOrders.filter((o) => new Date(o.createdAt) >= sevenDaysAgo);
  const monthlyOrders = paidOrders.filter((o) => new Date(o.createdAt) >= thirtyDaysAgo);

  const sumAmount = (list: typeof paidOrders) =>
    list.reduce((s, o) => s + Number(o.totalAmount || 0), 0);

  const todaySales = sumAmount(todayOrders);
  const yesterdaySales = sumAmount(yesterdayOrders);
  const weeklySales = sumAmount(weeklyOrders);
  const monthlySales = sumAmount(monthlyOrders);
  const totalRevenue = sumAmount(paidOrders);

  const refundAmount = returnedOrCancelled.reduce(
    (s, o) => s + Number(o.refundAmount || o.payment?.refundAmount || 0),
    0,
  );

  const avgOrderValue =
    paidOrders.length > 0 ? Math.round(totalRevenue / paidOrders.length) : 0;

  let todayGrowth = "0% vs yesterday";
  if (yesterdaySales > 0) {
    const pct = Math.round(((todaySales - yesterdaySales) / yesterdaySales) * 100);
    todayGrowth = `${pct >= 0 ? "+" : ""}${pct}% vs yesterday`;
  } else if (todaySales > 0) {
    todayGrowth = "+100% vs yesterday";
  }

  // Top Selling Products (real DB item aggregation)
  const productMap = new Map<
    string,
    { productId: string; name: string; sku: string; unitsSold: number; revenue: number }
  >();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const key = item.productId || item.productSku;
      const prev = productMap.get(key) || {
        productId: item.productId,
        name: item.productName || item.product?.name || "Product",
        sku: item.productSku || item.product?.sku || "",
        unitsSold: 0,
        revenue: 0,
      };
      prev.unitsSold += Number(item.quantity || 0);
      prev.revenue += Number(item.price || 0) * Number(item.quantity || 0);
      productMap.set(key, prev);
    }
  }
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  // Salesman-wise breakdown (real DB Payment verifier / gatewayResponse metadata)
  const salesmanMap = new Map<
    string,
    { staffId: string; name: string; role: string; ordersCount: number; revenue: number }
  >();
  for (const order of paidOrders) {
    const gw = (order.payment?.gatewayResponse as Record<string, unknown> | null) || {};
    const staffId =
      order.payment?.verifiedByStaffId ||
      (typeof gw.salesmanId === "string" ? gw.salesmanId : "") ||
      "UNASSIGNED";
    const name =
      order.payment?.verifiedByStaffName ||
      (typeof gw.salesmanName === "string" ? gw.salesmanName : "") ||
      "Store Counter Staff";
    const role = typeof gw.salesmanRole === "string" ? gw.salesmanRole : "POS_CASHIER";

    const prev = salesmanMap.get(staffId) || {
      staffId,
      name,
      role,
      ordersCount: 0,
      revenue: 0,
    };
    prev.ordersCount += 1;
    prev.revenue += Number(order.totalAmount || 0);
    salesmanMap.set(staffId, prev);
  }
  const salesmanStats = Array.from(salesmanMap.values()).sort(
    (a, b) => b.revenue - a.revenue,
  );

  const paymentBreakdown = buildPaymentMethodBreakdown(paidOrders);

  return {
    paidOrders,
    pendingOrders,
    returnedOrCancelled,
    todayOrders,
    weeklyOrders,
    monthlyOrders,
    todaySales,
    weeklySales,
    monthlySales,
    totalRevenue,
    avgOrderValue,
    refundAmount,
    todayGrowth,
    topProducts,
    salesmanStats,
    paymentBreakdown,
  };
}
