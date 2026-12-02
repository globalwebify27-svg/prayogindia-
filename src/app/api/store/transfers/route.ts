import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import {
  createStockTransferRequest,
  getStockTransfers,
  resolveStoreRecord,
  updateStockTransferStatus,
  TransferStatus,
} from "@/lib/inventoryEngine";
import { recordAuditLog } from "@/lib/auditLogger";

export const dynamic = "force-dynamic";

/**
 * GET /api/store/transfers
 * Returns inter-store stock transfers involving the requested (and authorized) store.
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
        { success: false, error: "Forbidden: insufficient role for transfers" },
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
        { success: false, error: "Forbidden: cross-store transfer access denied" },
        { status: 403 },
      );
    }

    const [allTransfers, allStores] = await Promise.all([
      getStockTransfers(),
      db.store.findMany({
        select: { id: true, code: true, name: true, city: true, status: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const storeCodeMap: Record<string, { code: string; name: string }> = {};
    allStores.forEach((s) => {
      storeCodeMap[s.code.toLowerCase()] = { code: s.code, name: s.name };
    });

    const targetCodeLower = storeRecord.code.toLowerCase();
    const scoped = allTransfers
      .filter(
        (t) =>
          (t.sourceStoreId || "").toLowerCase() === targetCodeLower ||
          (t.destinationStoreId || "").toLowerCase() === targetCodeLower,
      )
      .map((t) => ({
        ...t,
        sourceStoreName:
          storeCodeMap[(t.sourceStoreId || "").toLowerCase()]?.name ||
          t.sourceStoreId.toUpperCase(),
        destinationStoreName:
          storeCodeMap[(t.destinationStoreId || "").toLowerCase()]?.name ||
          t.destinationStoreId.toUpperCase(),
      }));

    return NextResponse.json({
      success: true,
      store: storeRecord.code,
      storeRecord: {
        id: storeRecord.id,
        code: storeRecord.code,
        name: storeRecord.name,
      },
      availableStores: allStores,
      data: scoped,
    });
  } catch (error) {
    console.error("GET /api/store/transfers failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store transfers" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/store/transfers
 * Creates a real stock transfer request in PostgreSQL via createStockTransferRequest.
 */
