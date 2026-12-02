import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import { recordAuditLog } from "@/lib/auditLogger";
import { resolveCanonicalCategoryPair } from "@/lib/categoryResolver";
import {
  resolveDbProductCategoryForWrite,
  ResolvedDbWriteCategory,
} from "@/lib/categoryDbResolver";

export type BulkProductUpdateAction =
  | "PRICE_PERCENT"
  | "PRICE_FLAT"
  | "MRP_UPDATE"
  | "DISCOUNT_PERCENT"
  | "GST_RATE"
  | "SKU_PREFIX"
  | "CATEGORY_UPDATE";

const ALLOWED_ACTIONS = new Set<BulkProductUpdateAction>([
  "PRICE_PERCENT",
  "PRICE_FLAT",
  "MRP_UPDATE",
  "DISCOUNT_PERCENT",
  "GST_RATE",
  "SKU_PREFIX",
  "CATEGORY_UPDATE",
]);

const NUMERIC_ACTIONS = new Set<BulkProductUpdateAction>([
  "PRICE_PERCENT",
  "PRICE_FLAT",
  "MRP_UPDATE",
  "DISCOUNT_PERCENT",
  "GST_RATE",
]);

class SkuCollisionError extends Error {
  constructor(sku: string) {
    super(`SKU collision detected for "${sku}". Aborting bulk update.`);
    this.name = "SkuCollisionError";
  }
}

