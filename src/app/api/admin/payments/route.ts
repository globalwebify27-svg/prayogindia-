import { NextResponse, NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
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
  const search = searchParams.get("search")?.trim().toLowerCase() || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "15", 10)),
  );

  const WIRE_METHODS = ["NEFT", "RTGS", "bank_transfer", "WIRE", "IMPS", "UPI_WIRE", "offline"];

  if (process.env.DATABASE_URL) {
    try {
      const where: Prisma.PaymentWhereInput = {};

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
            method: { in: WIRE_METHODS },
            status: { in: ["PENDING_VERIFICATION", "PENDING"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.aggregate({
          where: {
            method: { in: WIRE_METHODS },
            status: { in: ["PAID", "VERIFIED"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.aggregate({
          where: {
            status: { in: ["PAID", "VERIFIED"] },
          },
          _count: true,
          _sum: { amount: true },
        }),
        db.payment.count({
          where: {
            method: { in: WIRE_METHODS },
            status: "REJECTED",
          },
        }),
      ]);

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
