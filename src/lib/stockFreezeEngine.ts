/**
 * B2B Stock Freeze / Inventory Reservation Engine
 *
 * Single source of truth for all transactional stock reservation operations.
 * Reuses the existing `StoreInventory` model (`quantity`, `reservedQuantity`,
 * `availableQuantity`) with PostgreSQL row-level locking (`SELECT ... FOR UPDATE`)
 * to prevent double booking and negative inventory.
 */

import { db } from "@/lib/db";
import { Prisma, StockFreezeItemStatus, StockFreezeStatus } from "@prisma/client";
import { invalidateProductsApiCache } from "@/lib/productsCache";
import { recordAuditLog } from "@/lib/auditLogger";

export interface StockFreezeActor {
  id: string;
  name: string;
  role: string;
  storeId?: string | null;
}

export interface AvailableStockSnapshot {
  productId: string;
  storeId: string;
  physicalStock: number;
  reservedStock: number;
  availableStock: number;
  status: string;
}

function computeInventoryStatus(
  availableQuantity: number,
  lowStockThreshold = 5,
): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (availableQuantity <= 0) return "OUT_OF_STOCK";
  if (availableQuantity <= lowStockThreshold) return "LOW_STOCK";
  return "IN_STOCK";
}

function formatRequestNumber(seq: number): string {
  const year = new Date().getFullYear();
  return `SFR-${year}-${String(seq).padStart(4, "0")}`;
}

async function generateUniqueRequestNumber(): Promise<string> {
  const count = await db.stockFreezeRequest.count();
  const base = formatRequestNumber(count + 1);
  const existing = await db.stockFreezeRequest.findUnique({
    where: { requestNumber: base },
    select: { id: true },
  });
  if (!existing) return base;
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `SFR-${new Date().getFullYear()}-${suffix}`;
}

/**
 * Ensures a StoreInventory row exists for (storeId, productId) and acquires
 * a PostgreSQL row-level exclusive lock (`FOR UPDATE`) inside the transaction.
 */
async function lockStoreInventoryRowTx(
  tx: Prisma.TransactionClient,
  storeId: string,
  productId: string,
): Promise<{
  id: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
}> {
  let rows = await tx.$queryRaw<
    Array<{
      id: string;
      quantity: number;
      reservedQuantity: number;
      availableQuantity: number;
      lowStockThreshold: number;
    }>
  >`
    SELECT "id", "quantity", "reservedQuantity", "availableQuantity", "lowStockThreshold"
    FROM "StoreInventory"
    WHERE "storeId" = ${storeId} AND "productId" = ${productId}
    FOR UPDATE
  `;

  if (rows.length === 0) {
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { stock: true },
    });
    const initialQty = Math.max(0, Number(product?.stock ?? 0));
    await tx.storeInventory.upsert({
      where: { storeId_productId: { storeId, productId } },
      create: {
        storeId,
        productId,
        quantity: initialQty,
        reservedQuantity: 0,
        availableQuantity: initialQty,
        status: computeInventoryStatus(initialQty),
      },
      update: {},
    });

    rows = await tx.$queryRaw<
      Array<{
        id: string;
        quantity: number;
        reservedQuantity: number;
        availableQuantity: number;
        lowStockThreshold: number;
      }>
    >`
      SELECT "id", "quantity", "reservedQuantity", "availableQuantity", "lowStockThreshold"
      FROM "StoreInventory"
      WHERE "storeId" = ${storeId} AND "productId" = ${productId}
      FOR UPDATE
    `;
  }

  const row = rows[0];
  const physical = Math.max(0, Number(row.quantity));
  const reserved = Math.max(0, Number(row.reservedQuantity));
  const computedAvailable = Math.max(0, physical - reserved);
  return {
    ...row,
    quantity: physical,
    reservedQuantity: reserved,
    availableQuantity: computedAvailable,
  };
}

/**
 * Returns live Physical / Reserved / Available stock breakdown for multiple
 * products in a single store. Always calculated on the backend.
 */
