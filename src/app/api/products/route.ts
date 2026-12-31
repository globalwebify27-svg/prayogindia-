import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { PRODUCTS } from "@/data/mockData";
import { resolveCanonicalCategoryPair } from "@/lib/categoryResolver";
import type { Prisma } from "@prisma/client";
import {
  getCachedProductsApiPayload,
  setCachedProductsApiPayload,
} from "@/lib/productsCache";

// Allowed Predefined Sorting Whitelist
const ALLOWED_SORT_OPTIONS = ["newest", "price-asc", "price-desc", "name"];

// GET /api/products - Customer Product List with Search, Multi-Filter, Safe Sort & Server Pagination
// Supports ?tag=new-arrivals | trending | deals for dynamic homepage sections
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category")?.trim();
    const search = searchParams.get("q")?.trim();
    const minPriceParam = searchParams.get("minPrice");
    const maxPriceParam = searchParams.get("maxPrice");
    const inStockOnly = searchParams.get("inStock") === "true";
    const sortParam = searchParams.get("sort") || "newest";
    const isLite =
      searchParams.get("lite") === "1" || searchParams.get("lite") === "true";

    // Tag-based filtering for dynamic homepage sections:
    // ?tag=new-arrivals → newest products (createdAt DESC)
    // ?tag=trending     → highest rated (rating DESC)
    // ?tag=deals        → ≥20% discount, in-stock only (discount DESC)
    const tag = searchParams.get("tag")?.toLowerCase().trim();

    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.max(
      1,
      Math.min(100, parseInt(searchParams.get("limit") || "12", 10)),
    );

    // Validate & Clamp Price Range Filters
    let minPrice: number | null = null;
    let maxPrice: number | null = null;

    if (minPriceParam) {
      const parsedMin = parseFloat(minPriceParam);
      if (!isNaN(parsedMin) && parsedMin >= 0) minPrice = parsedMin;
    }
    if (maxPriceParam) {
      const parsedMax = parseFloat(maxPriceParam);
      if (!isNaN(parsedMax) && parsedMax >= 0) maxPrice = parsedMax;
    }

    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Invalid price range: minPrice cannot be greater than maxPrice.",
        },
        { status: 400 },
      );
    }

    // Validate Sort Whitelist
    const safeSort = ALLOWED_SORT_OPTIONS.includes(sortParam)
      ? sortParam
      : "newest";

    // 1. PostgreSQL Relational Database Mode
    if (process.env.DATABASE_URL) {
      const cacheKey = searchParams.toString();
      const cached = getCachedProductsApiPayload(cacheKey);
      if (cached) {
        return NextResponse.json(cached, {
          headers: {
            "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
            "X-Cache": "HIT",
          },
        });
      }

      const where: Prisma.ProductWhereInput = {};

      if (category && category !== "all") {
        where.OR = [
          { categoryId: category },
          { category: { slug: { equals: category, mode: "insensitive" } } },
          { category: { name: { contains: category, mode: "insensitive" } } },
          { category: { parent: { slug: { equals: category, mode: "insensitive" } } } },
          { category: { parent: { name: { contains: category, mode: "insensitive" } } } },
          { category: { parent: { parent: { slug: { equals: category, mode: "insensitive" } } } } },
          { category: { parent: { parent: { name: { contains: category, mode: "insensitive" } } } } },
          { category: { parent: { parent: { parent: { slug: { equals: category, mode: "insensitive" } } } } } },
          { category: { parent: { parent: { parent: { name: { contains: category, mode: "insensitive" } } } } } },
        ];
      }

      if (search) {
        where.OR = [
          { name: { contains: search, mode: "insensitive" } },
          { sku: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
          { brand: { contains: search, mode: "insensitive" } },
        ];
      }

      if (inStockOnly || tag === "deals") {
        where.inStock = true;
      }

      if (minPrice !== null || maxPrice !== null) {
        where.price = {};
        if (minPrice !== null) where.price.gte = minPrice;
        if (maxPrice !== null) where.price.lte = maxPrice;
      }

      // Determine sort order based on tag or sort param
      let orderBy:
        | Prisma.ProductOrderByWithRelationInput
        | Prisma.ProductOrderByWithRelationInput[] = { createdAt: "desc" };
      if (tag === "new-arrivals") orderBy = { createdAt: "desc" };
      else if (tag === "trending")
        orderBy = [{ rating: "desc" }, { reviewCount: "desc" }];
      else if (tag === "deals") orderBy = { mrp: "desc" };
      else if (safeSort === "price-asc") orderBy = { price: "asc" };
      else if (safeSort === "price-desc") orderBy = { price: "desc" };
      else if (safeSort === "name") orderBy = { name: "asc" };

      const [products, total] = await Promise.all([
        isLite
          ? db.product.findMany({
              where,
              select: {
                id: true,
                slug: true,
                sku: true,
                name: true,
                brand: true,
                price: true,
                mrp: true,
                rating: true,
                reviewCount: true,
                stock: true,
                inStock: true,
                gstRate: true,
                categoryId: true,
                specifications: true,
                category: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    image: true,
                    parent: {
                      select: { id: true, name: true, slug: true, image: true },
                    },
                  },
                },
                images: {
                  orderBy: { sortOrder: "asc" },
                  take: 2,
                  select: { imageUrl: true, altText: true },
                },
                storeInventory: {
                  where: {
                    store: {
                      OR: [{ code: "RANCHI" }, { isCentralHub: true }],
                    },
                  },
                  select: {
                    quantity: true,
                    availableQuantity: true,
                    status: true,
                  },
                },
              },
              orderBy,
              skip: (page - 1) * limit,
              take: limit,
            })
          : db.product.findMany({
              where,
              include: {
                category: {
                  include: {
                    parent: {
                      select: { id: true, name: true, slug: true, image: true },
                    },
                  },
                },
                images: { orderBy: { sortOrder: "asc" }, take: 2 },
                variants: true,
                storeInventory: {
                  where: {
                    store: {
                      OR: [{ code: "RANCHI" }, { isCentralHub: true }],
                    },
                  },
                  select: {
                    quantity: true,
                    availableQuantity: true,
                    status: true,
                  },
                },
              },
              orderBy,
              skip: (page - 1) * limit,
              take: limit,
            }),
        db.product.count({ where }),
      ]);

      // Hide B2B-only / storefront-hidden products from public website & mobile app
      const visibleProducts = products.filter((p) => {
        const specs =
          p.specifications && typeof p.specifications === "object"
            ? (p.specifications as Record<string, unknown>)
            : null;
        return !specs?._hideFromStorefront;
      });

      // Post-filter deals: keep only items with ≥20% discount
      const filteredProducts =
        tag === "deals"
          ? visibleProducts.filter(
              (p) =>
                p.mrp &&
                p.price &&
                p.mrp > 0 &&
                (p.mrp - p.price) / p.mrp >= 0.2,
            )
          : visibleProducts;

      // Online Storefront Rule: Availability is strictly calculated from Ranchi Main Branch
      const mappedProducts = filteredProducts.map((p) => {
        const ranchiInv = p.storeInventory?.[0];
        const effectiveAvailable =
          ranchiInv !== undefined ? ranchiInv.availableQuantity : p.stock;
        const isAvailable = effectiveAvailable > 0;

        const rawSpecs =
          p.specifications && typeof p.specifications === "object"
            ? (p.specifications as Record<string, unknown>)
            : {};
        const resolvedCat = resolveCanonicalCategoryPair(
          p.category?.name,
          typeof rawSpecs._subcategory === "string" ? rawSpecs._subcategory : "",
          p.category?.parent || null,
        );
        const parentCat = p.category?.parent || p.category;

        return {
          ...p,
          // In lite mode, keep only lightweight metadata needed by product cards
          ...(isLite
            ? {
                specifications: {
                  ...(typeof rawSpecs._subcategory === "string"
                    ? { _subcategory: rawSpecs._subcategory }
                    : {}),
                  ...(rawSpecs._popular ? { _popular: true } : {}),
                },
              }
            : {}),
          category: {
            id: parentCat?.id || p.categoryId || "",
            name: resolvedCat.categoryName,
            slug: resolvedCat.categorySlug,
            image: parentCat?.image || null,
          },
          categoryName: resolvedCat.categoryName,
          subcategory: resolvedCat.subcategory,
          stock: effectiveAvailable,
          availableQuantity: effectiveAvailable,
          inStock: isAvailable,
        };
      });

      const responsePayload = {
        success: true,
        data: mappedProducts,
        pagination: {
          page,
          limit,
          total: tag === "deals" ? mappedProducts.length : total,
          totalPages:
            Math.ceil(
              (tag === "deals" ? mappedProducts.length : total) / limit,
            ) || 1,
        },
        source: "database",
      };

      setCachedProductsApiPayload(cacheKey, responsePayload);

      return NextResponse.json(responsePayload, {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
          "X-Cache": "MISS",
        },
      });
    }

    // 2. Mock Fallback Filtering Mode
    let result = [...PRODUCTS];

    if (category && category !== "all") {
      result = result.filter(
        (p) =>
          p.category.toLowerCase().replace(/\s+/g, "-") ===
          category.toLowerCase(),
      );
    }

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)),
      );
    }

    if (inStockOnly) {
      result = result.filter((p) => p.inStock);
    }

    if (minPrice !== null) {
      result = result.filter((p) => p.price >= minPrice!);
    }
    if (maxPrice !== null) {
      result = result.filter((p) => p.price <= maxPrice!);
    }

    // Apply tag-based sorting/filtering on mock data
    if (tag === "deals") {
      result = result.filter(
        (p) => p.mrp > 0 && (p.mrp - p.price) / p.mrp >= 0.2,
      );
      result.sort(
        (a, b) => (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp,
      );
    } else if (tag === "trending") {
      result.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
    } else if (tag === "new-arrivals") {
      // In mock mode, reverse order simulates newest-first
      result = result.slice().reverse();
    } else if (safeSort === "price-asc") {
      result.sort((a, b) => a.price - b.price);
    } else if (safeSort === "price-desc") {
      result.sort((a, b) => b.price - a.price);
    } else if (safeSort === "name") {
      result.sort((a, b) => a.name.localeCompare(b.name));
    }

    const total = result.length;
    const paginatedItems = result.slice((page - 1) * limit, page * limit);

    return NextResponse.json({
      success: true,
      data: paginatedItems,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
      source: "mock",
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to fetch products catalogue." },
      { status: 500 },
    );
  }
}
