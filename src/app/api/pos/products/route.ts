import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { hasStoreAccess } from "@/lib/staffAuth";
import { resolveStoreRecord } from "@/lib/inventoryEngine";

export const dynamic = "force-dynamic";

/**
 * GET /api/pos/products
 * Returns authoritative store-specific catalog, real available stock, prices, and categories
 * scoped strictly to an authenticated staff member's authorized store.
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

    const { searchParams } = new URL(req.url);
    const requestedStore = (
      searchParams.get("storeId") ||
      searchParams.get("store") ||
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
        {
          success: false,
          error: `Forbidden: you are not authorized to access ${storeRecord.code} inventory`,
        },
        { status: 403 },
      );
    }

    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const categoryFilter = (searchParams.get("category") || "").trim();

    const dbProducts = await db.product.findMany({
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: { sortOrder: "asc" }, take: 3 },
        storeInventory: {
          where: { storeId: storeRecord.id },
          select: {
            quantity: true,
            reservedQuantity: true,
            reorderLevel: true,
            lowStockThreshold: true,
          },
        },
        storeSettings: {
          where: { storeId: storeRecord.id },
          select: {
            priceOverride: true,
            isEnabled: true,
            reorderLevel: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const mapped = dbProducts
      .filter((p) => {
        const setting = p.storeSettings?.[0];
        return setting ? setting.isEnabled : true;
      })
      .map((p) => {
        const inv = p.storeInventory?.[0];
        const setting = p.storeSettings?.[0];
        const available = Math.max(
          0,
          (inv?.quantity ?? 0) - (inv?.reservedQuantity ?? 0),
        );
        const unitPrice = Number(setting?.priceOverride ?? p.price);
        const categoryName = p.category?.name || "General";

        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          description: p.description,
          price: unitPrice,
          basePrice: p.price,
          mrp: p.mrp ?? unitPrice,
          gstRate: p.gstRate ?? 18,
          brand: p.brand,
          category: {
            id: p.category?.id || "",
            name: categoryName,
            slug: p.category?.slug || "",
          },
          categoryName,
          images: p.images.map((img, idx) => ({
            url: img.imageUrl,
            imageUrl: img.imageUrl,
            alt: img.altText || p.name,
            isPrimary: idx === 0,
          })),
          image: p.images?.[0]?.imageUrl || "/images/placeholder-product.png",
          stock: available,
          inStock: available > 0,
          minThreshold:
            setting?.reorderLevel ??
            inv?.reorderLevel ??
            inv?.lowStockThreshold ??
            10,
        };
      });

    const categories = Array.from(
      new Set(mapped.map((p) => p.categoryName).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));

    let filtered = mapped;
    if (categoryFilter && categoryFilter !== "ALL") {
      filtered = filtered.filter(
        (p) =>
          p.categoryName.toLowerCase() === categoryFilter.toLowerCase() ||
          p.category.slug.toLowerCase() === categoryFilter.toLowerCase(),
      );
    }

    if (search) {
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.brand.toLowerCase().includes(search) ||
          p.categoryName.toLowerCase().includes(search),
      );
    }

    return NextResponse.json({
      success: true,
      store: {
        id: storeRecord.id,
        code: storeRecord.code,
        name: storeRecord.name,
        city: storeRecord.city,
        state: storeRecord.state,
        address: storeRecord.address,
        pincode: storeRecord.pincode,
        phone: storeRecord.contactPhone,
        email: storeRecord.contactEmail,
        status: storeRecord.status,
      },
      categories,
      products: filtered,
      meta: {
        storeId: storeRecord.code,
        total: filtered.length,
      },
    });
  } catch (error) {
    console.error("GET /api/pos/products failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load store POS catalog" },
      { status: 500 },
    );
  }
}