export async function getAvailableStockSummary(
  storeId: string,
  productIds: string[],
): Promise<Map<string, AvailableStockSnapshot>> {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  const result = new Map<string, AvailableStockSnapshot>();
  if (!storeId || uniqueIds.length === 0) return result;

  const [inventoryRows, productRows] = await Promise.all([
    db.storeInventory.findMany({
      where: { storeId, productId: { in: uniqueIds } },
      select: {
        productId: true,
        quantity: true,
        reservedQuantity: true,
        availableQuantity: true,
        lowStockThreshold: true,
      },
    }),
    db.product.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, stock: true },
    }),
  ]);

  const invMap = new Map(inventoryRows.map((r) => [r.productId, r]));
  const prodMap = new Map(productRows.map((p) => [p.id, p]));

  for (const productId of uniqueIds) {
    const inv = invMap.get(productId);
    const prod = prodMap.get(productId);
    const physical = inv ? Math.max(0, inv.quantity) : Math.max(0, prod?.stock ?? 0);
    const reserved = inv ? Math.max(0, inv.reservedQuantity) : 0;
    const available = Math.max(0, physical - reserved);
    result.set(productId, {
      productId,
      storeId,
      physicalStock: physical,
      reservedStock: reserved,
      availableStock: available,
      status: computeInventoryStatus(available, inv?.lowStockThreshold ?? 5),
    });
  }

  return result;
}

/**
 * Computes the rollup status of a StockFreezeRequest from its item statuses.
 */
export function computeRequestRollupStatus(
  itemStatuses: StockFreezeItemStatus[],
  fallback: StockFreezeStatus = "PENDING_APPROVAL",
): StockFreezeStatus {
  if (itemStatuses.length === 0) return fallback;
  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    expired: 0,
    released: 0,
    converted: 0,
  };
  for (const s of itemStatuses) {
    if (s === "PENDING") counts.pending++;
    else if (s === "APPROVED") counts.approved++;
    else if (s === "REJECTED") counts.rejected++;
    else if (s === "EXPIRED") counts.expired++;
    else if (s === "RELEASED") counts.released++;
    else if (s === "CONVERTED") counts.converted++;
  }

  if (counts.pending === itemStatuses.length) return "PENDING_APPROVAL";
  if (counts.pending > 0 && (counts.approved > 0 || counts.rejected > 0)) {
    return "PARTIALLY_APPROVED";
  }
  if (counts.rejected === itemStatuses.length) return "REJECTED";
  if (counts.approved > 0 && counts.rejected > 0) return "PARTIALLY_APPROVED";
  if (counts.approved > 0) return "APPROVED";
  if (counts.converted > 0 && counts.approved === 0) return "CONVERTED_TO_ORDER";
  if (counts.expired > 0 && counts.approved === 0 && counts.released === 0) {
    return "EXPIRED";
  }
  if (counts.released > 0 && counts.approved === 0) return "RELEASED";
  return fallback;
}

/**
 * Creates a multi-product Stock Freeze Request linked to a Quotation.
 * Does NOT reduce available stock (pending requests never lock inventory).
 */
