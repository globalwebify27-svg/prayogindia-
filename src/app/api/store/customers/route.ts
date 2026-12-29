import { NextRequest, NextResponse } from "next/server";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { resolveStoreRecord } from "@/lib/inventoryEngine";
import { fetchScopedStoreOrders } from "@/lib/storeAnalytics";

export const dynamic = "force-dynamic";

/**
 * GET /api/store/customers
 * Returns unique walk-in & counter customer profiles strictly scoped to the assigned store.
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
        "SALES_EXECUTIVE",
        "POS_CASHIER",
        "KIOSK_USER",
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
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
        { success: false, error: "Forbidden: cross-store customer directory access denied" },
        { status: 403 },
      );
    }

    const orders = await fetchScopedStoreOrders(storeRecord);
    const customerMap = new Map<
      string,
      {
        id: string;
        name: string;
        phone: string;
        email: string;
        gstin?: string;
        companyName?: string;
        ordersCount: number;
        totalSpent: number;
        lastOrderDate: string;
        lastPaymentMethod: string;
        recentOrders: Array<{
          orderNumber: string;
          amount: number;
          paymentMethod: string;
          status: string;
          createdAt: string;
        }>;
      }
    >();

    for (const order of orders) {
      const custPhone = order.user?.phone || "";
      const custEmail = order.user?.email || "";
      const custName = order.user?.name || "Walk-in Customer";
      const key =
        order.userId ||
        `${custPhone.replace(/\D/g, "") || custEmail || custName}`.toLowerCase();

      const isPaidValid =
        order.paymentStatus === "PAID" &&
        order.status !== "CANCELLED" &&
        order.status !== "REFUNDED";

      const prev = customerMap.get(key) || {
        id: order.userId || key,
        name: custName,
        phone: custPhone,
        email: custEmail.endsWith("@pos.prayogindia.local") ? "" : custEmail,
        gstin: order.user?.gstin || undefined,
        companyName: order.user?.companyName || undefined,
        ordersCount: 0,
        totalSpent: 0,
        lastOrderDate: order.createdAt.toISOString(),
        lastPaymentMethod: order.paymentMethod || "CASH",
        recentOrders: [],
      };

      prev.ordersCount += 1;
      if (isPaidValid) {
        prev.totalSpent += Number(order.totalAmount || 0);
      }
      if (new Date(order.createdAt) > new Date(prev.lastOrderDate)) {
        prev.lastOrderDate = order.createdAt.toISOString();
        prev.lastPaymentMethod = order.paymentMethod || "CASH";
      }
      if (prev.recentOrders.length < 5) {
        prev.recentOrders.push({
          orderNumber: order.orderNumber,
          amount: Number(order.totalAmount || 0),
          paymentMethod: order.paymentMethod || "CASH",
          status: order.paymentStatus,
          createdAt: order.createdAt.toISOString(),
        });
      }

      customerMap.set(key, prev);
    }

    const directory = Array.from(customerMap.values()).sort(
      (a, b) => new Date(b.lastOrderDate).getTime() - new Date(a.lastOrderDate).getTime(),
    );

    return NextResponse.json({
      success: true,
      store: storeRecord.code,
      storeName: storeRecord.name,
      data: directory,
    });
  } catch (error) {
    console.error("GET /api/store/customers failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store customers" },
      { status: 500 },
    );
  }
}
