import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import {
  getMultiStoreInventoryMatrix,
  getStoreInventory,
  adjustStoreInventory,
  getInventoryTransactions,
  TransactionType,
} from "@/lib/inventoryEngine";
import { StoreId } from "@/data/storeConfig";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";

// GET /api/admin/inventory - Multi-Store Matrix & Audit Trail (strictly store-scoped for Managers)
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (
    !staff ||
    (staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER" &&
      staff.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Admin or Manager access required.",
      },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode"); // 'matrix' | 'store' | 'transactions'
  const storeIdParam = searchParams.get("storeId");
  const effectiveStore =
    staff.role === "STORE_MANAGER"
      ? staff.storeCode || staff.storeId || "ranchi"
      : storeIdParam || staff.storeCode || "ranchi";
  const storeId = effectiveStore.toLowerCase() as StoreId;
  const q = searchParams.get("q")?.toLowerCase().trim() || "";

  // Enforce strict cross-store isolation for Store Managers & Regional Managers
  if (storeIdParam && !hasStoreAccess(staff, storeIdParam)) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. You cannot view inventory for another store.",
      },
      { status: 403, headers },
    );
  }

  // 1. Audit Trail Transactions Log
  if (mode === "transactions") {
    const filterStore =
      staff.role === "STORE_MANAGER"
        ? (staff.storeCode || staff.storeId || "ranchi").toLowerCase()
        : storeIdParam?.toLowerCase();

    const transactions = await getInventoryTransactions({
      storeId: filterStore as StoreId | undefined,
      transactionType:
        (searchParams.get("type") as TransactionType) || undefined,
      limit: parseInt(searchParams.get("limit") || "100", 10),
    });

    return NextResponse.json(
      {
        success: true,
        data: transactions,
        total: transactions.length,
      },
      { headers },
    );
  }

  // 2. Single Store View (Default for STORE_MANAGER)
  if (mode === "store" || staff.role === "STORE_MANAGER") {
    let items = await getStoreInventory(storeId);
    if (q) {
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.sku.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q),
      );
    }

    return NextResponse.json(
      {
        success: true,
        storeId,
        data: {
          items,
          totalUnits: items.reduce((sum, item) => sum + item.quantity, 0),
          lowStockCount: items.filter((i) => i.status === "LOW_STOCK").length,
          outOfStockCount: items.filter((i) => i.status === "OUT_OF_STOCK")
            .length,
        },
      },
      { headers },
    );
  }

  // 3. Multi-Store Matrix View (SUPER_ADMIN & REGIONAL_MANAGER)
  let matrix = await getMultiStoreInventoryMatrix();
  if (q) {
    matrix = matrix.filter(
      (m) =>
        (m?.name && m.name.toLowerCase().includes(q)) ||
        (m?.sku && m.sku.toLowerCase().includes(q)),
    );
  }

  const dbStores = await db.store
    .findMany({ select: { code: true }, orderBy: { code: "asc" } })
    .catch(() => []);

  return NextResponse.json(
    {
      success: true,
      availableStores:
        dbStores.length > 0
          ? dbStores.map((s) => s.code.toLowerCase())
          : ["ranchi", "patna", "delhi", "mumbai"],
      totalProducts: matrix.length,
      data: matrix,
    },
    { headers },
  );
}

// PATCH /api/admin/inventory - Store-Specific Stock Adjustment with Audit Trail
export async function PATCH(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (
    !staff ||
    (staff.role !== "SUPER_ADMIN" &&
      staff.role !== "STORE_MANAGER" &&
      staff.role !== "REGIONAL_MANAGER")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Admin or Manager access required.",
      },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      storeId: rawStoreId,
      productId,
      quantityChange,
      transactionType = "ADJUSTMENT",
      reason = "Manual Inventory Adjustment",
    } = body;

    if (rawStoreId && !hasStoreAccess(staff, String(rawStoreId))) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden. You cannot modify inventory for another store.",
        },
        { status: 403, headers },
      );
    }

    const storeId = (
      staff.role === "STORE_MANAGER"
        ? staff.storeCode || staff.storeId || "ranchi"
        : rawStoreId || staff.storeCode || "ranchi"
    ).toLowerCase() as StoreId;

    if (!productId || typeof quantityChange !== "number" || quantityChange === 0) {
      return NextResponse.json(
        { success: false, message: "Invalid productId or quantityChange." },
        { status: 400, headers },
      );
    }

    const result = await adjustStoreInventory({
      storeId,
      productId,
      quantityChange,
      transactionType,
      reason,
      userId: staff.id,
      deviceId: staff.deviceId || "ADMIN-CONSOLE",
    });

    if (result.success) {
      try {
        const dbStore = await db.store.findFirst({
          where: { OR: [{ code: storeId.toUpperCase() }, { id: storeId }] },
        });
        const dbProduct = await db.product.findFirst({
          where: { OR: [{ id: productId }, { sku: productId }] },
        });
        if (dbStore && dbProduct) {
          await recordAuditLog({
            actionCategory: "INVENTORY",
            action: `INVENTORY_ADJUST_${transactionType}`,
            entityType: "ProductInventory",
            entityId: dbProduct.id,
            description: `Inventory adjusted by ${quantityChange > 0 ? "+" : ""}${quantityChange} for ${dbProduct.name} (${dbProduct.sku}) in ${dbStore.name}. Reason: ${reason || "Manual adjustment"}`,
            actor: staff,
            storeId: dbStore.id,
            metadata: {
              transactionType,
              quantityChange,
              reason: reason || null,
            },
            req: request,
          });
        }
      } catch (auditErr) {
        console.warn("Audit log write skipped:", auditErr);
      }
    }

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result,
      },
      { status: result.success ? 200 : 400, headers },
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to adjust inventory";
    return NextResponse.json(
      {
        success: false,
        message,
      },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
  return PATCH(request);
}