export async function createStockFreezeRequest(params: {
  quotationId: string;
  items: Array<{
    productId: string;
    quotationItemId?: string | null;
    requestedQty: number;
  }>;
  requestNote?: string;
  actor: StockFreezeActor;
  req?: Request;
}) {
  const { quotationId, items, requestNote, actor, req } = params;

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Select at least one product to request stock freeze.");
  }

  const quotation = await db.quotation.findUnique({
    where: { id: quotationId },
    include: {
      store: { select: { id: true, name: true, code: true } },
      items: true,
    },
  });

  if (!quotation) {
    throw new Error("Quotation not found.");
  }

  // Salesmen can only request freezes on their own authorized quotations
  const isSuperAdmin = actor.role === "SUPER_ADMIN";
  const isStoreManager = actor.role === "STORE_MANAGER";
  if (
    !isSuperAdmin &&
    !(isStoreManager && actor.storeId && actor.storeId === quotation.storeId) &&
    quotation.salesExecutiveId !== actor.id &&
    quotation.createdByStaffId !== actor.id
  ) {
    throw new Error("You are not authorized to request stock freeze for this quotation.");
  }

  if (quotation.status === "CONVERTED" || quotation.status === "CANCELLED") {
    throw new Error(
      `Cannot request stock freeze for a ${quotation.status.toLowerCase()} quotation.`,
    );
  }

  // Deduplicate & validate items
  const mergedItems = new Map<
    string,
    { productId: string; quotationItemId?: string | null; requestedQty: number }
  >();
  for (const item of items) {
    const qty = Math.floor(Number(item.requestedQty));
    if (!item.productId || !Number.isFinite(qty) || qty <= 0) {
      throw new Error("Requested freeze quantity must be a positive integer.");
    }
    const existing = mergedItems.get(item.productId);
    if (existing) {
      existing.requestedQty += qty;
    } else {
      mergedItems.set(item.productId, {
        productId: item.productId,
        quotationItemId: item.quotationItemId || null,
        requestedQty: qty,
      });
    }
  }

  const targetProductIds = Array.from(mergedItems.keys());
  const [products, stockSummary] = await Promise.all([
    db.product.findMany({
      where: { id: { in: targetProductIds } },
      select: { id: true, name: true, sku: true, stock: true },
    }),
    getAvailableStockSummary(quotation.storeId, targetProductIds),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  for (const pid of targetProductIds) {
    if (!productMap.has(pid)) {
      throw new Error("One or more selected products no longer exist.");
    }
  }

  // Prevent duplicate pending requests for the exact same quotation + product
  const existingPending = await db.stockFreezeRequestItem.findMany({
    where: {
      productId: { in: targetProductIds },
      status: "PENDING",
      request: {
        quotationId: quotation.id,
        status: { in: ["PENDING_APPROVAL", "PARTIALLY_APPROVED"] },
      },
    },
    select: { productName: true, productSku: true },
  });
  if (existingPending.length > 0) {
    const names = existingPending.map((e) => e.productName).join(", ");
    throw new Error(
      `A pending stock freeze request already exists for: ${names}.`,
    );
  }

  const requestNumber = await generateUniqueRequestNumber();

  const created = await db.$transaction(async (tx) => {
    const requestRow = await tx.stockFreezeRequest.create({
      data: {
        requestNumber,
        quotationId: quotation.id,
        storeId: quotation.storeId,
        customerId: quotation.userId || null,
        companyName: quotation.companyName,
        customerName: quotation.customerName || quotation.companyName,
        customerPhone: quotation.customerPhone || "",
        requestedById: actor.id,
        status: "PENDING_APPROVAL",
        requestNote: requestNote?.trim() || null,
        items: {
          create: Array.from(mergedItems.values()).map((it) => {
            const p = productMap.get(it.productId)!;
            const snap = stockSummary.get(it.productId);
            return {
              quotationItemId: it.quotationItemId || null,
              productId: p.id,
              productName: p.name,
              productSku: p.sku,
              physicalStockSnapshot: snap?.physicalStock ?? Math.max(0, p.stock),
              availableStockSnapshot: snap?.availableStock ?? Math.max(0, p.stock),
              requestedQty: it.requestedQty,
              approvedQty: 0,
              status: "PENDING",
            };
          }),
        },
      },
      include: {
        items: true,
        quotation: { select: { id: true, quoteNumber: true, companyName: true } },
        store: { select: { id: true, name: true, code: true } },
        requestedBy: { select: { id: true, name: true, role: true } },
      },
    });

    await tx.stockReservationLog.create({
      data: {
        requestId: requestRow.id,
        action: "REQUESTED",
        actorStaffId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        requestedQty: Array.from(mergedItems.values()).reduce(
          (sum, i) => sum + i.requestedQty,
          0,
        ),
        reason: requestNote?.trim() || "Stock freeze requested for B2B quotation.",
        metadata: {
          requestNumber,
          quoteNumber: quotation.quoteNumber,
          itemCount: requestRow.items.length,
        },
        isReadBySalesman: true,
        isReadByAdmin: false,
      },
    });

    return requestRow;
  });

  await recordAuditLog({
    actionCategory: "INVENTORY",
    action: "STOCK_FREEZE_REQUESTED",
    entityType: "StockFreezeRequest",
    entityId: created.id,
    description: `${actor.name} requested stock freeze ${created.requestNumber} for quotation ${quotation.quoteNumber} (${created.items.length} item(s)).`,
    actor: {
      id: actor.id,
      name: actor.name,
      role: actor.role,
    },
    storeId: quotation.storeId,
    req,
  }).catch(() => {});

  return created;
}

export interface ReviewItemDecision {
  itemId: string;
  action: "APPROVE" | "REJECT";
  approvedQty?: number;
  rejectionReason?: string;
}

/**
 * Super Admin review of a Stock Freeze Request.
 * Uses PostgreSQL row-level locking (`FOR UPDATE`) in sorted productId order
 * to prevent concurrent double booking.
 */
export async function reviewStockFreezeRequest(params: {
  requestId: string;
  decisions: ReviewItemDecision[];
  durationHours: number;
  adminNote?: string;
  actor: StockFreezeActor;
  req?: Request;
}) {
  const { requestId, decisions, durationHours, adminNote, actor, req } = params;

  if (actor.role !== "SUPER_ADMIN") {
    throw new Error("Only Super Admin can approve or reject stock freeze requests.");
  }

  const parsedDuration = Math.floor(Number(durationHours));
  if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 720) {
    throw new Error("Reservation duration must be between 1 and 720 hours.");
  }

  if (!Array.isArray(decisions) || decisions.length === 0) {
    throw new Error("No approval decisions provided.");
  }

  // First release any overdue reservations so newly freed stock is accurately available
  await expireOverdueReservations({ silent: true }).catch(() => {});

  const now = new Date();
  const expiresAt = new Date(now.getTime() + parsedDuration * 60 * 60 * 1000);

  const outcome = await db.$transaction(
    async (tx) => {
      const requestRow = await tx.stockFreezeRequest.findUnique({
        where: { id: requestId },
        include: {
          items: true,
          quotation: { select: { id: true, quoteNumber: true } },
        },
      });

      if (!requestRow) {
        throw new Error("Stock freeze request not found.");
      }

      if (
        requestRow.status !== "PENDING_APPROVAL" &&
        requestRow.status !== "PARTIALLY_APPROVED"
      ) {
        throw new Error(
          `Request ${requestRow.requestNumber} is already ${requestRow.status.replace(/_/g, " ")}.`,
        );
      }

      const itemById = new Map(requestRow.items.map((it) => [it.id, it]));
      const validDecisions = decisions
        .map((d) => ({ ...d, item: itemById.get(d.itemId) }))
        .filter((d): d is ReviewItemDecision & { item: (typeof requestRow.items)[number] } =>
          Boolean(d.item && d.item.status === "PENDING"),
        );

      if (validDecisions.length === 0) {
        throw new Error("No pending items found to review in this request.");
      }

      // Sort by productId to acquire locks in deterministic order (prevents deadlocks)
      validDecisions.sort((a, b) =>
        a.item.productId.localeCompare(b.item.productId),
      );

      const conflicts: string[] = [];

      for (const decision of validDecisions) {
        const { item } = decision;
        if (decision.action === "REJECT") {
          await tx.stockFreezeRequestItem.update({
            where: { id: item.id },
            data: {
              status: "REJECTED",
              approvedQty: 0,
              rejectionReason: decision.rejectionReason?.trim() || "Rejected by Super Admin",
              reviewedAt: now,
            },
          });

          await tx.stockReservationLog.create({
            data: {
              requestId: requestRow.id,
              productId: item.productId,
              action: "REJECTED",
              actorStaffId: actor.id,
              actorName: actor.name,
              actorRole: actor.role,
              requestedQty: item.requestedQty,
              approvedQty: 0,
              reason: decision.rejectionReason?.trim() || "Rejected by Super Admin",
              isReadBySalesman: false,
              isReadByAdmin: true,
            },
          });
          continue;
        }

        // APPROVE: lock StoreInventory row and strictly revalidate available stock
        const desiredQty = Math.floor(
          Number(decision.approvedQty ?? item.requestedQty),
        );
        if (!Number.isFinite(desiredQty) || desiredQty <= 0) {
          throw new Error(
            `Approved quantity for ${item.productName} must be greater than 0.`,
          );
        }

        const inv = await lockStoreInventoryRowTx(
          tx,
          requestRow.storeId,
          item.productId,
        );

        if (desiredQty > inv.availableQuantity) {
          const msg = `${item.productName} (${item.productSku}): requested ${desiredQty}, only ${inv.availableQuantity} available (${inv.quantity} physical, ${inv.reservedQuantity} reserved).`;
          conflicts.push(msg);

          await tx.stockReservationLog.create({
            data: {
              requestId: requestRow.id,
              productId: item.productId,
              action: "CONFLICT",
              actorStaffId: actor.id,
              actorName: actor.name,
              actorRole: actor.role,
              requestedQty: item.requestedQty,
              approvedQty: desiredQty,
              previousReserved: inv.reservedQuantity,
              newReserved: inv.reservedQuantity,
              availableAfter: inv.availableQuantity,
              reason: msg,
              isReadBySalesman: false,
              isReadByAdmin: false,
            },
          });
          continue;
        }

        const newReserved = inv.reservedQuantity + desiredQty;
        const newAvailable = Math.max(0, inv.quantity - newReserved);

        await tx.storeInventory.update({
          where: { id: inv.id },
          data: {
            reservedQuantity: newReserved,
            availableQuantity: newAvailable,
            status: computeInventoryStatus(newAvailable, inv.lowStockThreshold),
          },
        });

        await tx.stockFreezeRequestItem.update({
          where: { id: item.id },
          data: {
            status: "APPROVED",
            approvedQty: desiredQty,
            physicalStockSnapshot: inv.quantity,
            availableStockSnapshot: inv.availableQuantity,
            reviewedAt: now,
            rejectionReason: null,
          },
        });

        const reservation = await tx.stockReservation.create({
          data: {
            requestId: requestRow.id,
            requestItemId: item.id,
            storeId: requestRow.storeId,
            productId: item.productId,
            quotationId: requestRow.quotationId,
            reservedQty: desiredQty,
            status: "APPROVED",
            expiresAt,
          },
        });

        const qtyModified = desiredQty !== item.requestedQty;
        await tx.stockReservationLog.create({
          data: {
            requestId: requestRow.id,
            reservationId: reservation.id,
            productId: item.productId,
            action: qtyModified ? "QTY_MODIFIED" : "APPROVED",
            actorStaffId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            requestedQty: item.requestedQty,
            approvedQty: desiredQty,
            previousReserved: inv.reservedQuantity,
            newReserved,
            availableAfter: newAvailable,
            reason: qtyModified
              ? `Approved modified quantity (${desiredQty} of ${item.requestedQty}) for ${parsedDuration}h.`
              : `Approved ${desiredQty} units for ${parsedDuration}h.`,
            metadata: { durationHours: parsedDuration, expiresAt: expiresAt.toISOString() },
            isReadBySalesman: false,
            isReadByAdmin: true,
          },
        });
      }

      if (conflicts.length > 0) {
        throw new Error(`Insufficient available stock: ${conflicts.join(" | ")}`);
      }

      const refreshedItems = await tx.stockFreezeRequestItem.findMany({
        where: { requestId: requestRow.id },
        select: { status: true },
      });
      const rollupStatus = computeRequestRollupStatus(
        refreshedItems.map((i) => i.status),
        requestRow.status,
      );

      const updatedRequest = await tx.stockFreezeRequest.update({
        where: { id: requestRow.id },
        data: {
          status: rollupStatus,
          reviewedById: actor.id,
          reviewedAt: now,
          durationHours:
            rollupStatus === "APPROVED" || rollupStatus === "PARTIALLY_APPROVED"
              ? parsedDuration
              : requestRow.durationHours,
          expiresAt:
            rollupStatus === "APPROVED" || rollupStatus === "PARTIALLY_APPROVED"
              ? expiresAt
              : requestRow.expiresAt,
          adminNote: adminNote?.trim() || requestRow.adminNote,
        },
        include: {
          items: true,
          reservations: true,
          quotation: { select: { id: true, quoteNumber: true } },
          store: { select: { id: true, name: true, code: true } },
          requestedBy: { select: { id: true, name: true, role: true } },
          reviewedBy: { select: { id: true, name: true, role: true } },
        },
      });

      return updatedRequest;
    },
    { timeout: 15000 },
  );

  invalidateProductsApiCache();

  await recordAuditLog({
    actionCategory: "INVENTORY",
    action: `STOCK_FREEZE_${outcome.status}`,
    entityType: "StockFreezeRequest",
    entityId: outcome.id,
    description: `${actor.name} reviewed stock freeze ${outcome.requestNumber} → ${outcome.status} (duration: ${parsedDuration}h).`,
    actor: { id: actor.id, name: actor.name, role: actor.role },
    storeId: outcome.storeId,
    req,
  }).catch(() => {});

  return outcome;
}

