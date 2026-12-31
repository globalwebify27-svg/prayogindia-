import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";

// GET /api/admin/barcodes/lookup?code=<SKU_OR_ID_OR_SLUG>
// Returns complete details strictly for the single scanned product.
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const [admin, staff] = await Promise.all([
    getAuthenticatedAdmin(),
    getAuthenticatedStaff(),
  ]);
  if (!admin && !staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const incomingCode = (searchParams.get("code") || "").trim();
  // Support scanning encoded pipe-delimited barcode payloads like "SKU:PRG4020|N:b2b product|P:1230"
  const skuMatch = incomingCode.match(/(?:^|\|)SKU:([^|]+)/i);
  const rawCode = skuMatch ? skuMatch[1].trim() : incomingCode;
  if (!rawCode) {
    return NextResponse.json(
      { success: false, message: "Barcode or SKU is required." },
      { status: 400, headers },
    );
  }

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: false, message: "Database unavailable." },
      { status: 503, headers },
    );
  }

  try {
    const product = await db.product.findFirst({
      where: {
        OR: [
          { sku: { equals: rawCode, mode: "insensitive" } },
          { slug: { equals: rawCode.toLowerCase(), mode: "insensitive" } },
          { id: rawCode },
        ],
      },
      include: {
        category: {
          include: {
            parent: {
              include: {
                parent: {
                  include: { parent: true },
                },
              },
            },
          },
        },
        images: { orderBy: { sortOrder: "asc" } },
        variants: true,
        storeInventory: {
          include: {
            store: { select: { id: true, code: true, name: true, city: true } },
          },
          orderBy: { store: { name: "asc" } },
        },
      },
    });

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          message: `No product found for barcode / SKU "${rawCode}".`,
        },
        { status: 404, headers },
      );
    }

    // Build full category breadcrumb path from deepest node up to root
    const pathNames: string[] = [];
    let cursor: {
      name: string;
      parent?: { name: string; parent?: unknown } | null;
    } | null = product.category;
    while (cursor && pathNames.length < 6) {
      pathNames.unshift(cursor.name);
      cursor = (cursor.parent as typeof cursor) || null;
    }

    const rawSpecs =
      product.specifications && typeof product.specifications === "object"
        ? (product.specifications as Record<string, unknown>)
        : {};
    const rawShipping = (rawSpecs._shipping as Record<string, unknown>) || {};
    const shortDescription = Array.isArray(rawSpecs._shortDescription)
      ? rawSpecs._shortDescription.map((v) => String(v)).filter(Boolean)
      : [];

    const totalPhysical =
      product.storeInventory.length > 0
        ? product.storeInventory.reduce((s, i) => s + Math.max(0, i.quantity), 0)
        : Math.max(0, product.stock);
    const totalReserved = product.storeInventory.reduce(
      (s, i) => s + Math.max(0, i.reservedQuantity),
      0,
    );
    const totalAvailable = Math.max(0, totalPhysical - totalReserved);

    return NextResponse.json(
      {
        success: true,
        data: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          slug: product.slug,
          brand: product.brand,
          description: product.description,
          shortDescription,
          price: product.price,
          mrp: product.mrp,
          purchasePrice: product.purchasePrice,
          minSellingPrice: product.minSellingPrice,
          maxDiscountPct: product.maxDiscountPct,
          gstRate: product.gstRate ?? 18,
          weight: product.weight,
          inStock: totalAvailable > 0,
          stockSummary: {
            physical: totalPhysical,
            reserved: totalReserved,
            available: totalAvailable,
          },
          storeInventory: product.storeInventory.map((inv) => ({
            storeId: inv.storeId,
            storeCode: inv.store.code,
            storeName: inv.store.name,
            city: inv.store.city,
            physical: inv.quantity,
            reserved: inv.reservedQuantity,
            available: Math.max(0, inv.quantity - inv.reservedQuantity),
            status: inv.status,
          })),
          categoryPath: pathNames,
          images: product.images.map((img) => img.imageUrl).filter(Boolean),
          variants: product.variants.map((v) => ({
            id: v.id,
            name: v.name,
            price: v.price,
            stock: v.stock,
          })),
          hideFromStorefront: Boolean(rawSpecs._hideFromStorefront),
          isPopular: Boolean(rawSpecs._popular),
          shippingTag:
            (typeof rawShipping.shippingTag === "string" &&
              rawShipping.shippingTag) ||
            product.tags?.[0] ||
            "Standard Product",
          updatedAt: product.updatedAt,
        },
      },
      { headers },
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message:
          err instanceof Error ? err.message : "Failed to look up product.",
      },
      { status: 500, headers },
    );
  }
}