export async function POST(req: NextRequest) {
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
        { success: false, error: "Forbidden: only Store Managers or Admins can request transfers" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { sourceStoreId, destinationStoreId, items, notes } = body || {};

    const isMultiStoreAdmin = hasRequiredRole(
      staff,
      "SUPER_ADMIN",
      "REGIONAL_MANAGER",
    );

    const destInput = isMultiStoreAdmin
      ? String(destinationStoreId || staff.storeCode || "").trim()
      : String(staff.storeCode || "").trim();

    if (!sourceStoreId || !destInput) {
      return NextResponse.json(
        { success: false, error: "Source store and destination store are required" },
        { status: 400 },
      );
    }

    const [sourceStore, destStore] = await Promise.all([
      resolveStoreRecord(String(sourceStoreId)),
      resolveStoreRecord(destInput),
    ]);

    if (!sourceStore || !destStore) {
      return NextResponse.json(
        { success: false, error: "Invalid source or destination store" },
        { status: 404 },
      );
    }

    if (sourceStore.id === destStore.id) {
      return NextResponse.json(
        { success: false, error: "Source and destination store must be different" },
        { status: 400 },
      );
    }

    if (
      !hasStoreAccess(staff, destStore.code) &&
      !hasStoreAccess(staff, sourceStore.code)
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden: cannot initiate transfer for another store" },
        { status: 403 },
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "At least one transfer item is required" },
        { status: 400 },
      );
    }

    const resolvedItems: Array<{ productId: string; quantity: number }> = [];
    for (const item of items) {
      const qty = Number(item?.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return NextResponse.json(
          { success: false, error: "Transfer item quantities must be positive whole numbers" },
          { status: 400 },
        );
      }

      let productId = item?.productId ? String(item.productId).trim() : "";
      if (productId) {
        const byId = await db.product.findFirst({
          where: { OR: [{ id: productId }, { sku: productId }] },
          select: { id: true },
        });
        if (!byId && item?.sku) {
          const bySku = await db.product.findUnique({
            where: { sku: String(item.sku).trim() },
            select: { id: true },
          });
          productId = bySku?.id || "";
        } else {
          productId = byId?.id || "";
        }
      } else if (item?.sku) {
        const bySku = await db.product.findUnique({
          where: { sku: String(item.sku).trim() },
          select: { id: true },
        });
        productId = bySku?.id || "";
      }

      if (!productId) {
        return NextResponse.json(
          { success: false, error: `Product not found (${item?.productId || item?.sku})` },
          { status: 404 },
        );
      }

      resolvedItems.push({ productId, quantity: qty });
    }

    const result = await createStockTransferRequest({
      sourceStoreId: sourceStore.code,
      destinationStoreId: destStore.code,
      items: resolvedItems,
      userId: staff.id,
      notes: notes ? String(notes).trim() : undefined,
    });

    if (!result.success || !result.transfer) {
      return NextResponse.json(
        { success: false, error: result.message || "Failed to create transfer request" },
        { status: 400 },
      );
    }

    await recordAuditLog({
      actionCategory: "INVENTORY",
      action: "STOCK_TRANSFER_REQUESTED",
      entityType: "StockTransfer",
      entityId: result.transfer.id,
      description: `Transfer ${result.transfer.transferNumber} requested (${sourceStore.code} -> ${destStore.code})`,
      actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
      storeId: destStore.id,
      newValue: {
        transferNumber: result.transfer.transferNumber,
        sourceStoreCode: sourceStore.code,
        destinationStoreCode: destStore.code,
        itemsCount: resolvedItems.length,
      },
      req,
    });

    return NextResponse.json(
      {
        success: true,
        message: result.message,
        data: result.transfer,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/store/transfers failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to submit transfer request" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/store/transfers
 * Advances transfer workflow in DB with strict source/destination authorization checks:
 * - Destination Store Manager (or Admin) can confirm RECEIVED
 * - Source Store Manager (or Admin) can APPROVED / DISPATCHED / IN_TRANSIT
 */
export async function PATCH(req: NextRequest) {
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
        { success: false, error: "Forbidden: insufficient role" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { transferId, status, notes } = body || {};

    if (!transferId || !status) {
      return NextResponse.json(
        { success: false, error: "transferId and status are required" },
        { status: 400 },
      );
    }

    const targetStatus = String(status).toUpperCase() as TransferStatus;
    const validStatuses: TransferStatus[] = [
      "APPROVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "RECEIVED",
      "CANCELLED",
    ];
    if (!validStatuses.includes(targetStatus)) {
      return NextResponse.json(
        { success: false, error: `Invalid transfer status '${status}'` },
        { status: 400 },
      );
    }

    const dbTransfer = await db.stockTransfer.findUnique({
      where: { id: String(transferId) },
      include: {
        sourceStore: { select: { id: true, code: true, name: true } },
        destinationStore: { select: { id: true, code: true, name: true } },
      },
    });

    if (!dbTransfer) {
      return NextResponse.json(
        { success: false, error: `Transfer '${transferId}' not found` },
        { status: 404 },
      );
    }

    const isAdmin = hasRequiredRole(
      staff,
      "SUPER_ADMIN",
      "REGIONAL_MANAGER",
    );

    if (!isAdmin) {
      const canAccessSource = hasStoreAccess(staff, dbTransfer.sourceStore.code);
      const canAccessDest = hasStoreAccess(staff, dbTransfer.destinationStore.code);

      if (targetStatus === "RECEIVED" && !canAccessDest) {
        return NextResponse.json(
          {
            success: false,
            error: "Only the destination store manager can mark stock as RECEIVED.",
          },
          { status: 403 },
        );
      }

      if (
        (targetStatus === "APPROVED" ||
          targetStatus === "DISPATCHED" ||
          targetStatus === "IN_TRANSIT") &&
        !canAccessSource
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Only the source store manager or central operations can approve/dispatch transfers.",
          },
          { status: 403 },
        );
      }

      if (targetStatus === "CANCELLED" && !canAccessSource && !canAccessDest) {
        return NextResponse.json(
          { success: false, error: "Forbidden: cross-store transfer cancellation denied" },
          { status: 403 },
        );
      }
    }

    const result = await updateStockTransferStatus({
      transferId: dbTransfer.id,
      status: targetStatus,
      userId: staff.id,
      notes: notes ? String(notes).trim() : undefined,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.message },
        { status: 400 },
      );
    }

    await recordAuditLog({
      actionCategory: "INVENTORY",
      action: `STOCK_TRANSFER_${targetStatus}`,
      entityType: "StockTransfer",
      entityId: dbTransfer.id,
      description: `Transfer ${dbTransfer.transferNumber} marked ${targetStatus} by ${staff.name}`,
      actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
      storeId:
        targetStatus === "RECEIVED"
          ? dbTransfer.destinationStore.id
          : dbTransfer.sourceStore.id,
      req,
    });

    return NextResponse.json({
      success: true,
      message: result.message,
      data: result.transfer,
    });
  } catch (error) {
    console.error("PATCH /api/store/transfers failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update transfer status" },
      { status: 500 },
    );
  }
}