/**
 * Manually releases an active approved reservation (full request or single item).
 * SUPER_ADMIN only.
 */
export async function releaseStockFreezeReservation(params: {
  requestId: string;
  reservationId?: string;
  reason?: string;
  actor: StockFreezeActor;
  req?: Request;
}) {
  const { requestId, reservationId, reason, actor, req } = params;

  if (actor.role !== "SUPER_ADMIN") {
    throw new Error("Only Super Admin can manually release reserved stock.");
  }

  const releaseReason = reason?.trim() || "Manually released by Super Admin.";
  const now = new Date();

  const updated = await db.$transaction(
    async (tx) => {
      const requestRow = await tx.stockFreezeRequest.findUnique({
        where: { id: requestId },
      });
      if (!requestRow) {
        throw new Error("Stock freeze request not found.");
      }

      const activeReservations = await tx.stockReservation.findMany({
        where: {
          requestId,
          status: "APPROVED",
          ...(reservationId ? { id: reservationId } : {}),
        },
        orderBy: { productId: "asc" },
      });

      if (activeReservations.length === 0) {
        throw new Error("No active reservations found to release.");
      }

      for (const resv of activeReservations) {
        const inv = await lockStoreInventoryRowTx(tx, resv.storeId, resv.productId);
        const newReserved = Math.max(0, inv.reservedQuantity - resv.reservedQty);
        const newAvailable = Math.max(0, inv.quantity - newReserved);

        await tx.storeInventory.update({
          where: { id: inv.id },
          data: {
            reservedQuantity: newReserved,
            availableQuantity: newAvailable,
            status: computeInventoryStatus(newAvailable, inv.lowStockThreshold),
          },
        });

        await tx.stockReservation.update({
          where: { id: resv.id },
          data: {
            status: "RELEASED",
            releasedAt: now,
            releasedById: actor.id,
            releaseReason,
          },
        });

        await tx.stockFreezeRequestItem.update({
          where: { id: resv.requestItemId },
          data: { status: "RELEASED" },
        });

        await tx.stockReservationLog.create({
          data: {
            requestId: resv.requestId,
            reservationId: resv.id,
            productId: resv.productId,
            action: "RELEASED",
            actorStaffId: actor.id,
            actorName: actor.name,
            actorRole: actor.role,
            approvedQty: resv.reservedQty,
            previousReserved: inv.reservedQuantity,
            newReserved,
            availableAfter: newAvailable,
            reason: releaseReason,
            isReadBySalesman: false,
            isReadByAdmin: true,
          },
        });
      }

      const allItems = await tx.stockFreezeRequestItem.findMany({
        where: { requestId },
        select: { status: true },
      });
      const rollup = computeRequestRollupStatus(
        allItems.map((i) => i.status),
        "RELEASED",
      );

      return tx.stockFreezeRequest.update({
        where: { id: requestId },
        data: { status: rollup },
        include: { items: true, reservations: true },
      });
    },
    { timeout: 15000 },
  );

  invalidateProductsApiCache();

  await recordAuditLog({
    actionCategory: "INVENTORY",
    action: "STOCK_FREEZE_RELEASED",
    entityType: "StockFreezeRequest",
    entityId: updated.id,
    description: `${actor.name} manually released stock reservation for ${updated.requestNumber}. Reason: ${releaseReason}`,
    actor: { id: actor.id, name: actor.name, role: actor.role },
    storeId: updated.storeId,
    req,
  }).catch(() => {});

  return updated;
}

