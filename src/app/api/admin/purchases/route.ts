import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";
import type { Prisma } from "@prisma/client";

// GET /api/admin/purchases — List all purchase orders with filters
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (
    !staff ||
    (staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER" &&
      staff.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "all";
  const supplierId = searchParams.get("supplierId") || "";
  const search = searchParams.get("search") || "";
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "50");
  const skip = (page - 1) * limit;

  if (process.env.DATABASE_URL) {
    try {
      const where: Prisma.PurchaseOrderWhereInput = {};

      // STORE_MANAGER: restrict to own store only
      if (staff.role === "STORE_MANAGER" && staff.storeId) {
        where.storeId = staff.storeId;
      }
      // REGIONAL_MANAGER: restrict to allowed stores
      if (
        staff.role === "REGIONAL_MANAGER" &&
        staff.allowedStoreCodes?.length
      ) {
        const stores = await db.store.findMany({
          where: { code: { in: staff.allowedStoreCodes } },
          select: { id: true },
        });
        where.storeId = { in: stores.map((s) => s.id) };
      }

      if (status !== "all") where.status = status as Prisma.EnumPurchaseOrderStatusFilter<"PurchaseOrder"> | Prisma.PurchaseOrderWhereInput["status"];
      if (supplierId) where.supplierId = supplierId;
      if (search) {
        where.OR = [
          { poNumber: { contains: search, mode: "insensitive" } },
          { invoiceNumber: { contains: search, mode: "insensitive" } },
          { supplier: { name: { contains: search, mode: "insensitive" } } },
        ];
      }

      const [orders, total] = await Promise.all([
        db.purchaseOrder.findMany({
          where,
          include: {
            store: { select: { id: true, code: true, name: true } },
            supplier: { select: { id: true, name: true, phone: true } },
            items: {
              select: {
                id: true,
                productName: true,
                productSku: true,
                unitPrice: true,
                orderedQty: true,
                receivedQty: true,
                pendingQty: true,
                totalAmount: true,
              },
            },
            _count: { select: { receipts: true, payments: true } },
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
        }),
        db.purchaseOrder.count({ where }),
      ]);

      return NextResponse.json(
        {
          success: true,
          data: orders,
          pagination: { total, page, limit, pages: Math.ceil(total / limit) },
        },
        { headers },
      );
    } catch (error: unknown) {
      return NextResponse.json(
        { success: false, message: (error instanceof Error ? error.message : String(error)) },
        { status: 500, headers },
      );
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: [],
      pagination: { total: 0, page: 1, limit, pages: 0 },
    },
    { headers },
  );
}

// POST /api/admin/purchases — Create a new Purchase Order (DRAFT)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();

  if (
    !staff ||
    (staff.role !== "SUPER_ADMIN" &&
      staff.role !== "REGIONAL_MANAGER" &&
      staff.role !== "STORE_MANAGER")
  ) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      storeId,
      supplierId,
      supplierName,
      expectedDelivery,
      orderDate,
      invoiceNumber,
      notes,
      items,
      shippingCost = 0,
      directStockUpdate = false,
    } = body;

    const cleanSupplierName =
      typeof supplierName === "string" ? supplierName.trim() : "";

    if (!storeId || (!supplierId && !cleanSupplierName) || !items?.length) {
      return NextResponse.json(
        {
          success: false,
          message: "storeId, supplier (or supplierName), and at least one item are required",
        },
        { status: 400, headers },
      );
    }

    // STORE_MANAGER can only create for their own store
    if (
      staff.role === "STORE_MANAGER" &&
      staff.storeId &&
      staff.storeId !== storeId
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "You can only create purchase orders for your own store",
        },
        { status: 403, headers },
      );
    }

    if (process.env.DATABASE_URL) {
      let resolvedSupplierId = supplierId as string | undefined;
      if (!resolvedSupplierId && cleanSupplierName) {
        const existingSupplier = await db.supplier.findFirst({
          where: { name: { equals: cleanSupplierName, mode: "insensitive" } },
          select: { id: true },
        });
        if (existingSupplier) {
          resolvedSupplierId = existingSupplier.id;
        } else {
          const createdSupplier = await db.supplier.create({
            data: {
              name: cleanSupplierName,
              phone: "N/A",
              status: "Active",
            },
            select: { id: true },
          });
          resolvedSupplierId = createdSupplier.id;
        }
      }

      if (!resolvedSupplierId) {
        return NextResponse.json(
          { success: false, message: "Valid supplier is required" },
          { status: 400, headers },
        );
      }

      // Generate PO number
      const count = await db.purchaseOrder.count();
      const poNumber = `PO-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

      // Compute totals from items
      let subtotal = 0;
      let taxAmount = 0;
      const enrichedItems: Prisma.PurchaseOrderItemUncheckedCreateWithoutPurchaseOrderInput[] = [];

      for (const item of items) {
        const product = await db.product.findUnique({
          where: { id: item.productId },
        });
        if (!product) continue;

        const lineTotal = item.qty * item.unitPrice;
        const lineTax =
          lineTotal * ((item.taxRate || product.gstRate || 0) / 100);
        const lineDiscount = item.discountAmount || 0;
        const lineNetTotal = lineTotal + lineTax - lineDiscount;

        subtotal += lineTotal;
        taxAmount += lineTax;

        enrichedItems.push({
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          orderedQty: item.qty,
          pendingQty: item.qty,
          unitPrice: item.unitPrice,
          taxRate: item.taxRate || product.gstRate || 0,
          taxAmount: lineTax,
          discountAmount: lineDiscount,
          totalAmount: lineNetTotal,
        });
      }

      const totalAmount = subtotal + taxAmount + shippingCost;
      const resolvedOrderDate = orderDate ? new Date(orderDate) : new Date();

      if (directStockUpdate) {
        const result = await db.$transaction(async (tx) => {
          const targetStore = await tx.store.findUnique({
            where: { id: storeId },
            select: { id: true, code: true, name: true, isCentralHub: true },
          });

          const po = await tx.purchaseOrder.create({
            data: {
              poNumber,
              storeId,
              supplierId: resolvedSupplierId,
              status: "RECEIVED",
              orderDate: resolvedOrderDate,
              expectedDelivery: expectedDelivery
                ? new Date(expectedDelivery)
                : resolvedOrderDate,
              invoiceNumber: invoiceNumber || null,
              notes: notes || null,
              subtotal,
              taxAmount,
              shippingCost,
              totalAmount,
              amountDue: totalAmount,
              paymentStatus: "UNPAID",
              createdByStaffId: staff.id,
              items: {
                create: enrichedItems.map((it) => ({
                  ...it,
                  receivedQty: it.orderedQty,
                  pendingQty: 0,
                })),
              },
            },
            include: {
              store: true,
              supplier: true,
              items: true,
            },
          });

          const receiptNumber = `GRN-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;
          await tx.goodsReceipt.create({
            data: {
              receiptNumber,
              purchaseOrderId: po.id,
              receivedByStaffId: staff.id,
              notes: invoiceNumber
                ? `Direct Purchase Entry · Invoice #${invoiceNumber}`
                : "Direct Purchase Entry",
              items: {
                create: po.items.map((poItem) => ({
                  purchaseOrderItemId: poItem.id,
                  receivedQty: poItem.orderedQty,
                })),
              },
            },
          });

          const stockUpdates: Array<{
            productId: string;
            productName: string;
            previousStock: number;
            purchaseQty: number;
            finalStock: number;
          }> = [];

          for (const poItem of po.items) {
            const existingInv = await tx.storeInventory.findUnique({
              where: {
                storeId_productId: {
                  storeId,
                  productId: poItem.productId,
                },
              },
            });

            const previousStock = existingInv?.quantity ?? 0;
            const purchaseQty = poItem.orderedQty;
            const finalStock = previousStock + purchaseQty;
            const reserved = existingInv?.reservedQuantity ?? 0;
            const available = Math.max(0, finalStock - reserved);
            const lowThreshold = existingInv?.lowStockThreshold ?? 5;
            const newStatus =
              finalStock === 0
                ? "OUT_OF_STOCK"
                : finalStock <= lowThreshold
                  ? "LOW_STOCK"
                  : "IN_STOCK";

            await tx.storeInventory.upsert({
              where: {
                storeId_productId: {
                  storeId,
                  productId: poItem.productId,
                },
              },
              update: {
                quantity: finalStock,
                availableQuantity: available,
                status: newStatus,
              },
              create: {
                storeId,
                productId: poItem.productId,
                quantity: finalStock,
                availableQuantity: available,
                reservedQuantity: 0,
                status: newStatus,
              },
            });

            if (
              targetStore &&
              (targetStore.isCentralHub || targetStore.code.toUpperCase() === "RANCHI")
            ) {
              await tx.product.update({
                where: { id: poItem.productId },
                data: {
                  stock: finalStock,
                  inStock: finalStock > 0,
                },
              });
            }

            await tx.inventoryTransaction.create({
              data: {
                storeId,
                productId: poItem.productId,
                transactionType: "RESTOCK",
                quantityBefore: previousStock,
                quantityChange: purchaseQty,
                quantityAfter: finalStock,
                referenceId: po.id,
                userId: staff.id,
                notes: `Purchase Entry ${poNumber}${invoiceNumber ? ` · Invoice #${invoiceNumber}` : ""}`,
              },
            });

            stockUpdates.push({
              productId: poItem.productId,
              productName: poItem.productName,
              previousStock,
              purchaseQty,
              finalStock,
            });
          }

          return { po, stockUpdates };
        });

        await recordAuditLog({
          actionCategory: "INVENTORY",
          action: "PURCHASE_DIRECT_STOCK_UPDATE",
          entityType: "PurchaseOrder",
          entityId: result.po.id,
          description: `Purchase entry ${result.po.poNumber} updated stock directly (${result.stockUpdates.map((u) => `${u.productName}: ${u.previousStock} → ${u.finalStock}`).join(", ")})`,
          actor: staff,
          storeId,
          metadata: {
            invoiceNumber: invoiceNumber || null,
            supplierId: resolvedSupplierId,
            stockUpdates: result.stockUpdates,
          },
        });

        return NextResponse.json(
          { success: true, data: result.po, stockUpdates: result.stockUpdates },
          { status: 201, headers },
        );
      }

      const po = await db.purchaseOrder.create({
        data: {
          poNumber,
          storeId,
          supplierId: resolvedSupplierId,
          status: "DRAFT",
          orderDate: resolvedOrderDate,
          expectedDelivery: expectedDelivery
            ? new Date(expectedDelivery)
            : null,
          invoiceNumber: invoiceNumber || null,
          notes: notes || null,
          subtotal,
          taxAmount,
          shippingCost,
          totalAmount,
          amountDue: totalAmount,
          paymentStatus: "UNPAID",
          createdByStaffId: staff.id,
          items: { create: enrichedItems },
        },
        include: {
          store: true,
          supplier: true,
          items: true,
        },
      });

      return NextResponse.json(
        { success: true, data: po },
        { status: 201, headers },
      );
    }

    const poNumber = `PO-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
    return NextResponse.json(
      { success: true, data: { id: `po-${Date.now()}`, poNumber } },
      { status: 201, headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500, headers },
    );
  }
}
