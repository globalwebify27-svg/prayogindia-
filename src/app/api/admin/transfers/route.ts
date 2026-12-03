import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  getStockTransfers,
  createStockTransferRequest,
  updateStockTransferStatus,
  resolveStoreRecord,
  TransferStatus,
} from "@/lib/inventoryEngine";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { recordAuditLog } from "@/lib/auditLogger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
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
        { success: false, message: "Forbidden: insufficient privileges" },
        { status: 403 },
      );
    }

    const [transfers, stores] = await Promise.all([
      getStockTransfers(),
      db.store.findMany({
        select: { id: true, code: true, name: true, city: true, status: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const storeNameByKey = new Map<string, string>();
    for (const s of stores) {
      storeNameByKey.set(s.id, s.name);
      storeNameByKey.set(s.code.toLowerCase(), s.name);
    }

    const scopedTransfers = (
      staff.role === "STORE_MANAGER"
        ? transfers.filter(
            (t) =>
              hasStoreAccess(staff, t.sourceStoreId) ||
              hasStoreAccess(staff, t.destinationStoreId),
          )
        : transfers
    ).map((t) => {
      const firstItem = t.items?.[0];
      const totalQty = (t.items || []).reduce(
        (sum, item) => sum + (Number(item.quantity) || 0),
        0,
      );
      const srcName =
        storeNameByKey.get(String(t.sourceStoreId).toLowerCase()) ||
        storeNameByKey.get(String(t.sourceStoreId)) ||
        String(t.sourceStoreId || "").toUpperCase();
      const destName =
        storeNameByKey.get(String(t.destinationStoreId).toLowerCase()) ||
        storeNameByKey.get(String(t.destinationStoreId)) ||
        String(t.destinationStoreId || "").toUpperCase();

      return {
        ...t,
        sourceStoreName: srcName,
        destinationStoreName: destName,
        productName:
          t.items && t.items.length > 1
            ? `${firstItem?.productName || "Item"} (+${t.items.length - 1} more)`
            : firstItem?.productName || "Stock Transfer",
        sku: firstItem?.sku || "",
        quantity: totalQty,
        dispatchedAt: t.createdAt
          ? new Date(t.createdAt).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            })
          : "",
      };
    });

    return NextResponse.json({
      success: true,
      data: scopedTransfers,
      stores: stores.map((s) => ({
        id: s.code.toLowerCase(),
        dbId: s.id,
        code: s.code,
        name: s.name,
        city: s.city,
        status: s.status,
      })),
    });
  } catch (error) {
    console.error("GET /api/admin/transfers failed:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch stock transfers" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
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
        { success: false, message: "Forbidden: insufficient role" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { sourceStoreId, destinationStoreId, items, notes } = body || {};

    if (!sourceStoreId || !destinationStoreId) {
      return NextResponse.json(
        { success: false, message: "Source and destination store IDs are required" },
        { status: 400 },
      );
    }

    const [srcStore, destStore] = await Promise.all([
      resolveStoreRecord(String(sourceStoreId)),
      resolveStoreRecord(String(destinationStoreId)),
    ]);

    if (!srcStore || !destStore) {
      return NextResponse.json(
        { success: false, message: "Invalid source or destination store specified" },
        { status: 404 },
      );
    }

    if (srcStore.id === destStore.id) {
      return NextResponse.json(
        { success: false, message: "Source and destination store must be different" },
        { status: 400 },
      );
    }

    if (
      staff.role === "STORE_MANAGER" &&
      !hasStoreAccess(staff, destStore.code) &&
      !hasStoreAccess(staff, srcStore.code)
    ) {
      return NextResponse.json(
        { success: false, message: "Forbidden: cannot create transfer for another store" },
        { status: 403 },
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: "Transfer must contain at least one item" },
        { status: 400 },
      );
    }

    const sanitizedItems = (items as Array<{ productId?: unknown; quantity?: unknown }>).map((i) => ({
      productId: String(i.productId || ""),
      quantity: Number(i.quantity),
    }));

    if (
      sanitizedItems.some(
        (i) => !i.productId || !Number.isInteger(i.quantity) || i.quantity <= 0,
      )
    ) {
      return NextResponse.json(
        { success: false, message: "All transfer items require a valid productId and positive integer quantity" },
        { status: 400 },
      );
    }

    const result = await createStockTransferRequest({
      sourceStoreId: srcStore.code,
      destinationStoreId: destStore.code,
      items: sanitizedItems,
      userId: staff.id,
      notes,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.message },
        { status: 400 },
      );
    }

    if (result.transfer) {
      await recordAuditLog({
        actionCategory: "INVENTORY",
        action: "ADMIN_STOCK_TRANSFER_CREATED",
        entityType: "StockTransfer",
        entityId: result.transfer.id,
        description: `Transfer ${result.transfer.transferNumber} (${srcStore.code} -> ${destStore.code}) created by ${staff.name}`,
        actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
        storeId: srcStore.id,
        req: request,
      });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      transfer: result.transfer,
    });
  } catch (error) {
    console.error("POST /api/admin/transfers failed:", error);
    return NextResponse.json(
      { success: false, message: "Failed to create stock transfer" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, message: "Authentication required" },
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
        { success: false, message: "Forbidden: insufficient privileges" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { transferId, status, notes } = body || {};

    if (!transferId || !status) {
      return NextResponse.json(
        { success: false, message: "transferId and status are required" },
        { status: 400 },
      );
    }

    const validStatuses: TransferStatus[] = [
      "APPROVED",
      "DISPATCHED",
      "IN_TRANSIT",
      "RECEIVED",
      "CANCELLED",
    ];
    const targetStatus = String(status).toUpperCase() as TransferStatus;

    if (!validStatuses.includes(targetStatus)) {
      return NextResponse.json(
        { success: false, message: `Invalid status '${status}'` },
        { status: 400 },
      );
    }

    const dbTransfer = await db.stockTransfer.findUnique({
      where: { id: String(transferId) },
      include: {
        sourceStore: { select: { id: true, code: true } },
        destinationStore: { select: { id: true, code: true } },
      },
    });

    if (!dbTransfer) {
      return NextResponse.json(
        { success: false, message: `Transfer '${transferId}' not found` },
        { status: 404 },
      );
    }

    const isCentralAdmin = hasRequiredRole(
      staff,
      "SUPER_ADMIN",
      "REGIONAL_MANAGER",
    );

    if (!isCentralAdmin) {
      const canSrc = hasStoreAccess(staff, dbTransfer.sourceStore.code);
      const canDest = hasStoreAccess(staff, dbTransfer.destinationStore.code);
      if (targetStatus === "RECEIVED" && !canDest) {
        return NextResponse.json(
          { success: false, message: "Forbidden: only destination store can mark RECEIVED" },
          { status: 403 },
        );
      }
      if (
        (targetStatus === "APPROVED" ||
          targetStatus === "DISPATCHED" ||
          targetStatus === "IN_TRANSIT") &&
        !canSrc
      ) {
        return NextResponse.json(
          { success: false, message: "Forbidden: only source store or central admin can approve/dispatch" },
          { status: 403 },
        );
      }
      if (targetStatus === "CANCELLED" && !canSrc && !canDest) {
        return NextResponse.json(
          { success: false, message: "Forbidden" },
          { status: 403 },
        );
      }
    }

    const result = await updateStockTransferStatus({
      transferId: dbTransfer.id,
      status: targetStatus,
      userId: staff.id,
      notes,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, message: result.message },
        { status: 400 },
      );
    }

    await recordAuditLog({
      actionCategory: "INVENTORY",
      action: `ADMIN_STOCK_TRANSFER_${targetStatus}`,
      entityType: "StockTransfer",
      entityId: dbTransfer.id,
      description: `Transfer ${dbTransfer.transferNumber} updated to ${targetStatus} by ${staff.name}`,
      actor: { id: staff.id, name: staff.name, email: staff.email, role: staff.role },
      storeId: dbTransfer.sourceStore.id,
      req: request,
    });

    return NextResponse.json({
      success: true,
      message: result.message,
      transfer: result.transfer,
    });
  } catch (error) {
    console.error("PATCH /api/admin/transfers failed:", error);
    return NextResponse.json(
      { success: false, message: "Failed to update transfer status" },
      { status: 500 },
    );
  }
}