/**
 * Automatically expires overdue APPROVED reservations, restores available stock,
 * updates statuses to EXPIRED, and logs every release immutably.
 */
export async function expireOverdueReservations(options?: {
  silent?: boolean;
}): Promise<{ expiredCount: number; releasedUnits: number }> {
  const now = new Date();
  const overdue = await db.stockReservation.findMany({
    where: {
      status: "APPROVED",
      expiresAt: { lte: now },
    },
    orderBy: [{ storeId: "asc" }, { productId: "asc" }],
  });

  if (overdue.length === 0) {
    return { expiredCount: 0, releasedUnits: 0 };
  }

  let expiredCount = 0;
  let releasedUnits = 0;
  const affectedRequestIds = new Set<string>();

  await db.$transaction(
    async (tx) => {
      for (const resv of overdue) {
        // Re-check inside transaction to avoid double-expiry
        const current = await tx.stockReservation.findUnique({
          where: { id: resv.id },
          select: { status: true, reservedQty: true },
        });
        if (!current || current.status !== "APPROVED") continue;

        const inv = await lockStoreInventoryRowTx(tx, resv.storeId, resv.productId);
        const newReserved = Math.max(0, inv.reservedQuantity - current.reservedQty);
        const newAvailable = Math.max(0, inv.quantity - newReserved);

        await tx.storeInventory.update({
          where: { id: inv.id },
          data: {
            reservedQuantity: newReserved,
            availableQuantity: newAvailable,
            status: computeInventoryStatus(newAvailable, inv.lowStockThreshold),
          },
        });

        await tx.stockReservation.update({
          where: { id: resv.id },
          data: {
            status: "EXPIRED",
            releasedAt: now,
            releaseReason: "Reservation duration expired automatically.",
          },
        });

        await tx.stockFreezeRequestItem.update({
          where: { id: resv.requestItemId },
          data: { status: "EXPIRED" },
        });

        await tx.stockReservationLog.create({
          data: {
            requestId: resv.requestId,
            reservationId: resv.id,
            productId: resv.productId,
            action: "EXPIRED",
            actorName: "System Auto-Expiry",
            actorRole: "SYSTEM",
            approvedQty: current.reservedQty,
            previousReserved: inv.reservedQuantity,
            newReserved,
            availableAfter: newAvailable,
            reason: "Reservation expired automatically; stock restored to available inventory.",
            isReadBySalesman: false,
            isReadByAdmin: false,
          },
        });

        affectedRequestIds.add(resv.requestId);
        expiredCount++;
        releasedUnits += current.reservedQty;
      }

      for (const reqId of affectedRequestIds) {
        const items = await tx.stockFreezeRequestItem.findMany({
          where: { requestId: reqId },
          select: { status: true },
        });
        const rollup = computeRequestRollupStatus(
          items.map((i) => i.status),
          "EXPIRED",
        );
        await tx.stockFreezeRequest.update({
          where: { id: reqId },
          data: { status: rollup },
        });
      }
    },
    { timeout: 15000 },
  );

  if (expiredCount > 0) {
    invalidateProductsApiCache();
    if (!options?.silent) {
      await recordAuditLog({
        actionCategory: "INVENTORY",
        action: "STOCK_FREEZE_AUTO_EXPIRED",
        entityType: "StockReservation",
        entityId: Array.from(affectedRequestIds)[0] || "batch",
        description: `Auto-expired ${expiredCount} reservation(s) and restored ${releasedUnits} unit(s) to available stock.`,
      }).catch(() => {});
    }
  }

  return { expiredCount, releasedUnits };
}

