import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  createStockFreezeRequest,
  expireOverdueReservations,
  getAvailableStockSummary,
  getStockFreezeSummary,
} from "@/lib/stockFreezeEngine";
import type { Prisma, StockFreezeStatus } from "@prisma/client";

function resolveActor(
  admin: Awaited<ReturnType<typeof getAuthenticatedAdmin>>,
  staff: Awaited<ReturnType<typeof getAuthenticatedStaff>>,
) {
  if (staff) {
    return {
      id: staff.id,
      name: staff.name || staff.username || "Staff",
      role: String(staff.role),
      storeId: staff.storeId || null,
    };
  }
  if (admin) {
    return {
      id: admin.id,
      name: admin.name || "Super Admin",
      role: "SUPER_ADMIN",
      storeId: null,
    };
  }
  return null;
}

// GET /api/stock-freeze — List stock freeze requests (RBAC scoped)
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const [admin, staff] = await Promise.all([
    getAuthenticatedAdmin(),
    getAuthenticatedStaff(),
  ]);
  const actor = resolveActor(admin, staff);
  if (!actor) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 403, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    // Lazy expiry sweep ensures overdue reservations release stock promptly
    await expireOverdueReservations({ silent: true }).catch(() => {});

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim();
    const q = searchParams.get("q")?.trim();
    const quotationId = searchParams.get("quotationId")?.trim();
    const storeIdParam = searchParams.get("storeId")?.trim();
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));

    const where: Prisma.StockFreezeRequestWhereInput = {};

    // Strict RBAC scoping
    if (actor.role === "SUPER_ADMIN") {
      if (storeIdParam && storeIdParam !== "all") where.storeId = storeIdParam;
    } else if (actor.role === "STORE_MANAGER" && actor.storeId) {
      where.storeId = actor.storeId;
    } else {
      where.requestedById = actor.id;
    }

    if (quotationId) where.quotationId = quotationId;

    if (statusParam && statusParam !== "ALL") {
      where.status = statusParam as StockFreezeStatus;
    }

    if (q) {
      where.OR = [
        { requestNumber: { contains: q, mode: "insensitive" } },
        { companyName: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q, mode: "insensitive" } },
        { quotation: { quoteNumber: { contains: q, mode: "insensitive" } } },
        { requestedBy: { name: { contains: q, mode: "insensitive" } } },
        {
          items: {
            some: {
              OR: [
                { productName: { contains: q, mode: "insensitive" } },
                { productSku: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ];
    }

    const [requests, summary] = await Promise.all([
      db.stockFreezeRequest.findMany({
        where,
        include: {
          quotation: {
            select: {
              id: true,
              quoteNumber: true,
              companyName: true,
              status: true,
              grandTotal: true,
            },
          },
          store: { select: { id: true, name: true, code: true } },
          requestedBy: { select: { id: true, name: true, role: true, username: true } },
          reviewedBy: { select: { id: true, name: true, role: true } },
          items: {
            orderBy: { createdAt: "asc" },
          },
          reservations: {
            orderBy: { createdAt: "desc" },
          },
          logs: {
            orderBy: { createdAt: "desc" },
            take: 15,
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      getStockFreezeSummary({
        role: actor.role,
        staffId: actor.id,
        storeId: actor.storeId || undefined,
      }),
    ]);

    // Enrich every item with live Physical / Reserved / Available stock from StoreInventory
    const byStore = new Map<string, string[]>();
    for (const reqRow of requests) {
      const list = byStore.get(reqRow.storeId) || [];
      for (const it of reqRow.items) list.push(it.productId);
      byStore.set(reqRow.storeId, list);
    }

    const liveStockByStore = new Map<
      string,
      Awaited<ReturnType<typeof getAvailableStockSummary>>
    >();
    await Promise.all(
      Array.from(byStore.entries()).map(async ([sId, pIds]) => {
        liveStockByStore.set(sId, await getAvailableStockSummary(sId, pIds));
      }),
    );

    const enriched = requests.map((reqRow) => {
      const stockMap = liveStockByStore.get(reqRow.storeId);
      return {
        ...reqRow,
        items: reqRow.items.map((it) => {
          const live = stockMap?.get(it.productId);
          return {
            ...it,
            livePhysicalStock: live?.physicalStock ?? it.physicalStockSnapshot,
            liveReservedStock: live?.reservedStock ?? 0,
            liveAvailableStock: live?.availableStock ?? it.availableStockSnapshot,
          };
        }),
      };
    });

    return NextResponse.json(
      {
        success: true,
        data: enriched,
        summary,
      },
      { headers },
    );
  } catch (err) {
    console.error("[GET /api/stock-freeze] Error:", err);
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to load stock freeze requests.",
      },
      { status: 500, headers },
    );
  }
}

// POST /api/stock-freeze — Submit a multi-product stock freeze request
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const [admin, staff] = await Promise.all([
    getAuthenticatedAdmin(),
    getAuthenticatedStaff(),
  ]);
  const actor = resolveActor(admin, staff);
  if (!actor) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 403, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const body = await request.json();
    const created = await createStockFreezeRequest({
      quotationId: String(body.quotationId || "").trim(),
      items: Array.isArray(body.items) ? body.items : [],
      requestNote: typeof body.requestNote === "string" ? body.requestNote : undefined,
      actor,
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Stock freeze request ${created.requestNumber} submitted for Super Admin approval.`,
        data: created,
      },
      { status: 201, headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : "Failed to submit stock freeze request.",
      },
      { status: 400, headers },
    );
  }
}
