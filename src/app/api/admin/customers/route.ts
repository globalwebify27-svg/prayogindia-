import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";

function isSyntheticEmail(email?: string | null): boolean {
  if (!email) return true;
  const lower = email.toLowerCase().trim();
  return (
    lower.includes("@otp.") ||
    lower.includes("@prayogindia.local") ||
    lower.startsWith("user.")
  );
}

function isSyntheticName(name?: string | null): boolean {
  if (!name) return true;
  const trimmed = name.trim();
  return (
    trimmed === "" ||
    trimmed === "Prayog Customer" ||
    trimmed === "Customer" ||
    /^Customer\s+\d+$/i.test(trimmed)
  );
}

// GET /api/admin/customers — List all real customers, orders/spend stats, addresses & live rules from DB
export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";
  const type = searchParams.get("type") || "all";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(250, Math.max(1, parseInt(searchParams.get("limit") || "100", 10)));
  const skip = (page - 1) * limit;

  if (process.env.DATABASE_URL) {
    try {
      const where: Record<string, unknown> = {
        role: "CUSTOMER",
      };

      if (type !== "all" && type !== "ALL") {
        where.customerType = type;
      }

      if (search) {
        where.OR = [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search } },
          { companyName: { contains: search, mode: "insensitive" } },
          { gstin: { contains: search, mode: "insensitive" } },
        ];
      }

      const [customers, total, loyaltyRules, activeCoupons] = await Promise.all([
        db.user.findMany({
          where,
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            customerType: true,
            companyName: true,
            gstin: true,
            rewardPoints: true,
            emailVerified: true,
            mobileVerified: true,
            createdAt: true,
            updatedAt: true,
            addresses: {
              select: {
                name: true,
                city: true,
                state: true,
                isDefault: true,
              },
              orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
              take: 1,
            },
            quotations: {
              select: {
                companyName: true,
                gstin: true,
              },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
            _count: {
              select: {
                orders: true,
                tickets: true,
              },
            },
            orders: {
              select: {
                totalAmount: true,
                status: true,
                customerType: true,
                shippingAddress: true,
                createdAt: true,
              },
              orderBy: { createdAt: "desc" },
              take: 50,
            },
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
        }),
        db.user.count({ where }),
        db.loyaltyRule.findMany({ where: { isActive: true } }).catch(() => []),
        db.offer
          .findMany({
            where: { status: "Active", couponCode: { not: null } },
            select: { couponCode: true },
          })
          .catch(() => []),
      ]);

      const customersWithStats = customers.map((c) => {
        const primaryAddress = c.addresses?.[0];
        const latestOrder = c.orders?.[0];
        const latestQuote = c.quotations?.[0];

        // Resolve real display name (never show synthetic "Customer XXXX" if address/order has real name)
        let displayName = !isSyntheticName(c.name) ? c.name.trim() : "";
        if (!displayName && primaryAddress?.name && !isSyntheticName(primaryAddress.name)) {
          displayName = primaryAddress.name.trim();
        }
        if (!displayName && latestOrder?.shippingAddress) {
          const firstSeg = latestOrder.shippingAddress.split(",")[0]?.trim();
          if (firstSeg && !isSyntheticName(firstSeg)) {
            displayName = firstSeg;
          }
        }
        if (!displayName) {
          displayName = c.phone ? c.phone : "Unverified User";
        }

        const displayEmail = isSyntheticEmail(c.email) ? "" : (c.email || "");
        const resolvedCompany = c.companyName || latestQuote?.companyName || undefined;
        const resolvedGstin = c.gstin || latestQuote?.gstin || undefined;

        // Effective type derived from DB user, B2B profile, or order history
        let effectiveType = c.customerType || "B2C";
        if ((resolvedCompany || resolvedGstin) && effectiveType === "B2C") {
          effectiveType = "B2B";
        } else if (
          latestOrder?.customerType &&
          latestOrder.customerType !== "B2C" &&
          effectiveType === "B2C"
        ) {
          effectiveType = latestOrder.customerType;
        }

        // Lifetime spend excludes cancelled orders
        const validOrders = (c.orders || []).filter(
          (o) => o.status !== "CANCELLED",
        );
        const totalSpent = validOrders.reduce(
          (sum, o) => sum + (o.totalAmount || 0),
          0,
        );

        const locationLabel =
          primaryAddress?.city && primaryAddress?.state
            ? `${primaryAddress.city}, ${primaryAddress.state}`
            : primaryAddress?.city || primaryAddress?.state || undefined;

        const lastOrderDate = latestOrder?.createdAt
          ? new Date(latestOrder.createdAt).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })
          : undefined;

        return {
          id: c.id,
          name: displayName,
          email: displayEmail,
          phone: c.phone,
          customerType: effectiveType,
          companyName: resolvedCompany,
          gstin: resolvedGstin,
          locationLabel,
          lastOrderDate,
          emailVerified: Boolean(c.emailVerified),
          mobileVerified: Boolean(c.mobileVerified),
          rewardPoints: c.rewardPoints || 0,
          totalOrders: validOrders.length,
          allOrdersCount: c._count.orders,
          totalSpent,
          openTickets: c._count.tickets,
          createdAt: c.createdAt,
        };
      });

      return NextResponse.json({
        success: true,
        data: customersWithStats,
        loyaltyRules,
        activeCoupons: activeCoupons
          .map((cp) => cp.couponCode)
          .filter((code): code is string => Boolean(code)),
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to load customers";
      return NextResponse.json(
        { success: false, message: msg },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    success: true,
    data: [],
    loyaltyRules: [],
    activeCoupons: [],
    pagination: { total: 0, page: 1, limit, pages: 0 },
  });
}