/**
 * Converts active APPROVED reservations linked to a quotation into an actual
 * order allocation inside an existing Prisma transaction — ZERO double deduction.
 */
export async function convertReservationsForQuotationTx(
  tx: Prisma.TransactionClient,
  params: {
    quotationId: string;
    orderId: string;
    orderNumber: string;
    actor: StockFreezeActor;
  },
): Promise<{ convertedReservations: number; convertedUnits: number }> {
  const { quotationId, orderId, orderNumber, actor } = params;
  const now = new Date();

  const activeReservations = await tx.stockReservation.findMany({
    where: {
      quotationId,
      status: "APPROVED",
    },
    orderBy: [{ storeId: "asc" }, { productId: "asc" }],
  });

  if (activeReservations.length === 0) {
    return { convertedReservations: 0, convertedUnits: 0 };
  }

  const affectedRequestIds = new Set<string>();
  let convertedUnits = 0;

  for (const resv of activeReservations) {
    const inv = await lockStoreInventoryRowTx(tx, resv.storeId, resv.productId);
    const qtyToConvert = Math.min(resv.reservedQty, inv.reservedQuantity);
    const newPhysical = Math.max(0, inv.quantity - resv.reservedQty);
    const newReserved = Math.max(0, inv.reservedQuantity - qtyToConvert);
    const newAvailable = Math.max(0, newPhysical - newReserved);

    await tx.storeInventory.update({
      where: { id: inv.id },
      data: {
        quantity: newPhysical,
        reservedQuantity: newReserved,
        availableQuantity: newAvailable,
        status: computeInventoryStatus(newAvailable, inv.lowStockThreshold),
      },
    });

    await tx.stockReservation.update({
      where: { id: resv.id },
      data: {
        status: "CONVERTED",
        orderId,
        convertedAt: now,
      },
    });

    await tx.stockFreezeRequestItem.update({
      where: { id: resv.requestItemId },
      data: { status: "CONVERTED" },
    });

    await tx.stockReservationLog.create({
      data: {
        requestId: resv.requestId,
        reservationId: resv.id,
        productId: resv.productId,
        action: "CONVERTED_TO_ORDER",
        actorStaffId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        approvedQty: resv.reservedQty,
        previousReserved: inv.reservedQuantity,
        newReserved,
        availableAfter: newAvailable,
        reason: `Converted to confirmed order #${orderNumber} without double deduction.`,
        metadata: { orderId, orderNumber },
        isReadBySalesman: false,
        isReadByAdmin: true,
      },
    });

    affectedRequestIds.add(resv.requestId);
    convertedUnits += resv.reservedQty;
  }

  for (const reqId of affectedRequestIds) {
    const items = await tx.stockFreezeRequestItem.findMany({
      where: { requestId: reqId },
      select: { status: true },
    });
    const rollup = computeRequestRollupStatus(
      items.map((i) => i.status),
      "CONVERTED_TO_ORDER",
    );
    await tx.stockFreezeRequest.update({
      where: { id: reqId },
      data: { status: rollup },
    });
  }

  return { convertedReservations: activeReservations.length, convertedUnits };
}

