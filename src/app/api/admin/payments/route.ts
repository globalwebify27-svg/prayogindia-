import { NextResponse, NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import { classifyOrderChannel } from "@/lib/orderChannel";
import type { Prisma } from "@prisma/client";

async function getAdminOrStaff() {
  const staff = await getAuthenticatedStaff();
  if (
    staff &&
    (staff.role === "SUPER_ADMIN" ||
      staff.role === "REGIONAL_MANAGER" ||
      staff.role === "STORE_MANAGER")
  ) {
    return staff;
  }
  const admin = await getAuthenticatedAdmin();
  if (admin) {
    return {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: "SUPER_ADMIN" as const,
      storeId: null,
    };
  }
  return null;
}

/**
 * GET /api/admin/payments
 * Lists customer payments (NEFT, RTGS, Bank Transfer, Razorpay) with filters:
 * - status: 'all' | 'PENDING_VERIFICATION' | 'PAID' | 'VERIFIED' | 'REJECTED' | 'PENDING'
 * - method: 'all' | 'NEFT' | 'RTGS' | 'bank_transfer' | 'UPI' | 'card'
 * - search: query across UTR number, Order number, Customer name, Customer email
 * - page & limit
 */
export async function GET(req: NextRequest) {
  const headers = getSecurityHeaders();
  const staff = await getAdminOrStaff();

  if (!staff) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden: Admin or Accounts permission required.",
      },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "all";
  const method = searchParams.get("method") || "all";
  const channel = searchParams.get("channel") || "all"; // all | website | mobile_app | physical_store
  const search = searchParams.get("search")?.trim().toLowerCase() || "";
  const period = searchParams.get("period") || "all"; // all | month | year | date | range
  const yearParam = parseInt(searchParams.get("year") || "", 10);
  const monthParam = parseInt(searchParams.get("month") || "", 10); // 1-12
  const dateParam = searchParams.get("date") || "";
  const fromDateParam = searchParams.get("fromDate") || "";
  const toDateParam = searchParams.get("toDate") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "15", 10)),
  );

  let createdAtFilter: Prisma.DateTimeFilter | undefined;
  if (period === "today") {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    createdAtFilter = { gte: start, lt: end };
  } else if (period === "date" && dateParam) {
    const start = new Date(`${dateParam}T00:00:00.000`);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      createdAtFilter = { gte: start, lt: end };
    }
  } else if (
    period === "month" &&
    !Number.isNaN(yearParam) &&
    !Number.isNaN(monthParam) &&
    monthParam >= 1 &&
    monthParam <= 12
  ) {
    const start = new Date(yearParam, monthParam - 1, 1);
    const end = new Date(yearParam, monthParam, 1);
    createdAtFilter = { gte: start, lt: end };
  } else if (period === "year" && !Number.isNaN(yearParam)) {
    const start = new Date(yearParam, 0, 1);
    const end = new Date(yearParam + 1, 0, 1);
    createdAtFilter = { gte: start, lt: end };
  } else if (period === "range" && (fromDateParam || toDateParam)) {
    const rangeFilter: Prisma.DateTimeFilter = {};
    if (fromDateParam) {
      const start = new Date(`${fromDateParam}T00:00:00.000`);
      if (!Number.isNaN(start.getTime())) rangeFilter.gte = start;
    }
    if (toDateParam) {
      const end = new Date(`${toDateParam}T00:00:00.000`);
      if (!Number.isNaN(end.getTime())) {
        end.setDate(end.getDate() + 1);
        rangeFilter.lt = end;
      }
    }
    if (rangeFilter.gte || rangeFilter.lt) {
      createdAtFilter = rangeFilter;
    }
  }

  const WIRE_METHODS = ["NEFT", "RTGS", "bank_transfer", "WIRE", "IMPS", "UPI_WIRE", "offline"];

  if (process.env.DATABASE_URL) {
    try {
      const where: Prisma.PaymentWhereInput = {};
      if (createdAtFilter) {
        where.createdAt = createdAtFilter;
      }

      // Status filtering
      if (status !== "all") {
        if (status === "PENDING_VERIFICATION") {
          where.status = { in: ["PENDING_VERIFICATION", "PENDING"] };
          // Ensure COD orders are not misclassified as pending bank wire verifications
          if (method === "all" || method === "WIRE" || !method) {
            where.method = { in: WIRE_METHODS };
          }
        } else if (status === "VERIFIED" || status === "PAID") {
          where.status = { in: ["PAID", "VERIFIED"] };
        } else {
          where.status = status as Prisma.PaymentWhereInput["status"];
        }
      }

      // Method filtering
      if (method !== "all") {
        if (method === "OFFLINE" || method === "WIRE") {
          where.method = { in: WIRE_METHODS };
        } else if (method === "ONLINE") {
          where.method = { in: ["upi", "razorpay", "card", "netbanking", "UPI", "CARD", "NETBANKING"] };
        } else if (method === "UPI") {
          where.method = { contains: "upi", mode: "insensitive" };
        } else if (method === "CARD") {
          where.method = { in: ["razorpay", "card", "netbanking", "CARD", "NETBANKING", "online"] };
        } else if (method === "COD") {
          where.method = { in: ["cod", "COD"] };
        } else if (method === "NEFT") {
          where.method = { equals: "NEFT", mode: "insensitive" };
        } else if (method === "RTGS") {
          where.method = { equals: "RTGS", mode: "insensitive" };
        } else {
          where.method = { contains: method, mode: "insensitive" };
        }
      }

      if (search) {
        where.OR = [
          { utrNumber: { contains: search, mode: "insensitive" } },
          { order: { orderNumber: { contains: search, mode: "insensitive" } } },
          {
            order: {
              user: { name: { contains: search, mode: "insensitive" } },
            },
          },
          {
            order: {
              user: { email: { contains: search, mode: "insensitive" } },
            },
          },
          {
            order: {
              user: { phone: { contains: search, mode: "insensitive" } },
            },
          },
        ];
      }

      const [
        items,
        total,
        pendingWiresAgg,
        verifiedWiresAgg,
        totalVerifiedAllAgg,
        rejectedWiresCount,
        revenueOrders,
      ] = await Promise.all([
        db.payment.findMany({
          where,
          include: {
            order: {
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    companyName: true,
                    gstin: true,
                    customerType: true,
                  },
                },
                items: true,
                invoice: { select: { invoiceNumber: true, id: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.payment.count({ where }),
        db.payment.aggregate({
          where: {
            ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            method: { in: WIRE_METHODS },
            status: { in: ["PENDING_VERIFICATION", "PENDING"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.aggregate({
          where: {
            ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            method: { in: WIRE_METHODS },
            status: { in: ["PAID", "VERIFIED"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.aggregate({
          where: {
            ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            status: { in: ["PAID", "VERIFIED"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.count({
          where: {
            ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            method: { in: WIRE_METHODS },
            status: "REJECTED",
          },
        }),
        db.order.findMany({
          where: {
            ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
            status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
          },
          select: {
            orderNumber: true,
            totalAmount: true,
            paymentMethod: true,
            paymentStatus: true,
            customerType: true,
            shippingAddress: true,
            createdAt: true,
            shipment: {
              select: { courierCode: true, courierName: true },
            },
          },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      const filteredOrders = revenueOrders.filter((ord) => {
        const { channel: orderChannel, payCategory } = classifyOrderChannel(ord);
        if (channel !== "all" && orderChannel !== channel) return false;
        if (method !== "all") {
          if (method === "COD" && payCategory !== "cash") return false;
          if (method === "UPI" && payCategory !== "upi") return false;
          if ((method === "WIRE" || method === "NEFT" || method === "RTGS") && payCategory !== "neft") return false;
          if (method === "CARD" && payCategory !== "cardOnline") return false;
          if (method === "ONLINE" && payCategory !== "upi" && payCategory !== "cardOnline") return false;
        }
        return true;
      });

      const revenueBreakdown = {
        totalRevenue: 0,
        totalOrders: filteredOrders.length,
        paidRevenue: 0,
        pendingRevenue: 0,
        byChannel: {
          website: { amount: 0, count: 0 },
          mobileApp: { amount: 0, count: 0 },
          physicalStore: { amount: 0, count: 0 },
        },
        byMethod: {
          cash: { amount: 0, count: 0 },
          upi: { amount: 0, count: 0 },
          neft: { amount: 0, count: 0 },
          cardOnline: { amount: 0, count: 0 },
        },
        revenueSeries: [] as Array<{
          label: string;
          amount: number;
          orders: number;
        }>,
      };

      const seriesMap = new Map<string, { amount: number; orders: number }>();
      const useHourly = period === "today" || period === "date";
      const useDaily = period === "month" || period === "range";

      for (const ord of filteredOrders) {
        const amt = ord.totalAmount || 0;
        const { channel: orderChannel, payCategory } = classifyOrderChannel(ord);

        revenueBreakdown.totalRevenue += amt;
        if (ord.paymentStatus === "PAID") {
          revenueBreakdown.paidRevenue += amt;
        } else {
          revenueBreakdown.pendingRevenue += amt;
        }

        if (orderChannel === "physical_store") {
          revenueBreakdown.byChannel.physicalStore.amount += amt;
          revenueBreakdown.byChannel.physicalStore.count += 1;
        } else if (orderChannel === "mobile_app") {
          revenueBreakdown.byChannel.mobileApp.amount += amt;
          revenueBreakdown.byChannel.mobileApp.count += 1;
        } else {
          revenueBreakdown.byChannel.website.amount += amt;
          revenueBreakdown.byChannel.website.count += 1;
        }

        revenueBreakdown.byMethod[payCategory].amount += amt;
        revenueBreakdown.byMethod[payCategory].count += 1;

        const d = new Date(ord.createdAt);
        const bucketLabel = useHourly
          ? d.toLocaleTimeString("en-IN", { hour: "2-digit", hour12: true })
          : useDaily
            ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
            : d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

        const prev = seriesMap.get(bucketLabel) || { amount: 0, orders: 0 };
        seriesMap.set(bucketLabel, {
          amount: prev.amount + amt,
          orders: prev.orders + 1,
        });
      }

      revenueBreakdown.revenueSeries = Array.from(seriesMap.entries()).map(
        ([label, v]) => ({
          label,
          amount: Math.round(v.amount),
          orders: v.orders,
        }),
      );

      return NextResponse.json(
        {
          success: true,
          data: {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            summary: {
              pendingVerificationCount: pendingWiresAgg._count || 0,
              pendingVerificationAmount: pendingWiresAgg._sum.amount || 0,
              verifiedWireCount: verifiedWiresAgg._count || 0,
              verifiedWireAmount: verifiedWiresAgg._sum.amount || 0,
              totalVerifiedAmount: totalVerifiedAllAgg._sum.amount || 0,
              totalVerifiedCount: totalVerifiedAllAgg._count || 0,
              rejectedCount: rejectedWiresCount || 0,
              revenueBreakdown,
            },
          },
        },
        { headers },
      );
    } catch (error: unknown) {
      console.error("[Admin Payments API Error]:", error);
      return NextResponse.json(
        { success: false, message: (error instanceof Error ? error.message : String(error)) },
        { status: 500, headers },
      );
    }
  }

  // Safe fallback without hardcoded mock items
  return NextResponse.json(
    {
      success: true,
      data: {
        items: [],
        total: 0,
        page: 1,
        limit: 15,
        totalPages: 0,
        summary: {
          pendingVerificationCount: 0,
          pendingVerificationAmount: 0,
          verifiedWireCount: 0,
          verifiedWireAmount: 0,
          totalVerifiedAmount: 0,
          totalVerifiedCount: 0,
          rejectedCount: 0,
        },
      },
    },
    { headers },
  );
}
