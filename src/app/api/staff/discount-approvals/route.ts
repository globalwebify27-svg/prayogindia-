import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";
import {
  evaluateLineDiscount,
  DiscountApprovalItemSnapshot,
} from "@/lib/discountGuard";
import { SalesChannel } from "@prisma/client";

export const dynamic = "force-dynamic";

// GET /api/staff/discount-approvals
// - Salesman / Cashier / Kiosk: strictly their OWN requests
// - STORE_MANAGER: read-only view of all requests for their OWN store
// - SUPER_ADMIN / REGIONAL_MANAGER: optional ?storeId= filter (defaults to all)
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const session = await getStaffOrAdminSession();

  if (!session) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Staff login required." },
      { status: 401, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: true, data: [] },
      { headers },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");
    const requestedStore = searchParams.get("storeId")?.trim().toUpperCase();

    let where: Record<string, unknown> = { staffUserId: session.id };

    if (scope === "store") {
      if (session.role === "STORE_MANAGER") {
        if (!session.storeId) {
          return NextResponse.json(
            { success: true, data: [], pendingCount: 0 },
            { headers },
          );
        }
        where = {
          OR: [
            { storeId: session.storeId },
            { staffUser: { storeId: session.storeId } },
          ],
        };
      } else if (
        session.role === "SUPER_ADMIN" ||
        session.role === "REGIONAL_MANAGER"
      ) {
        if (requestedStore && requestedStore !== "ALL") {
          const storeRec = await db.store.findFirst({
            where: {
              OR: [{ id: requestedStore }, { code: requestedStore }],
            },
            select: { id: true },
          });
          where = storeRec
            ? {
                OR: [
                  { storeId: storeRec.id },
                  { staffUser: { storeId: storeRec.id } },
                ],
              }
            : { id: "__none__" };
        } else {
          where = {};
        }
      }
    }

    const requests = await db.discountApprovalRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        staffUser: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            store: { select: { id: true, code: true, name: true } },
          },
        },
        reviewedBy: { select: { id: true, name: true, role: true } },
      },
    });

    const pendingCount = requests.filter((r) => r.status === "PENDING").length;

    return NextResponse.json(
      { success: true, data: requests, pendingCount, role: session.role },
      { headers },
    );
  } catch (err) {
    console.error("GET /api/staff/discount-approvals error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load discount approval requests." },
      { status: 500, headers },
    );
  }
}

// POST /api/staff/discount-approvals — salesman requests SUPER_ADMIN approval for below-floor price
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const session = await getStaffOrAdminSession();

  if (!session) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Staff login required." },
      { status: 401, headers },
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
    const customerName = String(body.customerName || "Walk-in Customer").trim();
    const customerPhone = String(body.customerPhone || "").trim();
    const customerId =
      typeof body.customerId === "string" && body.customerId.trim()
        ? body.customerId.trim()
        : null;
    const reason = String(body.reason || "").trim();
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!reason || reason.length < 5) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Please provide a brief reason (at least 5 characters) for the Super Admin.",
        },
        { status: 400, headers },
      );
    }

    if (rawItems.length === 0) {
      return NextResponse.json(
        { success: false, message: "At least one product item is required." },
        { status: 400, headers },
      );
    }

    const requestedChannel = String(body.salesChannel || "PHONE_CALL").toUpperCase();
    const salesChannel: SalesChannel =
      requestedChannel === "WALK_IN"
        ? SalesChannel.WALK_IN
        : requestedChannel === "B2B"
          ? SalesChannel.B2B
          : SalesChannel.PHONE_CALL;

    const productIds = rawItems
      .map((i: { productId?: string }) => String(i.productId || ""))
      .filter(Boolean);

    const dbProducts = await db.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        name: true,
        sku: true,
        price: true,
        purchasePrice: true,
        minSellingPrice: true,
      },
    });
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    const snapshots: DiscountApprovalItemSnapshot[] = [];
    for (const rawItem of rawItems) {
      const prod = productMap.get(String(rawItem.productId || ""));
      if (!prod) continue;

      const evaluation = evaluateLineDiscount({
        listPrice: prod.price,
        discountPct: Number(rawItem.discountPct) || 0,
        quantity: Number(rawItem.quantity) || 1,
        purchasePrice: prod.purchasePrice,
        minSellingPrice: prod.minSellingPrice,
      });

      snapshots.push({
        productId: prod.id,
        variantId: rawItem.variantId ? String(rawItem.variantId) : null,
        productName: prod.name,
        productSku: prod.sku,
        quantity: evaluation.quantity,
        originalUnitPrice: evaluation.listPrice,
        purchasePrice: evaluation.purchasePrice,
        minSellingPrice: evaluation.floorPrice,
        discountPct: evaluation.discountPct,
        requestedUnitPrice: evaluation.discountedUnitPrice,
        estimatedLineProfit: evaluation.lineNetProfit,
      });
    }

    if (snapshots.length === 0) {
      return NextResponse.json(
        { success: false, message: "No valid products found in request." },
        { status: 400, headers },
      );
    }

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    const created = await db.discountApprovalRequest.create({
      data: {
        storeId: session.storeId || null,
        staffUserId: session.id,
        salesChannel,
        customerId,
        customerName,
        customerPhone,
        itemsJson: snapshots as unknown as object,
        reason,
        status: "PENDING",
        expiresAt,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Approval request sent to Super Admin.",
        data: created,
      },
      { status: 201, headers },
    );
  } catch (err) {
    console.error("POST /api/staff/discount-approvals error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to submit approval request." },
      { status: 500, headers },
    );
  }
}