/**
 * Summary counts for sidebar badges, KPI strips, and nearing-expiry warnings.
 */
export async function getStockFreezeSummary(scope?: {
  staffId?: string;
  storeId?: string;
  role?: string;
}) {
  await expireOverdueReservations({ silent: true }).catch(() => {});

  const now = new Date();
  const fourHoursFromNow = new Date(now.getTime() + 4 * 60 * 60 * 1000);

  const reqWhere: Prisma.StockFreezeRequestWhereInput = {};
  const resvWhere: Prisma.StockReservationWhereInput = { status: "APPROVED" };

  if (scope?.role === "SALES_EXECUTIVE" && scope.staffId) {
    reqWhere.requestedById = scope.staffId;
    resvWhere.request = { requestedById: scope.staffId };
  } else if (scope?.role === "STORE_MANAGER" && scope.storeId) {
    reqWhere.storeId = scope.storeId;
    resvWhere.storeId = scope.storeId;
  }

  const [pendingCount, activeReservations, nearingExpiryCount, reservedAgg] =
    await Promise.all([
      db.stockFreezeRequest.count({
        where: {
          ...reqWhere,
          status: { in: ["PENDING_APPROVAL", "PARTIALLY_APPROVED"] },
        },
      }),
      db.stockReservation.count({ where: resvWhere }),
      db.stockReservation.count({
        where: {
          ...resvWhere,
          expiresAt: { gt: now, lte: fourHoursFromNow },
        },
      }),
      db.stockReservation.aggregate({
        where: resvWhere,
        _sum: { reservedQty: true },
      }),
    ]);

  return {
    pendingCount,
    activeReservations,
    nearingExpiryCount,
    totalReservedUnits: reservedAgg._sum.reservedQty ?? 0,
  };
}
