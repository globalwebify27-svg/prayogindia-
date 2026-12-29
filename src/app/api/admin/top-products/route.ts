import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { classifyOrderChannel } from "@/lib/orderChannel";

type SalesMode = "all" | "website" | "mobile_app" | "walk_in" | "store_pickup";

const TOP_PRODUCTS_CACHE_TTL_MS = 20 * 1000;
const topProductsCache = new Map<string, { data: unknown; expiresAt: number }>();

function getRangeStart(range: string): Date | null {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "today") return startOfToday;
  if (range === "7d") {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - 6);
    return d;
  }
  if (range === "30d") {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - 29);
    return d;
  }
  if (range === "month") {
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return null;
}

/**
 * GET /api/admin/top-products
 * Returns ranked list of most-selling products broken down by sales channel/mode.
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

  try {
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") || "all";
    const mode = (searchParams.get("mode") || "all") as SalesMode;
    const bypassCache = searchParams.get("fresh") === "1";
    const cacheKey = `${range}:${mode}`;
    const cached = topProductsCache.get(cacheKey);
    if (!bypassCache && cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.data, {
        headers: { "Cache-Control": "private, max-age=15", "X-Cache": "HIT" },
      });
    }
    const rangeStart = getRangeStart(range);

    const items = await db.orderItem.findMany({
      where: {
        order: {
          status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
          ...(rangeStart ? { createdAt: { gte: rangeStart } } : {}),
        },
      },
      select: {
        productId: true,
        productName: true,
        productSku: true,
        quantity: true,
        price: true,
        orderId: true,
        order: {
          select: {
            orderNumber: true,
            shippingAddress: true,
            paymentMethod: true,
            shipment: {
              select: {
                courierCode: true,
                courierName: true,
              },
            },
          },
        },
        product: {
          select: {
            stock: true,
            category: {
              select: { name: true },
            },
          },
        },
      },
    });

    interface ProductAgg {
      productId: string;
      name: string;
      sku: string;
      category: string;
      currentStock: number;
      totalUnits: number;
      totalRevenue: number;
      orderIds: Set<string>;
      websiteUnits: number;
      websiteRevenue: number;
      mobileAppUnits: number;
      mobileAppRevenue: number;
      walkInUnits: number;
      walkInRevenue: number;
      storePickupUnits: number;
      storePickupRevenue: number;
    }

    const aggMap = new Map<string, ProductAgg>();
    const channelTotals = {
      website: { units: 0, revenue: 0 },
      mobile_app: { units: 0, revenue: 0 },
      walk_in: { units: 0, revenue: 0 },
      store_pickup: { units: 0, revenue: 0 },
    };

    for (const item of items) {
      const qty = Math.max(0, item.quantity || 0);
      const rev = (item.price || 0) * qty;
      const { channel, isWalkIn, isStorePickup } = classifyOrderChannel(
        item.order,
      );

      let entry = aggMap.get(item.productId);
      if (!entry) {
        entry = {
          productId: item.productId,
          name: item.productName,
          sku: item.productSku,
          category: item.product?.category?.name || "General",
          currentStock: item.product?.stock ?? 0,
          totalUnits: 0,
          totalRevenue: 0,
          orderIds: new Set<string>(),
          websiteUnits: 0,
          websiteRevenue: 0,
          mobileAppUnits: 0,
          mobileAppRevenue: 0,
          walkInUnits: 0,
          walkInRevenue: 0,
          storePickupUnits: 0,
          storePickupRevenue: 0,
        };
        aggMap.set(item.productId, entry);
      }

      entry.totalUnits += qty;
      entry.totalRevenue += rev;
      entry.orderIds.add(item.orderId);

      if (isWalkIn) {
        entry.walkInUnits += qty;
        entry.walkInRevenue += rev;
        channelTotals.walk_in.units += qty;
        channelTotals.walk_in.revenue += rev;
      } else if (channel === "mobile_app") {
        entry.mobileAppUnits += qty;
        entry.mobileAppRevenue += rev;
        channelTotals.mobile_app.units += qty;
        channelTotals.mobile_app.revenue += rev;
      } else {
        entry.websiteUnits += qty;
        entry.websiteRevenue += rev;
        channelTotals.website.units += qty;
        channelTotals.website.revenue += rev;
      }

      if (isStorePickup) {
        entry.storePickupUnits += qty;
        entry.storePickupRevenue += rev;
        channelTotals.store_pickup.units += qty;
        channelTotals.store_pickup.revenue += rev;
      }
    }

    const getModeUnits = (p: ProductAgg) => {
      if (mode === "website") return p.websiteUnits;
      if (mode === "mobile_app") return p.mobileAppUnits;
      if (mode === "walk_in") return p.walkInUnits;
      if (mode === "store_pickup") return p.storePickupUnits;
      return p.totalUnits;
    };

    const getModeRevenue = (p: ProductAgg) => {
      if (mode === "website") return p.websiteRevenue;
      if (mode === "mobile_app") return p.mobileAppRevenue;
      if (mode === "walk_in") return p.walkInRevenue;
      if (mode === "store_pickup") return p.storePickupRevenue;
      return p.totalRevenue;
    };

    const filtered = Array.from(aggMap.values())
      .filter((p) => getModeUnits(p) > 0)
      .sort(
        (a, b) =>
          getModeUnits(b) - getModeUnits(a) ||
          getModeRevenue(b) - getModeRevenue(a)
      );

    const maxUnits = Math.max(
      filtered.length > 0 ? getModeUnits(filtered[0]) : 0,
      1
    );

    const products = filtered.map((p, idx) => {
      const activeUnits = getModeUnits(p);
      const activeRev = Math.round(getModeRevenue(p));
      return {
        rank: idx + 1,
        productId: p.productId,
        name: p.name,
        sku: p.sku,
        category: p.category,
        currentStock: p.currentStock,
        ordersCount: p.orderIds.size,
        unitsSold: activeUnits,
        revenue: activeRev,
        sharePct: Math.max(6, Math.round((activeUnits / maxUnits) * 100)),
        breakdown: {
          websiteUnits: p.websiteUnits,
          websiteRevenue: Math.round(p.websiteRevenue),
          mobileAppUnits: p.mobileAppUnits,
          mobileAppRevenue: Math.round(p.mobileAppRevenue),
          walkInUnits: p.walkInUnits,
          walkInRevenue: Math.round(p.walkInRevenue),
          storePickupUnits: p.storePickupUnits,
          storePickupRevenue: Math.round(p.storePickupRevenue),
        },
      };
    });

    const totalUnitsSold = products.reduce((s, p) => s + p.unitsSold, 0);
    const totalRevenue = products.reduce((s, p) => s + p.revenue, 0);

    const responsePayload = {
      success: true,
      data: {
        products,
        summary: {
          totalProductsSold: products.length,
          totalUnitsSold,
          totalRevenue,
          channelTotals: {
            website: {
              units: channelTotals.website.units,
              revenue: Math.round(channelTotals.website.revenue),
            },
            mobile_app: {
              units: channelTotals.mobile_app.units,
              revenue: Math.round(channelTotals.mobile_app.revenue),
            },
            walk_in: {
              units: channelTotals.walk_in.units,
              revenue: Math.round(channelTotals.walk_in.revenue),
            },
            store_pickup: {
              units: channelTotals.store_pickup.units,
              revenue: Math.round(channelTotals.store_pickup.revenue),
            },
          },
        },
      },
    };
    if (topProductsCache.size >= 40) {
      const oldestKey = topProductsCache.keys().next().value;
      if (oldestKey !== undefined) topProductsCache.delete(oldestKey);
    }
    topProductsCache.set(cacheKey, {
      data: responsePayload,
      expiresAt: Date.now() + TOP_PRODUCTS_CACHE_TTL_MS,
    });
    return NextResponse.json(responsePayload, {
      headers: { "Cache-Control": "private, max-age=15", "X-Cache": "MISS" },
    });
  } catch (err) {
    console.error("[GET /api/admin/top-products] Error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load top selling products." },
      { status: 500 }
    );
  }
}
