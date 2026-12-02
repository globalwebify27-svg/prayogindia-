import { NextResponse } from "next/server";
import { hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { db } from "@/lib/db";
import { getSecurityHeaders } from "@/lib/security";
import { adjustStoreInventory, getInventoryTransactions, TransactionType } from "@/lib/inventoryEngine";
import { StoreId } from "@/data/storeConfig";
import { recordAuditLog } from "@/lib/auditLogger";
import { resolveCanonicalCategoryPair } from "@/lib/categoryResolver";

// GET /api/store/inventory - Store-scoped Inventory + Movement History
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Staff session required." },
      { status: 401, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const requestedStore = searchParams.get("storeId");

  if (requestedStore && !hasStoreAccess(staff, requestedStore)) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden: Cannot access other stores inventory.",
      },
      { status: 403, headers },
    );
  }

  const effectiveTarget =
    staff.role === "SUPER_ADMIN" || staff.role === "REGIONAL_MANAGER"
      ? requestedStore || staff.storeCode || staff.storeId || "RANCHI"
      : staff.storeId || staff.storeCode || "RANCHI";

  const dbStore = await db.store.findFirst({
    where: {
      OR: [{ id: effectiveTarget }, { code: effectiveTarget.toUpperCase() }],
    },
  });

  if (!dbStore) {
    return NextResponse.json(
      { success: false, message: "Store not found." },
      { status: 404, headers },
    );
  }

  const activeStoreCode = dbStore.code.toUpperCase();
  const isCentral = Boolean(dbStore.isCentralHub || activeStoreCode === "RANCHI");

  const [invRows, settingsRows, transactions] = await Promise.all([
    db.storeInventory.findMany({
      where: { storeId: dbStore.id },
      include: {
        product: {
          include: {
            category: {
              select: {
                name: true,
                slug: true,
                parent: { select: { name: true, slug: true } },
              },
            },
            images: {
              select: { imageUrl: true },
              orderBy: { sortOrder: "asc" },
              take: 1,
            },
          },
        },
      },
      orderBy: { availableQuantity: "asc" },
    }),
    db.storeProductSettings.findMany({
      where: { storeId: dbStore.id },
    }),
    getInventoryTransactions({
      storeId: dbStore.id as StoreId,
      limit: 50,
    }),
  ]);

  const settingsMap = new Map(settingsRows.map((s) => [s.productId, s]));

  const storeInventory = invRows
    .filter((inv) => {
      const s = settingsMap.get(inv.productId);
      return s ? s.isEnabled && s.isVisible : true;
    })
    .map((inv) => {
      const s = settingsMap.get(inv.productId);
      const rawSpecs =
        inv.product.specifications && typeof inv.product.specifications === "object"
          ? (inv.product.specifications as Record<string, unknown>)
          : {};
      const prodCat = inv.product.category as
        | { name?: string; slug?: string; parent?: { name: string; slug: string } | null }
        | null
        | undefined;
      const resolvedCat = resolveCanonicalCategoryPair(
        prodCat?.name,
        typeof rawSpecs._subcategory === "string" ? rawSpecs._subcategory : "",
        prodCat?.parent || null,
      );
      return {
        id: inv.product.id,
        name: inv.product.name,
        sku: inv.product.sku,
        description: inv.product.description,
        category: resolvedCat.categoryName,
        subcategory: resolvedCat.subcategory,
        price: inv.product.price,
        mrp: inv.product.mrp ?? inv.product.price,
        brand: inv.product.brand,
        gstRate: inv.product.gstRate ?? 18,
        image: (inv.product.images as Array<{ imageUrl: string }>)?.[0]?.imageUrl ?? "",
        storeCode: activeStoreCode,
        isCentralInventory: isCentral,
        localStock: inv.availableQuantity,
        quantity: inv.quantity,
        reservedQuantity: inv.reservedQuantity,
        reorderThreshold: s?.reorderLevel ?? inv.reorderLevel,
        lowStockThreshold: inv.lowStockThreshold,
        status:
          inv.availableQuantity === 0
            ? "Out of Stock"
            : inv.availableQuantity <= inv.lowStockThreshold
              ? "Low Stock"
              : "Optimal",
        dbStatus: inv.status,
        updatedAt: inv.updatedAt.toISOString(),
      };
    });

  return NextResponse.json(
    {
      success: true,
      store: activeStoreCode,
      storeId: dbStore.id,
      storeName: dbStore.name,
      storeStatus: dbStore.status,
      isCentralInventory: isCentral,
      data: {
        items: storeInventory,
        totalUnits: storeInventory.reduce((acc, curr) => acc + curr.quantity, 0),
        lowStockCount: storeInventory.filter((i) => i.status === "Low Stock").length,
        outOfStockCount: storeInventory.filter((i) => i.status === "Out of Stock").length,
        transactions,
      },
    },
    { headers },
  );
}

// POST /api/store/inventory - Store Manager Stock Adjustment (Strictly blocked for Salesmen & other stores)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (
    !staff ||
    (staff.role !== "STORE_MANAGER" &&
      staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER")
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Only Store Managers or Admins can adjust store inventory.",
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
      reason = "Store Manager Adjustment",
    } = body;

    if (rawStoreId && !hasStoreAccess(staff, String(rawStoreId))) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: Cannot adjust inventory for another store.",
        },
        { status: 403, headers },
      );
    }

    const effectiveStore =
      staff.role === "STORE_MANAGER"
        ? staff.storeId || staff.storeCode || "ranchi"
        : rawStoreId || staff.storeId || staff.storeCode || "ranchi";

    if (!productId || typeof quantityChange !== "number" || quantityChange === 0) {
      return NextResponse.json(
        { success: false, message: "productId and non-zero quantityChange are required." },
        { status: 400, headers },
      );
    }

    const result = await adjustStoreInventory({
      storeId: effectiveStore.toLowerCase(),
      productId: String(productId),
      quantityChange,
      transactionType: transactionType as TransactionType,
      reason: String(reason),
      userId: staff.id,
      deviceId: staff.deviceId || "MANAGER-PORTAL",
    });

    if (result.success) {
      await recordAuditLog({
        actionCategory: "INVENTORY",
        action: `STORE_INVENTORY_${transactionType}`,
        entityType: "ProductInventory",
        entityId: String(productId),
        description: `Store Manager adjusted inventory by ${quantityChange > 0 ? "+" : ""}${quantityChange} (${reason})`,
        actor: staff,
        storeId: staff.storeId,
        req: request,
      });
    }

    return NextResponse.json(
      {
        success: result.success,
        message: result.message,
        data: result,
      },
      { status: result.success ? 200 : 400, headers },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to adjust inventory.";
    return NextResponse.json({ success: false, message: msg }, { status: 500, headers });
  }
}
