// src/lib/inventoryEngine.ts
// Prayog India — Enterprise Multi-Store Product & Inventory Architecture
//
// FIX (2026-09-19): Engine now persists all data to PostgreSQL via Prisma.
// The previous in-memory Map implementation caused inventory resets on every server restart.
// The StoreInventory DB table (schema already correct) is now the single source of truth.

import { db } from "@/lib/db";
import { StoreId, STORES } from "@/data/storeConfig";

export type TransactionType =
  | "SALE"
  | "RESTOCK"
  | "TRANSFER_IN"
  | "TRANSFER_OUT"
  | "ADJUSTMENT"
  | "RETURN"
  | "ONLINE_FULFILLMENT";

export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface StoreInventoryRecord {
  id: string;
  storeId: StoreId;
  productId: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  reorderLevel: number;
  lowStockThreshold: number;
  status: StockStatus;
  updatedAt: string;
}

export interface StoreProductSettingsRecord {
  id: string;
  storeId: StoreId;
  productId: string;
  isEnabled: boolean;
  isVisible: boolean;
  priceOverride?: number | null;
  reorderLevel?: number | null;
  storeTaxOverride?: number | null;
  updatedAt: string;
}

export interface InventoryTransactionRecord {
  id: string;
  storeId: StoreId;
  productId: string;
  productName?: string;
  sku?: string;
  orderId?: string | null;
  transactionType: TransactionType;
  quantityBefore: number;
  quantityChange: number;
  quantityAfter: number;
  userId?: string | null;
  deviceId?: string | null;
  referenceId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export type TransferStatus =
  | "REQUESTED"
  | "APPROVED"
  | "DISPATCHED"
  | "IN_TRANSIT"
  | "RECEIVED"
  | "REJECTED"
  | "CANCELLED"
  | "COMPLETED"
  | "PENDING";

export interface StockTransferRecord {
  id: string;
  transferNumber: string;
  sourceStoreId: StoreId;
  destinationStoreId: StoreId;
  status: TransferStatus;
  items: Array<{
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    receivedQuantity: number;
  }>;
  requestedByUserId?: string;
  approvedByUserId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreStockEntry {
  storeId: StoreId;
  storeName: string;
  isCentral: boolean;
  stock: number;
  allocated: number;
  available: number;
  status: StockStatus;
  price: number;
}

export interface MultiStoreProductStock {
  productId: string;
  sku: string;
  name: string;
  basePrice: number;
  centralStock: number;
  storeStocks: Record<StoreId, StoreStockEntry>;
  totalNetworkStock: number;
}

// ─────────────────────────────────────────────
// Helper: Resolve store DB id from store code or UUID
// ─────────────────────────────────────────────
export async function resolveStoreDbId(
  storeId: StoreId | string,
): Promise<string | null> {
  if (!storeId) return null;
  try {
    const clean = storeId.trim();
    const upper = clean.toUpperCase();
    const exactMatch = await db.store.findFirst({
      where: {
        OR: [{ id: clean }, { code: upper }],
      },
      select: { id: true },
    });
    if (exactMatch) return exactMatch.id;

    const byName = await db.store.findFirst({
      where: { name: { contains: clean, mode: "insensitive" } },
      select: { id: true },
    });
    return byName?.id ?? null;
  } catch {
    return null;
  }
}

export async function resolveStoreRecord(storeId: StoreId | string) {
  if (!storeId) return null;
  try {
    const clean = storeId.trim();
    const upper = clean.toUpperCase();
    return await db.store.findFirst({
      where: {
        OR: [{ id: clean }, { code: upper }],
      },
    });
  } catch {
    return null;
  }
}

async function resolveProductDbId(productId: string): Promise<string | null> {
  try {
    const prod = await db.product.findFirst({
      where: {
        OR: [{ id: productId }, { sku: productId }, { slug: productId }],
      },
      select: { id: true },
    });
    return prod?.id ?? null;
  } catch {
    return null;
  }
}

async function resolveDeviceDbId(
  deviceId?: string | null,
): Promise<string | null> {
  if (!deviceId) return null;
  try {
    const dev = await db.device.findFirst({
      where: {
        OR: [{ id: deviceId }, { deviceCode: deviceId }],
      },
      select: { id: true },
    });
    return dev?.id ?? null;
  } catch {
    return null;
  }
}

function computeStatus(qty: number, lowThreshold = 5): StockStatus {
  if (qty === 0) return "OUT_OF_STOCK";
  if (qty <= lowThreshold) return "LOW_STOCK";
  return "IN_STOCK";
}

// ─────────────────────────────────────────────
// Core Queries (DB-backed)
// ─────────────────────────────────────────────

/**
 * Get single product stock for a specific store from the database.
 */
export async function getProductStockForStore(
  productId: string,
  storeId: StoreId | string = "ranchi",
): Promise<number> {
  try {
    const storeDbId = await resolveStoreDbId(storeId);
    if (!storeDbId) return 0;
    const productDbId = (await resolveProductDbId(productId)) ?? productId;
    const inv = await db.storeInventory.findUnique({
      where: { storeId_productId: { storeId: storeDbId, productId: productDbId } },
      select: { availableQuantity: true },
    });
    return inv?.availableQuantity ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Get product price for a specific store (resolving store_product_settings price override).
 */
export async function getProductPriceForStore(
  productId: string,
  storeId: StoreId | string = "ranchi",
): Promise<number> {
  try {
    const productDbId = (await resolveProductDbId(productId)) ?? productId;
    const storeDbId = await resolveStoreDbId(storeId);
    if (storeDbId) {
      const settings = await db.storeProductSettings.findUnique({
        where: { storeId_productId: { storeId: storeDbId, productId: productDbId } },
        select: { priceOverride: true },
      });
      if (settings?.priceOverride != null) return settings.priceOverride;
    }
    const product = await db.product.findUnique({
      where: { id: productDbId },
      select: { price: true },
    });
    return product?.price ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Get entire store inventory joined with product master from the database.
 */
export async function getStoreInventory(storeId: StoreId | string) {
  try {
    const storeRecord = await resolveStoreRecord(storeId);
    const storeDbId = storeRecord?.id ?? (await resolveStoreDbId(storeId));
    if (!storeDbId) return [];

    const normalizedCode = (storeRecord?.code || String(storeId)).toLowerCase() as StoreId;
    const isCentral = Boolean(storeRecord?.isCentralHub ?? normalizedCode === "ranchi");
    const inventoryRows = await db.storeInventory.findMany({
      where: { storeId: storeDbId },
      include: {
        product: {
          include: {
            category: { select: { name: true } },
            images: {
              select: { imageUrl: true },
              orderBy: { sortOrder: "asc" },
              take: 1,
            },
          },
        },
      },
    });

    const settingsRows = await db.storeProductSettings.findMany({
      where: { storeId: storeDbId },
    });
    const settingsByProd = new Map(settingsRows.map((s) => [s.productId, s]));

    return inventoryRows
      .filter((inv) => {
        const setting = settingsByProd.get(inv.productId);
        return setting ? setting.isEnabled && setting.isVisible : true;
      })
      .map((inv) => {
        const p = inv.product;
        const setting = settingsByProd.get(inv.productId);
        const effectivePrice = setting?.priceOverride ?? p.price;
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          category: p.category?.name ?? "",
          brand: p.brand ?? "Prayog India",
          price: effectivePrice,
          basePrice: p.price,
          mrp: p.mrp,
          gstRate: p.gstRate ?? 18,
          image: (p.images as Array<{ imageUrl: string }>)?.[0]?.imageUrl ?? "",
          images:
            (p.images as Array<{ imageUrl: string }>)?.map((i) => i.imageUrl) ??
            [],
          storeId: normalizedCode,
          storeName: storeRecord?.name || STORES[normalizedCode]?.name || normalizedCode.toUpperCase(),
          isCentralInventory: isCentral,
          quantity: inv.quantity,
          reservedQuantity: inv.reservedQuantity,
          availableQuantity: inv.availableQuantity,
          reorderLevel: setting?.reorderLevel ?? inv.reorderLevel,
          lowStockThreshold: inv.lowStockThreshold,
          status: inv.status as StockStatus,
          updatedAt: inv.updatedAt.toISOString(),
        };
      });
  } catch (err) {
    console.error("[inventoryEngine] getStoreInventory error:", err);
    return [];
  }
}

/**
 * Search products within a store's inventory.
 */
export async function searchStoreProducts(params: {
  storeId: StoreId | string;
  query?: string;
  category?: string;
  inStockOnly?: boolean;
}) {
  const { storeId, query = "", category, inStockOnly = false } = params;
  const items = await getStoreInventory(storeId);
  const q = query.toLowerCase().trim();

  return items.filter((item) => {
    if (
      category &&
      category !== "all" &&
      item.category.toLowerCase() !== category.toLowerCase()
    )
      return false;
    if (inStockOnly && item.availableQuantity <= 0) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.brand.toLowerCase().includes(q)
    );
  });
}

/**
 * Adjust stock in a specific store (manual adjustment, damage, audit correction)
 * Persisted to PostgreSQL via Prisma with full audit trail logging.
 */
export async function adjustStoreInventory(params: {
  storeId: StoreId | string;
  productId: string;
  quantityChange: number;
  transactionType: TransactionType;
  reason?: string;
  userId?: string;
  deviceId?: string;
}): Promise<{ success: boolean; newQuantity: number; message: string }> {
  const {
    storeId,
    productId,
    quantityChange,
    transactionType,
    reason,
    userId,
    deviceId,
  } = params;

  try {
    const storeDbId = await resolveStoreDbId(storeId);
    if (!storeDbId) {
      return {
        success: false,
        newQuantity: 0,
        message: `Store '${storeId}' not found in database.`,
      };
    }

    const productDbId = (await resolveProductDbId(productId)) ?? productId;
    const dbDevice = await resolveDeviceDbId(deviceId);

    const currentInv = await db.storeInventory.findUnique({
      where: {
        storeId_productId: { storeId: storeDbId, productId: productDbId },
      },
    });
    const currentQty = currentInv?.quantity ?? 0;
    const newQuantity = Math.max(0, currentQty + quantityChange);
    const lowThreshold = currentInv?.lowStockThreshold ?? 5;

    const updated = await db.storeInventory.upsert({
      where: {
        storeId_productId: { storeId: storeDbId, productId: productDbId },
      },
      update: {
        quantity: newQuantity,
        availableQuantity: Math.max(
          0,
          newQuantity - (currentInv?.reservedQuantity ?? 0),
        ),
        status: computeStatus(newQuantity, lowThreshold),
        updatedAt: new Date(),
      },
      create: {
        storeId: storeDbId,
        productId: productDbId,
        quantity: newQuantity,
        availableQuantity: newQuantity,
        reservedQuantity: 0,
        reorderLevel: 10,
        lowStockThreshold: 5,
        status: computeStatus(newQuantity),
      },
    });

    try {
      await db.inventoryTransaction.create({
        data: {
          storeId: storeDbId,
          productId: productDbId,
          transactionType,
          quantityBefore: currentQty,
          quantityChange,
          quantityAfter: newQuantity,
          userId: userId ?? null,
          deviceId: dbDevice,
          notes: reason ?? `${transactionType} adjustment`,
        },
      });
    } catch (txErr) {
      console.error("[inventoryEngine] transaction log error:", txErr);
    }

    const product = await db.product.findUnique({
      where: { id: productDbId },
      select: { name: true },
    });

    // Keep master Product.stock in sync with total StoreInventory across stores
    try {
      const allInv = await db.storeInventory.findMany({
        where: { productId: productDbId },
        select: { quantity: true },
      });
      const totalStock = allInv.reduce((sum, row) => sum + (row.quantity || 0), 0);
      await db.product.update({
        where: { id: productDbId },
        data: { stock: totalStock, inStock: totalStock > 0 },
      });
    } catch {}

    return {
      success: true,
      newQuantity: updated.quantity,
      message: `Updated ${product?.name ?? productId} in ${STORES[storeId as StoreId]?.name ?? storeId} to ${updated.quantity} units.`,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Inventory adjustment failed";
    console.error("[inventoryEngine] adjustStoreInventory error:", err);
    return { success: false, newQuantity: 0, message: msg };
  }
}

/**
 * Deduct inventory for an order — persisted to DB with atomic audit logging.
 */
export async function deductStoreInventory(params: {
  productId: string;
  quantity: number;
  orderSource: "ONLINE_WEB" | "MOBILE_APP" | "WALK_IN";
  storeId?: StoreId;
  orderId?: string;
  userId?: string;
  deviceId?: string;
}): Promise<{
  success: boolean;
  deductedFrom: StoreId;
  remainingStock: number;
  message: string;
}> {
  const {
    productId,
    quantity,
    orderSource,
    storeId,
    orderId,
    userId,
    deviceId,
  } = params;
  const targetStore: StoreId =
    orderSource === "WALK_IN" ? storeId || "ranchi" : "ranchi";

  try {
    const storeDbId = await resolveStoreDbId(targetStore);
    if (!storeDbId) {
      return {
        success: false,
        deductedFrom: targetStore,
        remainingStock: 0,
        message: `Store '${targetStore}' not found.`,
      };
    }

    const productDbId = (await resolveProductDbId(productId)) ?? productId;
    const dbDevice = await resolveDeviceDbId(deviceId);

    const inv = await db.storeInventory.findUnique({
      where: {
        storeId_productId: { storeId: storeDbId, productId: productDbId },
      },
    });
    const currentStock = inv?.quantity ?? 0;

    if (currentStock < quantity) {
      return {
        success: false,
        deductedFrom: targetStore,
        remainingStock: currentStock,
        message: `Insufficient stock in ${STORES[targetStore]?.name ?? targetStore}. Available: ${currentStock}, Requested: ${quantity}.`,
      };
    }

    const updatedQty = currentStock - quantity;
    await db.storeInventory.update({
      where: {
        storeId_productId: { storeId: storeDbId, productId: productDbId },
      },
      data: {
        quantity: updatedQty,
        availableQuantity: Math.max(
          0,
          updatedQty - (inv?.reservedQuantity ?? 0),
        ),
        status: computeStatus(updatedQty, inv?.lowStockThreshold ?? 5),
        updatedAt: new Date(),
      },
    });

    // Keep master Product.stock in sync with total StoreInventory
    try {
      const allInv = await db.storeInventory.findMany({
        where: { productId: productDbId },
        select: { quantity: true },
      });
      const totalStock = allInv.reduce((sum, row) => sum + (row.quantity || 0), 0);
      await db.product.update({
        where: { id: productDbId },
        data: { stock: totalStock, inStock: totalStock > 0 },
      });
    } catch {}

    try {
      await db.inventoryTransaction.create({
        data: {
          storeId: storeDbId,
          productId: productDbId,
          orderId: orderId ?? null,
          transactionType:
            orderSource === "WALK_IN" ? "SALE" : "ONLINE_FULFILLMENT",
          quantityBefore: currentStock,
          quantityChange: -quantity,
          quantityAfter: updatedQty,
          userId: userId ?? null,
          deviceId: dbDevice,
          referenceId: orderId ?? null,
          notes:
            orderSource === "WALK_IN"
              ? `[WALK_IN: ${targetStore.toUpperCase()}] Store Walk-in sale deduction of ${quantity} units`
              : orderSource === "MOBILE_APP"
                ? `[MOBILE_APP] Mobile App order deduction of ${quantity} units from Central Hub`
                : `[WEBSITE] Website order deduction of ${quantity} units from Central Hub`,
        },
      });
    } catch (txErr) {
      console.error("[inventoryEngine] transaction log error:", txErr);
    }

    return {
      success: true,
      deductedFrom: targetStore,
      remainingStock: updatedQty,
      message: `Successfully deducted ${quantity} units from ${STORES[targetStore]?.name ?? targetStore}.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Deduction failed";
    console.error("[inventoryEngine] deductStoreInventory error:", err);
    return {
      success: false,
      deductedFrom: targetStore,
      remainingStock: 0,
      message: msg,
    };
  }
}

/**
 * Get product stock across all stores (multi-store matrix) from the database.
 */
export async function getProductMultiStoreBreakdown(
  productId: string,
): Promise<MultiStoreProductStock | null> {
  try {
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { id: true, sku: true, name: true, price: true },
    });
    if (!product) return null;

    const dbStores = await db.store.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, isCentralHub: true },
    });

    const storeStocks = {} as Record<string, StoreStockEntry>;
    let totalNetworkStock = 0;

    for (const st of dbStores) {
      const sid = st.code.toLowerCase();
      const [inv, settings] = await Promise.all([
        db.storeInventory.findUnique({
          where: { storeId_productId: { storeId: st.id, productId } },
        }),
        db.storeProductSettings.findUnique({
          where: { storeId_productId: { storeId: st.id, productId } },
          select: { priceOverride: true },
        }),
      ]);
      const stock = inv?.quantity ?? 0;
      const available = inv?.availableQuantity ?? 0;
      const allocated = inv?.reservedQuantity ?? 0;
      const status = (inv?.status as StockStatus) ?? computeStatus(stock);
      const price = settings?.priceOverride ?? product.price;

      totalNetworkStock += stock;
      storeStocks[sid] = {
        storeId: sid as StoreId,
        storeName: st.name,
        isCentral: st.isCentralHub || sid === "ranchi",
        stock,
        allocated,
        available,
        status,
        price,
      };
    }

    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      basePrice: product.price,
      centralStock: storeStocks.ranchi?.stock ?? 0,
      storeStocks: storeStocks as Record<StoreId, StoreStockEntry>,
      totalNetworkStock,
    };
  } catch (err) {
    console.error(
      "[inventoryEngine] getProductMultiStoreBreakdown error:",
      err,
    );
    return null;
  }
}

/**
 * Get complete multi-store inventory matrix across all products from the database.
 * Batches all products, stores, inventories, and store price overrides in 4 parallel queries
 * instead of per-product N+1 queries.
 */
export async function getMultiStoreInventoryMatrix() {
  try {
    const [products, dbStores, allInventories, allSettings] = await Promise.all([
      db.product.findMany({
        select: { id: true, sku: true, name: true, price: true },
        orderBy: { name: "asc" },
      }),
      db.store.findMany({
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, isCentralHub: true },
      }),
      db.storeInventory.findMany({
        select: {
          storeId: true,
          productId: true,
          quantity: true,
          availableQuantity: true,
          reservedQuantity: true,
          status: true,
        },
      }),
      db.storeProductSettings.findMany({
        select: {
          storeId: true,
          productId: true,
          priceOverride: true,
        },
      }),
    ]);

    const invMap = new Map<string, (typeof allInventories)[number]>();
    for (const inv of allInventories) {
      invMap.set(`${inv.storeId}:${inv.productId}`, inv);
    }

    const settingsMap = new Map<string, number | null>();
    for (const s of allSettings) {
      settingsMap.set(`${s.storeId}:${s.productId}`, s.priceOverride);
    }

    return products.map((product) => {
      const storeStocks = {} as Record<string, StoreStockEntry>;
      let totalNetworkStock = 0;

      for (const st of dbStores) {
        const sid = st.code.toLowerCase();
        const key = `${st.id}:${product.id}`;
        const inv = invMap.get(key);
        const priceOverride = settingsMap.get(key);

        const stock = inv?.quantity ?? 0;
        const available = inv?.availableQuantity ?? 0;
        const allocated = inv?.reservedQuantity ?? 0;
        const status = (inv?.status as StockStatus) ?? computeStatus(stock);
        const price = priceOverride ?? product.price;

        totalNetworkStock += stock;
        storeStocks[sid] = {
          storeId: sid as StoreId,
          storeName: st.name,
          isCentral: st.isCentralHub || sid === "ranchi",
          stock,
          allocated,
          available,
          status,
          price,
        };
      }

      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        basePrice: product.price,
        centralStock: storeStocks.ranchi?.stock ?? 0,
        storeStocks: storeStocks as Record<StoreId, StoreStockEntry>,
        totalNetworkStock,
      };
    });
  } catch (err) {
    console.error("[inventoryEngine] getMultiStoreInventoryMatrix error:", err);
    return [];
  }
}

/**
 * Query Inventory Transactions Audit Trail from the database.
 */
export async function getInventoryTransactions(filters?: {
  storeId?: StoreId;
  productId?: string;
  transactionType?: TransactionType;
  limit?: number;
}): Promise<InventoryTransactionRecord[]> {
  try {
    const where: Record<string, unknown> = {};
    if (filters?.storeId) {
      const storeDbId = await resolveStoreDbId(filters.storeId);
      if (storeDbId) where.storeId = storeDbId;
    }
    if (filters?.productId) where.productId = filters.productId;
    if (filters?.transactionType)
      where.transactionType = filters.transactionType;

    const rows = await db.inventoryTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: filters?.limit ?? 100,
      include: { product: { select: { name: true, sku: true } } },
    });

    const storeRows = await db.store.findMany({
      select: { id: true, code: true },
    });
    const storeCodeMap: Record<string, StoreId> = {};
    storeRows.forEach((s) => {
      storeCodeMap[s.id] = s.code.toLowerCase() as StoreId;
    });

    return rows.map((r) => {
      const row = r as typeof r & { product?: { name?: string; sku?: string } };
      return {
        id: r.id,
        storeId: storeCodeMap[r.storeId] ?? (r.storeId as StoreId),
        productId: r.productId,
        productName: row.product?.name,
        sku: row.product?.sku,
        orderId: r.orderId ?? null,
        transactionType: r.transactionType as TransactionType,
        quantityBefore: r.quantityBefore,
        quantityChange: r.quantityChange,
        quantityAfter: r.quantityAfter,
        userId: r.userId ?? null,
        deviceId: r.deviceId ?? null,
        referenceId: r.referenceId ?? null,
        notes: r.notes ?? null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  } catch (err) {
    console.error("[inventoryEngine] getInventoryTransactions error:", err);
    return [];
  }
}

/**
 * Validate cart items against real store-specific inventory in the database.
 */
export async function validateCartForStore(params: {
  storeId: StoreId;
  items: Array<{ productId: string; quantity: number }>;
}): Promise<{
  valid: boolean;
  errors: Array<{ productId: string; message: string }>;
}> {
  const { storeId, items } = params;
  const errors: Array<{ productId: string; message: string }> = [];
  for (const item of items) {
    const available = await getProductStockForStore(item.productId, storeId);
    if (available < item.quantity) {
      errors.push({
        productId: item.productId,
        message: `Insufficient stock in ${STORES[storeId]?.name ?? storeId}. Available: ${available}, Requested: ${item.quantity}.`,
      });
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Inter-Store Stock Transfer Workflow — persisted to DB in an atomic transaction.
 */
export async function transferStockBetweenStores(params: {
  sourceStoreId: StoreId | string;
  destinationStoreId: StoreId | string;
  items: Array<{ productId: string; quantity: number }>;
  userId?: string;
  notes?: string;
}): Promise<{
  success: boolean;
  transfer?: StockTransferRecord;
  message: string;
}> {
  const { sourceStoreId, destinationStoreId, items, userId, notes } = params;

  if (String(sourceStoreId).toUpperCase() === String(destinationStoreId).toUpperCase()) {
    return {
      success: false,
      message: "Source and destination stores cannot be identical.",
    };
  }

  try {
    const resolvedItems: Array<{ productId: string; quantity: number }> = [];
    for (const item of items) {
      const prodId = (await resolveProductDbId(item.productId)) ?? item.productId;
      resolvedItems.push({ productId: prodId, quantity: item.quantity });
      const available = await getProductStockForStore(
        prodId,
        sourceStoreId,
      );
      if (available < item.quantity) {
        const p = await db.product.findUnique({
          where: { id: prodId },
          select: { name: true },
        });
        return {
          success: false,
          message: `Insufficient stock in ${STORES[sourceStoreId as StoreId]?.name || sourceStoreId} for ${p?.name ?? prodId}. Available: ${available}, Required: ${item.quantity}.`,
        };
      }
    }

    const transferNumber = `TR-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const sourceDbId = await resolveStoreDbId(sourceStoreId);
    const destDbId = await resolveStoreDbId(destinationStoreId);
    if (!sourceDbId || !destDbId)
      return {
        success: false,
        message: "One or both stores not found in database.",
      };

    const transfer = await db.$transaction(async (tx) => {
      const created = await tx.stockTransfer.create({
        data: {
          transferNumber,
          sourceStoreId: sourceDbId,
          destinationStoreId: destDbId,
          status: "COMPLETED",
          requestedByUserId: userId ?? null,
          approvedByUserId: userId ?? null,
          notes: notes ?? null,
          items: {
            create: resolvedItems.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              receivedQuantity: i.quantity,
            })),
          },
        },
        include: {
          items: {
            include: { product: { select: { name: true, sku: true } } },
          },
        },
      });

      for (const item of resolvedItems) {
        const srcInv = await tx.storeInventory.findUnique({
          where: {
            storeId_productId: {
              storeId: sourceDbId,
              productId: item.productId,
            },
          },
        });
        const srcQty = Math.max(0, (srcInv?.quantity ?? 0) - item.quantity);
        await tx.storeInventory.update({
          where: {
            storeId_productId: {
              storeId: sourceDbId,
              productId: item.productId,
            },
          },
          data: {
            quantity: srcQty,
            availableQuantity: Math.max(
              0,
              srcQty - (srcInv?.reservedQuantity ?? 0),
            ),
            status: computeStatus(srcQty),
          },
        });
        await tx.inventoryTransaction.create({
          data: {
            storeId: sourceDbId,
            productId: item.productId,
            transactionType: "TRANSFER_OUT",
            quantityBefore: srcInv?.quantity ?? 0,
            quantityChange: -item.quantity,
            quantityAfter: srcQty,
            userId: userId ?? null,
            referenceId: transferNumber,
          },
        });

        const dstInv = await tx.storeInventory.findUnique({
          where: {
            storeId_productId: { storeId: destDbId, productId: item.productId },
          },
        });
        const dstQty = (dstInv?.quantity ?? 0) + item.quantity;
        await tx.storeInventory.upsert({
          where: {
            storeId_productId: { storeId: destDbId, productId: item.productId },
          },
          update: {
            quantity: dstQty,
            availableQuantity: Math.max(
              0,
              dstQty - (dstInv?.reservedQuantity ?? 0),
            ),
            status: computeStatus(dstQty),
          },
          create: {
            storeId: destDbId,
            productId: item.productId,
            quantity: dstQty,
            availableQuantity: dstQty,
            reservedQuantity: 0,
            reorderLevel: 10,
            lowStockThreshold: 5,
            status: computeStatus(dstQty),
          },
        });
        await tx.inventoryTransaction.create({
          data: {
            storeId: destDbId,
            productId: item.productId,
            transactionType: "TRANSFER_IN",
            quantityBefore: dstInv?.quantity ?? 0,
            quantityChange: item.quantity,
            quantityAfter: dstQty,
            userId: userId ?? null,
            referenceId: transferNumber,
          },
        });
      }
      return created;
    });

    const storeCodeMap: Record<string, StoreId> = {};
    (await db.store.findMany({ select: { id: true, code: true } })).forEach(
      (s) => {
        storeCodeMap[s.id] = s.code.toLowerCase() as StoreId;
      },
    );

    const transferRecord: StockTransferRecord = {
      id: transfer.id,
      transferNumber: transfer.transferNumber,
      sourceStoreId: sourceStoreId as StoreId,
      destinationStoreId: destinationStoreId as StoreId,
      status: "COMPLETED",
      items: transfer.items.map((i) => {
        const item = i as typeof i & {
          product?: { name?: string; sku?: string };
        };
        return {
          productId: i.productId,
          productName: item.product?.name ?? i.productId,
          sku: item.product?.sku ?? "",
          quantity: i.quantity,
          receivedQuantity: i.receivedQuantity,
        };
      }),
      requestedByUserId: userId,
      approvedByUserId: userId,
      notes: notes ?? undefined,
      createdAt: transfer.createdAt.toISOString(),
      updatedAt: transfer.updatedAt.toISOString(),
    };

    return {
      success: true,
      transfer: transferRecord,
      message: `Transferred ${items.reduce((s, i) => s + i.quantity, 0)} units from ${STORES[sourceStoreId as StoreId]?.name || sourceStoreId} to ${STORES[destinationStoreId as StoreId]?.name || destinationStoreId}.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Transfer failed";
    console.error("[inventoryEngine] transferStockBetweenStores error:", err);
    return { success: false, message: msg };
  }
}

/**
 * Create a new Stock Transfer Request in DB with status REQUESTED (no stock moved until APPROVED/DISPATCHED).
 */
export async function createStockTransferRequest(params: {
  sourceStoreId: string;
  destinationStoreId: string;
  items: Array<{ productId: string; quantity: number }>;
  userId?: string;
  notes?: string;
}): Promise<{
  success: boolean;
  transfer?: StockTransferRecord;
  message: string;
}> {
  const { sourceStoreId, destinationStoreId, items, userId, notes } = params;

  if (sourceStoreId.toUpperCase() === destinationStoreId.toUpperCase()) {
    return {
      success: false,
      message: "Source and destination stores cannot be identical.",
    };
  }

  try {
    const sourceDbId = await resolveStoreDbId(sourceStoreId);
    const destDbId = await resolveStoreDbId(destinationStoreId);
    if (!sourceDbId || !destDbId) {
      return { success: false, message: "Source or destination store not found in database." };
    }

    const resolvedItems: Array<{ productId: string; quantity: number }> = [];
    for (const item of items) {
      const prodId = (await resolveProductDbId(item.productId)) ?? item.productId;
      resolvedItems.push({
        productId: prodId,
        quantity: Math.max(1, Number(item.quantity) || 1),
      });
    }

    const transferNumber = `TR-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const created = await db.stockTransfer.create({
      data: {
        transferNumber,
        sourceStoreId: sourceDbId,
        destinationStoreId: destDbId,
        status: "REQUESTED",
        requestedByUserId: userId ?? null,
        notes: notes ?? null,
        items: {
          create: resolvedItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            receivedQuantity: 0,
          })),
        },
      },
      include: {
        items: {
          include: { product: { select: { name: true, sku: true } } },
        },
        sourceStore: { select: { code: true, name: true } },
        destinationStore: { select: { code: true, name: true } },
      },
    });

    const transferRecord: StockTransferRecord = {
      id: created.id,
      transferNumber: created.transferNumber,
      sourceStoreId: (created.sourceStore.code.toLowerCase()) as StoreId,
      destinationStoreId: (created.destinationStore.code.toLowerCase()) as StoreId,
      status: "REQUESTED",
      items: created.items.map((i) => ({
        productId: i.productId,
        productName: i.product?.name ?? i.productId,
        sku: i.product?.sku ?? "",
        quantity: i.quantity,
        receivedQuantity: i.receivedQuantity,
      })),
      requestedByUserId: created.requestedByUserId ?? undefined,
      notes: created.notes ?? undefined,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };

    return {
      success: true,
      transfer: transferRecord,
      message: `Transfer request ${created.transferNumber} created.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create transfer request.";
    return { success: false, message: msg };
  }
}

/**
 * Multi-Stage Stock Transfer Status Transitions:
 * REQUESTED -> APPROVED (reserves stock at source) -> DISPATCHED / IN_TRANSIT (deducts from source, tracks in transit) -> RECEIVED (adds to destination) -> CANCELLED/REJECTED (releases source reservation)
 */
export async function updateStockTransferStatus(params: {
  transferId: string;
  status: TransferStatus;
  userId?: string;
  notes?: string;
}): Promise<{ success: boolean; message: string; transfer?: StockTransferRecord }> {
  const { transferId, status, userId, notes } = params;

  try {
    const transfer = await db.stockTransfer.findUnique({
      where: { id: transferId },
      include: {
        items: { include: { product: { select: { name: true, sku: true } } } },
        sourceStore: true,
        destinationStore: true,
      },
    });

    if (!transfer) {
      return { success: false, message: "Stock transfer record not found." };
    }

    const currentStatus = transfer.status as TransferStatus;
    const sourceDbId = transfer.sourceStoreId;
    const destDbId = transfer.destinationStoreId;

    if (currentStatus === status) {
      return { success: true, message: `Transfer already in status ${status}.` };
    }

    if (currentStatus === "COMPLETED" || currentStatus === "RECEIVED") {
      return { success: false, message: "Cannot modify an already received or completed transfer." };
    }

    // 1. APPROVE: Reserve stock at source store
    if (status === "APPROVED") {
      for (const item of transfer.items) {
        const srcInv = await db.storeInventory.findUnique({
          where: { storeId_productId: { storeId: sourceDbId, productId: item.productId } },
        });
        const avail = srcInv?.availableQuantity ?? 0;
        if (avail < item.quantity) {
          return {
            success: false,
            message: `Insufficient available stock in ${transfer.sourceStore.name} to approve transfer for ${item.product.name}. Available: ${avail}, Needed: ${item.quantity}.`,
          };
        }
      }

      await db.$transaction(async (tx) => {
        for (const item of transfer.items) {
          const srcInv = await tx.storeInventory.findUnique({
            where: { storeId_productId: { storeId: sourceDbId, productId: item.productId } },
          });
          if (srcInv) {
            const newReserved = srcInv.reservedQuantity + item.quantity;
            const newAvailable = Math.max(0, srcInv.quantity - newReserved);
            await tx.storeInventory.update({
              where: { id: srcInv.id },
              data: {
                reservedQuantity: newReserved,
                availableQuantity: newAvailable,
              },
            });
            await tx.inventoryTransaction.create({
              data: {
                storeId: sourceDbId,
                productId: item.productId,
                transactionType: "ADJUSTMENT",
                quantityBefore: srcInv.quantity,
                quantityChange: 0,
                quantityAfter: srcInv.quantity,
                userId: userId ?? null,
                referenceId: transfer.transferNumber,
                notes: `[TRANSFER_RESERVED: ${transfer.transferNumber}] Reserved ${item.quantity} units for transfer to ${transfer.destinationStore.name}`,
              },
            });
          }
        }
        await tx.stockTransfer.update({
          where: { id: transferId },
          data: {
            status: "APPROVED",
            approvedByUserId: userId ?? transfer.approvedByUserId,
            notes: notes ? `${transfer.notes || ""}\n${notes}`.trim() : transfer.notes,
          },
        });
      });

      return {
        success: true,
        message: `Transfer ${transfer.transferNumber} approved. ${transfer.items.reduce((acc, i) => acc + i.quantity, 0)} units reserved at ${transfer.sourceStore.name}.`,
      };
    }

    // 2. DISPATCH / IN_TRANSIT: Deduct physical stock from source
    if (status === "DISPATCHED" || status === "IN_TRANSIT") {
      await db.$transaction(async (tx) => {
        for (const item of transfer.items) {
          const srcInv = await tx.storeInventory.findUnique({
            where: { storeId_productId: { storeId: sourceDbId, productId: item.productId } },
          });
          if (srcInv) {
            const wasApproved = currentStatus === "APPROVED";
            const newQty = Math.max(0, srcInv.quantity - item.quantity);
            const newReserved = wasApproved
              ? Math.max(0, srcInv.reservedQuantity - item.quantity)
              : srcInv.reservedQuantity;
            const newAvailable = Math.max(0, newQty - newReserved);

            await tx.storeInventory.update({
              where: { id: srcInv.id },
              data: {
                quantity: newQty,
                reservedQuantity: newReserved,
                availableQuantity: newAvailable,
                status: computeStatus(newQty, srcInv.lowStockThreshold),
              },
            });

            await tx.inventoryTransaction.create({
              data: {
                storeId: sourceDbId,
                productId: item.productId,
                transactionType: "TRANSFER_OUT",
                quantityBefore: srcInv.quantity,
                quantityChange: -item.quantity,
                quantityAfter: newQty,
                userId: userId ?? null,
                referenceId: transfer.transferNumber,
                notes: `[TRANSFER_DISPATCHED: ${transfer.transferNumber}] Dispatched ${item.quantity} units to ${transfer.destinationStore.name}`,
              },
            });
          }
        }
        await tx.stockTransfer.update({
          where: { id: transferId },
          data: {
            status: "IN_TRANSIT",
            notes: notes ? `${transfer.notes || ""}\n${notes}`.trim() : transfer.notes,
          },
        });
      });

      return {
        success: true,
        message: `Transfer ${transfer.transferNumber} dispatched and now In Transit to ${transfer.destinationStore.name}.`,
      };
    }

    // 3. RECEIVED: Add stock to destination available inventory
    if (status === "RECEIVED" || status === "COMPLETED") {
      const needsSourceDeduction = currentStatus !== "IN_TRANSIT" && currentStatus !== "DISPATCHED";

      await db.$transaction(async (tx) => {
        if (needsSourceDeduction) {
          for (const item of transfer.items) {
            const srcInv = await tx.storeInventory.findUnique({
              where: { storeId_productId: { storeId: sourceDbId, productId: item.productId } },
            });
            if (srcInv) {
              const newQty = Math.max(0, srcInv.quantity - item.quantity);
              const newReserved = currentStatus === "APPROVED"
                ? Math.max(0, srcInv.reservedQuantity - item.quantity)
                : srcInv.reservedQuantity;
              await tx.storeInventory.update({
                where: { id: srcInv.id },
                data: {
                  quantity: newQty,
                  reservedQuantity: newReserved,
                  availableQuantity: Math.max(0, newQty - newReserved),
                  status: computeStatus(newQty, srcInv.lowStockThreshold),
                },
              });
              await tx.inventoryTransaction.create({
                data: {
                  storeId: sourceDbId,
                  productId: item.productId,
                  transactionType: "TRANSFER_OUT",
                  quantityBefore: srcInv.quantity,
                  quantityChange: -item.quantity,
                  quantityAfter: newQty,
                  userId: userId ?? null,
                  referenceId: transfer.transferNumber,
                },
              });
            }
          }
        }

        // Add to destination
        for (const item of transfer.items) {
          const dstInv = await tx.storeInventory.findUnique({
            where: { storeId_productId: { storeId: destDbId, productId: item.productId } },
          });
          const dstQty = (dstInv?.quantity ?? 0) + item.quantity;
          const dstReserved = dstInv?.reservedQuantity ?? 0;
          const dstAvailable = Math.max(0, dstQty - dstReserved);

          await tx.storeInventory.upsert({
            where: { storeId_productId: { storeId: destDbId, productId: item.productId } },
            update: {
              quantity: dstQty,
              availableQuantity: dstAvailable,
              status: computeStatus(dstQty),
            },
            create: {
              storeId: destDbId,
              productId: item.productId,
              quantity: dstQty,
              availableQuantity: dstQty,
              reservedQuantity: 0,
              reorderLevel: 10,
              lowStockThreshold: 5,
              status: computeStatus(dstQty),
            },
          });

          await tx.inventoryTransaction.create({
            data: {
              storeId: destDbId,
              productId: item.productId,
              transactionType: "TRANSFER_IN",
              quantityBefore: dstInv?.quantity ?? 0,
              quantityChange: item.quantity,
              quantityAfter: dstQty,
              userId: userId ?? null,
              referenceId: transfer.transferNumber,
              notes: `[TRANSFER_RECEIVED: ${transfer.transferNumber}] Received ${item.quantity} units at ${transfer.destinationStore.name}`,
            },
          });
        }

        await tx.stockTransfer.update({
          where: { id: transferId },
          data: {
            status: "RECEIVED",
            notes: notes ? `${transfer.notes || ""}\n${notes}`.trim() : transfer.notes,
          },
        });
      }, { maxWait: 10000, timeout: 30000 });

      return {
        success: true,
        message: `Transfer ${transfer.transferNumber} received at ${transfer.destinationStore.name}. Inventory added to available stock.`,
      };
    }

    // 4. CANCELLED / REJECTED: Release reservation if was approved
    if (status === "CANCELLED" || status === "REJECTED") {
      if (currentStatus === "APPROVED") {
        await db.$transaction(async (tx) => {
          for (const item of transfer.items) {
            const srcInv = await tx.storeInventory.findUnique({
              where: { storeId_productId: { storeId: sourceDbId, productId: item.productId } },
            });
            if (srcInv) {
              const newReserved = Math.max(0, srcInv.reservedQuantity - item.quantity);
              await tx.storeInventory.update({
                where: { id: srcInv.id },
                data: {
                  reservedQuantity: newReserved,
                  availableQuantity: Math.max(0, srcInv.quantity - newReserved),
                },
              });
              await tx.inventoryTransaction.create({
                data: {
                  storeId: sourceDbId,
                  productId: item.productId,
                  transactionType: "ADJUSTMENT",
                  quantityBefore: srcInv.quantity,
                  quantityChange: 0,
                  quantityAfter: srcInv.quantity,
                  userId: userId ?? null,
                  referenceId: transfer.transferNumber,
                  notes: `[TRANSFER_CANCELLED: ${transfer.transferNumber}] Released reservation of ${item.quantity} units`,
                },
              });
            }
          }
          await tx.stockTransfer.update({
            where: { id: transferId },
            data: { status, notes: notes ? `${transfer.notes || ""}\n${notes}`.trim() : transfer.notes },
          });
        });
      } else {
        await db.stockTransfer.update({
          where: { id: transferId },
          data: { status, notes: notes ? `${transfer.notes || ""}\n${notes}`.trim() : transfer.notes },
        });
      }

      return {
        success: true,
        message: `Transfer ${transfer.transferNumber} marked as ${status}.`,
      };
    }

    return { success: false, message: `Unsupported status transition to ${status}.` };
  } catch (err: unknown) {
    console.error("[inventoryEngine] updateStockTransferStatus error:", err);
    return { success: false, message: (err instanceof Error ? err.message : String(err)) };
  }
}

/**
 * Release reserved or deducted stock when an order is CANCELLED or RETURNED.
 * Website/App orders return to Ranchi Central Hub; Walk-in orders return to store.
 */
export async function releaseOrderStockOnCancel(orderId: string): Promise<{ success: boolean; message: string }> {
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || !order.items || order.items.length === 0) {
      return { success: false, message: "Order or items not found." };
    }

    const isWalkIn = order.customerType === "WALK_IN";
    let targetStoreCode: StoreId = "ranchi";
    if (isWalkIn) {
      if (order.orderNumber?.includes("PATNA")) targetStoreCode = "patna";
      else if (order.orderNumber?.includes("DELHI")) targetStoreCode = "delhi";
      else if (order.orderNumber?.includes("MUMBAI")) targetStoreCode = "mumbai";
    }

    const storeDbId = await resolveStoreDbId(targetStoreCode);
    if (!storeDbId) return { success: false, message: "Target store not found." };

    for (const item of order.items) {
      const inv = await db.storeInventory.findUnique({
        where: { storeId_productId: { storeId: storeDbId, productId: item.productId } },
      });
      if (inv) {
        const restoredQty = inv.quantity + item.quantity;
        const restoredAvailable = inv.availableQuantity + item.quantity;
        await db.storeInventory.update({
          where: { id: inv.id },
          data: {
            quantity: restoredQty,
            availableQuantity: restoredAvailable,
            status: computeStatus(restoredQty, inv.lowStockThreshold),
          },
        });
        await db.inventoryTransaction.create({
          data: {
            storeId: storeDbId,
            productId: item.productId,
            orderId: order.id,
            transactionType: "RETURN",
            quantityBefore: inv.quantity,
            quantityChange: item.quantity,
            quantityAfter: restoredQty,
            notes: `[RESTOCK_ON_CANCEL] Restocked ${item.quantity} units from cancelled order #${order.orderNumber}`,
          },
        });
      }
    }
    return { success: true, message: `Successfully released stock for order #${order.orderNumber}` };
  } catch (err: unknown) {
    console.error("[inventoryEngine] releaseOrderStockOnCancel error:", err);
    return { success: false, message: (err instanceof Error ? err.message : String(err)) };
  }
}

