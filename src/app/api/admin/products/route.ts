import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import {
  calculateMaxDiscountPct,
  calculateMinSellingPrice,
} from "@/lib/discountGuard";
import { PRODUCTS } from "@/data/mockData";
import { registerProductInEngine } from "@/lib/inventoryEngine";
import { resolveCanonicalCategoryPair } from "@/lib/categoryResolver";
import { resolveDbProductCategoryForWrite } from "@/lib/categoryDbResolver";

// GET /api/admin/products - List All Products for Admin Management
export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim();
  const category = searchParams.get("category");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "15", 10)),
  );

  if (process.env.DATABASE_URL) {
    try {
      const where: Record<string, unknown> = {};
      if (category && category !== "all") where.categoryId = category;
      if (q) {
        where.OR = [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
        ];
      }

      const [items, total] = await Promise.all([
        db.product.findMany({
          where,
          include: {
            category: {
              include: {
                parent: { select: { id: true, name: true, slug: true, image: true } },
              },
            },
            images: true,
            variants: true,
            storeInventory: {
              select: {
                quantity: true,
                availableQuantity: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.product.count({ where }),
      ]);

      const enrichedItems = items.map((p) => {
        const rawSpecs =
          p.specifications && typeof p.specifications === "object"
            ? (p.specifications as Record<string, unknown>)
            : {};
        const rawShipping = (rawSpecs._shipping as Record<string, unknown>) || {};
        const rawSeo = (rawSpecs._seo as Record<string, unknown>) || {};
        const cleanSpecs = Object.fromEntries(
          Object.entries(rawSpecs).filter(
            ([k, v]) =>
              !k.startsWith("_") &&
              ![
                "airFreightAllowed",
                "surfaceFreightAllowed",
                "localPickupAllowed",
                "airFreightCharge",
                "surfaceFreightCharge",
                "pickupCharge",
                "shippingTag",
              ].includes(k) &&
              typeof v !== "object",
          ),
        );

        const liveStock =
          Array.isArray(p.storeInventory) && p.storeInventory.length > 0
            ? p.storeInventory.reduce(
                (sum: number, inv: { quantity?: number; availableQuantity?: number }) =>
                  sum + (inv.quantity ?? inv.availableQuantity ?? 0),
                0,
              )
            : p.stock;

        const resolvedCat = resolveCanonicalCategoryPair(
          p.category?.name,
          typeof rawSpecs._subcategory === "string" ? rawSpecs._subcategory : "",
          p.category?.parent || null,
        );
        const parentCat = p.category?.parent || p.category;

        return {
          ...p,
          category: {
            id: parentCat?.id || p.categoryId || "",
            name: resolvedCat.categoryName,
            slug: resolvedCat.categorySlug,
          },
          categoryName: resolvedCat.categoryName,
          stock: liveStock,
          inStock: liveStock > 0,
          subcategory: resolvedCat.subcategory,
          subSubcategory:
            typeof rawSpecs._subSubcategory === "string"
              ? rawSpecs._subSubcategory
              : "",
          subSubSubcategory:
            typeof rawSpecs._subSubSubcategory === "string"
              ? rawSpecs._subSubSubcategory
              : "",
          categoryPath: Array.isArray(rawSpecs._categoryPath)
            ? rawSpecs._categoryPath.map((v: unknown) => String(v)).filter(Boolean)
            : [resolvedCat.categoryName, resolvedCat.subcategory].filter(Boolean),
          videoUrl: rawSpecs._videoUrl || "",
          gstPercent: p.gstRate ?? 18,
          shortDescription: Array.isArray(rawSpecs._shortDescription)
            ? rawSpecs._shortDescription.map((v: unknown) => String(v)).filter(Boolean)
            : [],
          whatsIncluded: Array.isArray(rawSpecs._whatsIncluded)
            ? rawSpecs._whatsIncluded
            : [],
          documents: Array.isArray(rawSpecs._documents)
            ? rawSpecs._documents
            : [],
          specs: {
            ...cleanSpecs,
            _seo: rawSeo,
          },
          weightGrams: p.weight || rawShipping.weightGrams || 250,
          dimensionsCm: rawShipping.dimensionsCm || {
            length: 15,
            width: 10,
            height: 5,
          },
          shippingTag:
            rawShipping.shippingTag ||
            rawSpecs.shippingTag ||
            p.tags?.[0] ||
            "Standard Product",
          airFreightAllowed:
            typeof rawShipping.airFreightAllowed === "boolean"
              ? rawShipping.airFreightAllowed
              : typeof rawSpecs.airFreightAllowed === "boolean"
                ? rawSpecs.airFreightAllowed
                : true,
          surfaceFreightAllowed:
            typeof rawShipping.surfaceFreightAllowed === "boolean"
              ? rawShipping.surfaceFreightAllowed
              : typeof rawSpecs.surfaceFreightAllowed === "boolean"
                ? rawSpecs.surfaceFreightAllowed
                : true,
          localPickupAllowed:
            typeof rawShipping.localPickupAllowed === "boolean"
              ? rawShipping.localPickupAllowed
              : typeof rawSpecs.localPickupAllowed === "boolean"
                ? rawSpecs.localPickupAllowed
                : true,
          airFreightCharge:
            rawShipping.airFreightCharge ?? rawSpecs.airFreightCharge ?? 149,
          surfaceFreightCharge:
            rawShipping.surfaceFreightCharge ??
            rawSpecs.surfaceFreightCharge ??
            99,
          pickupCharge: rawShipping.pickupCharge ?? rawSpecs.pickupCharge ?? 0,
          isBatteryProduct: Boolean(rawShipping.isBatteryProduct),
          isHazardousItem: Boolean(rawShipping.isHazardousItem),
          isFragileItem: Boolean(rawShipping.isFragileItem),
          isDangerousGoods: Boolean(rawShipping.isDangerousGoods),
          isPopular: Boolean(rawSpecs._popular),
          hideFromStorefront: Boolean(rawSpecs._hideFromStorefront),
        };
      });

      return NextResponse.json({
        success: true,
        data: {
          items: enrichedItems,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to fetch products.";
      return NextResponse.json({ success: false, message }, { status: 500 });
    }
  }

  // Mock Fallback
  let items = [...PRODUCTS];
  if (q)
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(q.toLowerCase()) ||
        p.sku.toLowerCase().includes(q.toLowerCase()),
    );
  if (category && category !== "all")
    items = items.filter((p) => p.category === category);

  return NextResponse.json({
    success: true,
    data: {
      items: items.slice((page - 1) * limit, page * limit),
      total: items.length,
      page,
      limit,
      totalPages: Math.ceil(items.length / limit),
    },
  });
}

// POST /api/admin/products - Create New Product with Full Details & Cloudinary Media
export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Admin authentication required." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const {
      name,
      categoryId,
      categoryName,
      subcategory,
      price,
      mrp,
      purchasePrice,
      minSellingPrice,
      maxDiscountPct,
      salesmanIncentivePct,
      stock,
      sku,
      description,
      shortDescription = [],
      brand = "Prayog India",
      images = [],
      videoUrl = "",
      features = [],
      applications = [],
      whatsIncluded = [],
      documents = [],
      specs = {},
      weightGrams = 250,
      dimensionsCm = { length: 15, width: 10, height: 5 },
      shippingTag = "Standard",
      airFreightAllowed = true,
      surfaceFreightAllowed = true,
      localPickupAllowed: _localPickupAllowed = true,
      airFreightCharge = 149,
      surfaceFreightCharge = 99,
      pickupCharge = 0,
      shippingCharge,
      isBatteryProduct: _isBatteryProduct = false,
      isHazardousItem: _isHazardousItem = false,
      isFragileItem: _isFragileItem = false,
      isDangerousGoods: _isDangerousGoods = false,
      metaTitle,
      metaDescription,
      metaKeywords,
      canonicalUrl,
      ogImage,
      indexFollow,
      structuredDataType,
      seoSlug,
    } = body;

    if (!name || !price || !sku || !description) {
      return NextResponse.json(
        {
          success: false,
          message: "Name, price, SKU, and description are required.",
        },
        { status: 400 },
      );
    }

    const cleanSku = String(sku).trim().toUpperCase();
    const rawSlugCandidate = (seoSlug && typeof seoSlug === "string" && seoSlug.trim())
      ? seoSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "")
      : name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)+/g, "");

    const baseSlug = rawSlugCandidate || "product";

    let slug = baseSlug;

    if (process.env.DATABASE_URL) {
      // Find a collision-free slug
      let count = 1;
      while (await db.product.findUnique({ where: { slug } })) {
        slug = `${baseSlug}-${cleanSku.toLowerCase()}${count > 1 ? `-${count}` : ""}`;
        count++;
        // If still colliding, append timestamp
        if (count > 5) {
          slug = `${baseSlug}-${Date.now().toString(36)}`;
          break;
        }
      }
    }

    const parsedPrice = parseFloat(price);
    const parsedMrp = mrp ? parseFloat(mrp) : Math.round(parsedPrice * 1.3);
    const parsedStock = parseInt(String(stock || 0), 10);
    const inStock = parsedStock > 0;

    // Primary image is the first one if provided, otherwise empty
    const primaryImage = images.length > 0 ? (images[0] || "").trim() : "";

    const finalSeo = {
      metaTitle: metaTitle || `${name} - Buy Online at Best Price | Prayog India`,
      metaDescription: metaDescription || description?.slice(0, 160) || "",
      metaKeywords: Array.isArray(metaKeywords) ? metaKeywords : [],
      canonicalUrl: canonicalUrl || `https://www.prayogindia.com/products/${slug}`,
      ogImage: ogImage || primaryImage,
      indexFollow: typeof indexFollow === "boolean" ? indexFollow : true,
      structuredDataType: structuredDataType || "Product",
    };

    const finalShipping = {
      shippingTag: shippingTag || "Standard Product",
      airFreightAllowed: typeof airFreightAllowed === "boolean" ? airFreightAllowed : (shippingTag !== "Battery Product" && !_isBatteryProduct),
      surfaceFreightAllowed: typeof surfaceFreightAllowed === "boolean" ? surfaceFreightAllowed : true,
      localPickupAllowed: typeof _localPickupAllowed === "boolean" ? _localPickupAllowed : true,
      airFreightCharge: airFreightCharge !== undefined && airFreightCharge !== null ? Number(airFreightCharge) : 149,
      surfaceFreightCharge: surfaceFreightCharge !== undefined && surfaceFreightCharge !== null ? Number(surfaceFreightCharge) : 99,
      pickupCharge: pickupCharge !== undefined && pickupCharge !== null ? Number(pickupCharge) : 0,
      shippingCharge: shippingCharge !== undefined ? Number(shippingCharge) : undefined,
      weightGrams: Number(weightGrams) || 250,
      dimensionsCm: dimensionsCm || { length: 15, width: 10, height: 5 },
      isBatteryProduct: Boolean(_isBatteryProduct || shippingTag === "Battery Product"),
      isHazardousItem: Boolean(_isHazardousItem),
      isFragileItem: Boolean(_isFragileItem),
      isDangerousGoods: Boolean(_isDangerousGoods),
    };

    const finalSpecs = {
      ...(typeof specs === "object" && specs !== null ? specs : {}),
      _seo: finalSeo,
      _shipping: finalShipping,
      _shortDescription: Array.isArray(shortDescription)
        ? shortDescription.map((v: unknown) => String(v).trim()).filter(Boolean)
        : [],
      _whatsIncluded: Array.isArray(whatsIncluded) ? whatsIncluded : [],
      _documents: Array.isArray(documents) ? documents : [],
      _subcategory: typeof subcategory === "string" ? subcategory.trim() : "",
      _subSubcategory:
        typeof body.subSubcategory === "string" ? body.subSubcategory.trim() : "",
      _subSubSubcategory:
        typeof body.subSubSubcategory === "string" ? body.subSubSubcategory.trim() : "",
      _categoryPath: Array.isArray(body.categoryPath)
        ? body.categoryPath.map((v: unknown) => String(v).trim()).filter(Boolean)
        : [],
      _videoUrl: typeof videoUrl === "string" ? videoUrl.trim() : "",
      _popular: Boolean(body.isPopular),
      _hideFromStorefront: Boolean(body.hideFromStorefront),
      airFreightAllowed: finalShipping.airFreightAllowed,
      surfaceFreightAllowed: finalShipping.surfaceFreightAllowed,
      localPickupAllowed: finalShipping.localPickupAllowed,
      airFreightCharge: finalShipping.airFreightCharge,
      surfaceFreightCharge: finalShipping.surfaceFreightCharge,
      pickupCharge: finalShipping.pickupCharge,
      shippingTag: finalShipping.shippingTag,
    };

    // Prepare in-memory fallback product object
    const productForEngine = {
      id: `prod-${Date.now()}`,
      slug,
      name,
      sku: cleanSku,
      brand,
      category: categoryName || "Robotics & Hardware",
      subcategory: subcategory || "",
      price: parsedPrice,
      mrp: parsedMrp,
      discount: `${Math.round(((parsedMrp - parsedPrice) / parsedMrp) * 100)}% OFF`,
      rating: 5.0,
      reviews: 1,
      inStock,
      image: primaryImage,
      images: images.length > 0 ? images : (primaryImage ? [primaryImage] : []),
      videoUrl: videoUrl || undefined,
      description,
      shortDescription: Array.isArray(shortDescription)
        ? shortDescription.map((v: unknown) => String(v).trim()).filter(Boolean)
        : [],
      features: Array.isArray(features) ? features : [],
      applications: Array.isArray(applications) ? applications : [],
      whatsIncluded: Array.isArray(whatsIncluded) ? whatsIncluded : [],
      specs: finalSpecs,
      weightGrams: Number(weightGrams) || 250,
      dimensionsCm,
      shippingTag,
      airFreightAllowed,
      surfaceFreightAllowed,
      metaTitle: finalSeo.metaTitle,
      metaDescription: finalSeo.metaDescription,
      metaKeywords: finalSeo.metaKeywords,
      canonicalUrl: finalSeo.canonicalUrl,
      ogImage: finalSeo.ogImage,
      indexFollow: finalSeo.indexFollow,
      structuredDataType: finalSeo.structuredDataType,
    };

    if (process.env.DATABASE_URL) {
      // Normalize & guarantee canonical Parent Category (`parentId: null`) + Subcategory so no cross-channel conflict occurs
      const resolvedCategory = await resolveDbProductCategoryForWrite({
        categoryId,
        categoryName,
        subcategory,
      });
      const targetCatId = resolvedCategory.categoryId;
      finalSpecs._subcategory = resolvedCategory.subcategory;

      // Check if SKU already exists in DB
      const existing = await db.product.findUnique({
        where: { sku: cleanSku },
      });

      if (existing) {
        return NextResponse.json(
          {
            success: false,
            message: `Product with SKU "${cleanSku}" already exists.`,
          },
          { status: 409 },
        );
      }

      const parsedMinSellingPrice =
        minSellingPrice !== undefined && minSellingPrice !== null && minSellingPrice !== ""
          ? parseFloat(minSellingPrice)
          : maxDiscountPct !== undefined && maxDiscountPct !== null && maxDiscountPct !== ""
            ? calculateMinSellingPrice(parsedPrice, parseFloat(maxDiscountPct))
            : null;

      if (
        parsedMinSellingPrice !== null &&
        (!Number.isFinite(parsedMinSellingPrice) ||
          parsedMinSellingPrice < 0 ||
          parsedMinSellingPrice > parsedPrice)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Lowest allowed selling price must be between ₹0 and the listed selling price.",
          },
          { status: 400 },
        );
      }

      const syncedMaxDiscountPct =
        parsedMinSellingPrice !== null
          ? calculateMaxDiscountPct(parsedPrice, parsedMinSellingPrice)
          : null;

      const createdProduct = await db.product.create({
        data: {
          name,
          slug,
          sku: cleanSku,
          description,
          price: parsedPrice,
          mrp: parsedMrp,
          purchasePrice:
            purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== ""
              ? parseFloat(purchasePrice)
              : null,
          minSellingPrice: parsedMinSellingPrice,
          maxDiscountPct: syncedMaxDiscountPct,
          salesmanIncentivePct:
            salesmanIncentivePct !== undefined && salesmanIncentivePct !== null && salesmanIncentivePct !== ""
              ? parseFloat(salesmanIncentivePct)
              : 0,
          stock: parsedStock,
          inStock,
          brand,
          categoryId: targetCatId,
          gstRate: body.gstPercent !== undefined && body.gstPercent !== null ? parseFloat(body.gstPercent) : 18,
          features: Array.isArray(features) ? features : [],
          applications: Array.isArray(applications) ? applications : [],
          tags: [finalShipping.shippingTag],
          weight: finalShipping.weightGrams,
          specifications: finalSpecs,
          images: {
            create: images
              .filter((imgUrl: string) => typeof imgUrl === "string" && imgUrl.trim().length > 0)
              .map((imgUrl: string, idx: number) => ({
                imageUrl: imgUrl.trim(),
                altText: `${name} Image ${idx + 1}`,
                sortOrder: idx,
              })),
          },
        },
        include: {
          category: true,
          images: true,
        },
      });

      // Register product in inventory engine: opening stock allocated strictly to specified location (or Ranchi Main Branch)
      try {
        const openingLocation = (body.openingStockLocation || "ranchi").toLowerCase();
        await registerProductInEngine(createdProduct.id, parsedStock, openingLocation);
      } catch {
        // Non-blocking
      }

      return NextResponse.json({
        success: true,
        message: "Product created and published successfully.",
        data: createdProduct,
      });
    }

    return NextResponse.json({
      success: true,
      message: "Product created (In-Memory Engine Mode).",
      data: productForEngine,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to create product.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