export async function POST(request: Request) {
  const headers = getSecurityHeaders();

  const staff =
    (await getAuthenticatedAdmin()) || (await getAuthenticatedStaff());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized. Admin or Staff session required." },
      { status: 401, headers },
    );
  }

  const allowedRoles = ["SUPER_ADMIN", "REGIONAL_MANAGER", "ADMIN"];
  if (!allowedRoles.includes(String(staff.role || ""))) {
    return NextResponse.json(
      {
        success: false,
        message: "Forbidden. Admin or Regional Manager role required for bulk product updates.",
      },
      { status: 403, headers },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database connection not configured." },
      { status: 503, headers },
    );
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const rawAction = String(body.action || "").trim().toUpperCase() as BulkProductUpdateAction;
    const rawIds = Array.isArray(body.productIds) ? body.productIds : [];
    const cleanProductIds = Array.from(
      new Set(rawIds.map((id) => String(id || "").trim()).filter(Boolean)),
    );

    if (!ALLOWED_ACTIONS.has(rawAction)) {
      return NextResponse.json(
        { success: false, message: `Unsupported bulk action: ${rawAction || "EMPTY"}` },
        { status: 400, headers },
      );
    }

    if (cleanProductIds.length === 0) {
      return NextResponse.json(
        { success: false, message: "At least one productId must be selected." },
        { status: 400, headers },
      );
    }

    const numVal = Number(body.value);
    if (NUMERIC_ACTIONS.has(rawAction) && !Number.isFinite(numVal)) {
      return NextResponse.json(
        { success: false, message: `A valid numeric value is required for ${rawAction}.` },
        { status: 400, headers },
      );
    }

    if (rawAction === "GST_RATE" && (numVal < 0 || numVal > 100)) {
      return NextResponse.json(
        { success: false, message: "GST rate must be between 0% and 100%." },
        { status: 400, headers },
      );
    }

    const cleanPrefix =
      rawAction === "SKU_PREFIX"
        ? String(body.value || "")
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9-]/g, "")
        : "";

    if (rawAction === "SKU_PREFIX" && !cleanPrefix) {
      return NextResponse.json(
        { success: false, message: "A valid alphanumeric SKU prefix is required." },
        { status: 400, headers },
      );
    }

    const targetCategoryRaw = String(body.targetCategory || body.value || "").trim();
    const targetSubcategoryRaw = String(body.targetSubcategory || "").trim();

    if (rawAction === "CATEGORY_UPDATE" && !targetCategoryRaw) {
      return NextResponse.json(
        { success: false, message: "Target category is required for CATEGORY_UPDATE." },
        { status: 400, headers },
      );
    }

    let resolvedCategory: ResolvedDbWriteCategory | null = null;
    if (rawAction === "CATEGORY_UPDATE") {
      resolvedCategory = await resolveDbProductCategoryForWrite({
        categoryName: targetCategoryRaw,
        subcategory: targetSubcategoryRaw || undefined,
      });
    }

    const updatedProducts = await db.$transaction(async (tx) => {
      const existingProducts = await tx.product.findMany({
        where: {
          OR: [
            { id: { in: cleanProductIds } },
            { sku: { in: cleanProductIds } },
          ],
        },
        select: {
          id: true,
          sku: true,
          name: true,
          price: true,
          mrp: true,
          gstRate: true,
          categoryId: true,
          specifications: true,
        },
      });

      if (existingProducts.length === 0) {
        return [];
      }

      const results: Array<{
        id: string;
        sku: string;
        name: string;
        price: number;
        mrp: number | null;
        gstRate: number;
        categoryId: string;
        category?: string;
        subcategory?: string;
        discount?: string;
      }> = [];

      for (const prod of existingProducts) {
        const updateData: Prisma.ProductUncheckedUpdateInput = {};
        let computedDiscountLabel: string | undefined;
        let computedSubcategory: string | undefined;

        switch (rawAction) {
          case "PRICE_PERCENT": {
            const newPrice = Math.max(1, Math.round(prod.price * (1 + numVal / 100)));
            const currentMrp = prod.mrp ?? Math.round(newPrice * 1.25);
            updateData.price = newPrice;
            if (currentMrp < newPrice) {
              updateData.mrp = Math.round(newPrice * 1.25);
            }
            break;
          }
          case "PRICE_FLAT": {
            const newPrice = Math.max(1, Math.round(prod.price + numVal));
            const currentMrp = prod.mrp ?? Math.round(newPrice * 1.2);
            updateData.price = newPrice;
            if (currentMrp < newPrice) {
              updateData.mrp = Math.round(newPrice * 1.2);
            }
            break;
          }
          case "MRP_UPDATE": {
            const markupPercent = Math.max(0, numVal);
            updateData.mrp = Math.max(
              prod.price,
              Math.round(prod.price * (1 + markupPercent / 100)),
            );
            break;
          }
          case "DISCOUNT_PERCENT": {
            const discPercent = Math.max(0, Math.min(99, numVal));
            const baseMrp = Math.max(
              prod.price,
              prod.mrp ?? Math.round(prod.price * 1.25),
            );
            const discountedPrice = Math.max(
              1,
              Math.round(baseMrp * (1 - discPercent / 100)),
            );
            updateData.mrp = baseMrp;
            updateData.price = discountedPrice;
            computedDiscountLabel =
              discPercent > 0 ? `${Math.round(discPercent)}% OFF` : undefined;
            break;
          }
          case "GST_RATE": {
            updateData.gstRate = Math.round(numVal);
            break;
          }
          case "SKU_PREFIX": {
            if (!prod.sku.startsWith(cleanPrefix)) {
              const candidateSku = `${cleanPrefix}-${prod.sku.replace(/^PRG-/, "")}`;
              const collision = await tx.product.findFirst({
                where: { sku: candidateSku, id: { not: prod.id } },
                select: { id: true },
              });
              if (collision) {
                throw new SkuCollisionError(candidateSku);
              }
              updateData.sku = candidateSku;
            }
            break;
          }
          case "CATEGORY_UPDATE": {
            if (resolvedCategory) {
              updateData.categoryId = resolvedCategory.categoryId;
              const existingSpecs =
                prod.specifications &&
                typeof prod.specifications === "object" &&
                !Array.isArray(prod.specifications)
                  ? { ...(prod.specifications as Record<string, unknown>) }
                  : {};
              const previousSubcat =
                typeof existingSpecs._subcategory === "string"
                  ? existingSpecs._subcategory
                  : undefined;
              const normalizedPair = resolveCanonicalCategoryPair(
                resolvedCategory.categoryName,
                targetSubcategoryRaw || previousSubcat,
              );
              computedSubcategory = normalizedPair.subcategory;
              existingSpecs._subcategory = normalizedPair.subcategory;
              updateData.specifications = existingSpecs as Prisma.InputJsonValue;
            }
            break;
          }
        }

        const updated = await tx.product.update({
          where: { id: prod.id },
          data: updateData,
          select: {
            id: true,
            sku: true,
            name: true,
            price: true,
            mrp: true,
            gstRate: true,
            categoryId: true,
          },
        });

        results.push({
          ...updated,
          ...(resolvedCategory
            ? {
                category: resolvedCategory.categoryName,
                subcategory: computedSubcategory || resolvedCategory.subcategory,
              }
            : {}),
          ...(computedDiscountLabel ? { discount: computedDiscountLabel } : {}),
        });
      }

      return results;
    });

    if (updatedProducts.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "None of the selected products were found in PostgreSQL.",
        },
        { status: 404, headers },
      );
    }

    await recordAuditLog({
      actionCategory: "PRODUCT_CATALOG",
      action: `BULK_${rawAction}`,
      entityType: "Product",
      entityId: updatedProducts[0].id,
      description: `Bulk updated ${updatedProducts.length} product(s) using ${rawAction}${
        rawAction === "CATEGORY_UPDATE" && resolvedCategory
          ? ` -> ${resolvedCategory.categoryName}`
          : ""
      }`,
      actor: staff,
      metadata: {
        action: rawAction,
        value: body.value ?? null,
        targetCategory: resolvedCategory?.categoryName ?? null,
        updatedCount: updatedProducts.length,
        productIds: updatedProducts.map((p) => p.id),
      },
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        action: rawAction,
        updatedCount: updatedProducts.length,
        updatedProducts,
      },
      { status: 200, headers },
    );
  } catch (err) {
    if (err instanceof SkuCollisionError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: 409, headers },
      );
    }

    console.error("[POST /api/admin/products/bulk-update] Error:", err);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to persist bulk product updates.",
      },
      { status: 500, headers },
    );
  }
}