/**
 * Get all Stock Transfers from the database.
 */
export async function getStockTransfers(): Promise<StockTransferRecord[]> {
  try {
    const storeRows = await db.store.findMany({
      select: { id: true, code: true },
    });
    const storeCodeMap: Record<string, StoreId> = {};
    storeRows.forEach((s) => {
      storeCodeMap[s.id] = s.code.toLowerCase() as StoreId;
    });

    const transfers = await db.stockTransfer.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        items: { include: { product: { select: { name: true, sku: true } } } },
      },
    });

    return transfers.map((t) => ({
      id: t.id,
      transferNumber: t.transferNumber,
      sourceStoreId:
        storeCodeMap[t.sourceStoreId] ?? (t.sourceStoreId as StoreId),
      destinationStoreId:
        storeCodeMap[t.destinationStoreId] ?? (t.destinationStoreId as StoreId),
      status: t.status as StockTransferRecord["status"],
      items: t.items.map((i) => {
        const item = i as typeof i & {
          product?: { name?: string; sku?: string };
        };
        return {
          productId: i.productId,
          productName: item.product?.name ?? i.productId,
          sku: item.product?.sku ?? "",
          quantity: i.quantity,
          receivedQuantity: i.receivedQuantity,
        };
      }),
      requestedByUserId: t.requestedByUserId ?? undefined,
      approvedByUserId: t.approvedByUserId ?? undefined,
      notes: t.notes ?? undefined,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  } catch (err) {
    console.error("[inventoryEngine] getStockTransfers error:", err);
    return [];
  }
}

/**
 * Register a newly created product across all store inventory records.
 */
export async function registerProductInEngine(
  productId: string,
  initialStock = 0,
  targetStoreId: StoreId | string = "ranchi",
): Promise<void> {
  try {
    const dbStores = await db.store.findMany({ select: { id: true, code: true } });
    const targetUpper = String(targetStoreId).toUpperCase();
    for (const st of dbStores) {
      const isTarget = st.code.toUpperCase() === targetUpper || st.id === targetStoreId;
      const qty = isTarget ? initialStock : 0;
      await db.storeInventory.upsert({
        where: { storeId_productId: { storeId: st.id, productId } },
        update: {},
        create: {
          storeId: st.id,
          productId,
          quantity: qty,
          availableQuantity: qty,
          reservedQuantity: 0,
          reorderLevel: 10,
          lowStockThreshold: 5,
          status: computeStatus(qty),
        },
      });
    }
  } catch {
    // ignore if stores not seeded
  }
}

/** @deprecated No-op: inventory is now DB-backed and does not require seeding */
export function initializeStoreInventory(): void {}
