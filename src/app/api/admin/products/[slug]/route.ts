import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import {
  calculateMaxDiscountPct,
  calculateMinSellingPrice,
} from "@/lib/discountGuard";
import { resolveDbProductCategoryForWrite } from "@/lib/categoryDbResolver";

// PATCH /api/admin/products/[slug] - Full Product Detail Update
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const resolvedParams = await params;
  const targetIdOrSlug = resolvedParams.slug;

  try {
    const body = await request.json();
    const {
      name,
      sku,
      brand,
      categoryName,
      subcategory,
      price,
      mrp,
      purchasePrice,
      minSellingPrice,
      maxDiscountPct,
      salesmanIncentivePct,
      stock,
      inStock,
      description,
      shortDescription,
      images,
      videoUrl,
      features,
      applications,
      whatsIncluded,
      documents,
      specs,
      weightGrams,
      dimensionsCm,
      shippingTag,
      airFreightAllowed,
      surfaceFreightAllowed,
      localPickupAllowed,
      airFreightCharge,
      surfaceFreightCharge,
      pickupCharge,
      shippingCharge,
      isHazardousItem,
      isBatteryProduct,
      isFragileItem,
      isDangerousGoods,
      metaTitle,
      metaDescription,
      metaKeywords,
      canonicalUrl,
      ogImage,
      indexFollow,
      structuredDataType,
      seoSlug,
    } = body;

    if (process.env.DATABASE_URL) {
      // Find product in DB by ID or Slug or SKU
      const existing = await db.product.findFirst({
        where: {
          OR: [
            { id: targetIdOrSlug },
            { slug: targetIdOrSlug },
            ...(sku ? [{ sku: sku.toUpperCase().trim() }] : []),
          ],
        },
      });

      if (existing) {
        const updateData: Record<string, unknown> = {};
        if (name) updateData.name = name;
        if (sku) updateData.sku = sku.toUpperCase().trim();
        if (brand) updateData.brand = brand;
        if (description !== undefined) updateData.description = description;
        if (price !== undefined) updateData.price = parseFloat(price);
        if (mrp !== undefined) updateData.mrp = parseFloat(mrp);
        if (purchasePrice !== undefined) {
          updateData.purchasePrice =
            purchasePrice === null || purchasePrice === ""
              ? null
              : parseFloat(purchasePrice);
        }
        if (minSellingPrice !== undefined || maxDiscountPct !== undefined) {
          const effectiveListPrice =
            price !== undefined ? parseFloat(price) : existing.price;

          const resolvedMin =
            minSellingPrice === null || minSellingPrice === ""
              ? maxDiscountPct !== undefined && maxDiscountPct !== null && maxDiscountPct !== ""
                ? calculateMinSellingPrice(effectiveListPrice, parseFloat(maxDiscountPct))
                : null
              : minSellingPrice !== undefined
                ? parseFloat(minSellingPrice)
                : calculateMinSellingPrice(effectiveListPrice, parseFloat(maxDiscountPct));

          if (
            resolvedMin !== null &&
            (!Number.isFinite(resolvedMin) ||
              resolvedMin < 0 ||
              resolvedMin > effectiveListPrice)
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

          updateData.minSellingPrice = resolvedMin;
          updateData.maxDiscountPct =
            resolvedMin !== null
              ? calculateMaxDiscountPct(effectiveListPrice, resolvedMin)
              : null;
        }
        if (salesmanIncentivePct !== undefined) {
          updateData.salesmanIncentivePct =
            salesmanIncentivePct === null || salesmanIncentivePct === ""
              ? 0
              : parseFloat(salesmanIncentivePct);
        }
        if (stock !== undefined) {
          updateData.stock = parseInt(stock, 10);
          updateData.inStock = parseInt(stock, 10) > 0;
        }
        if (inStock !== undefined) updateData.inStock = Boolean(inStock);
        if (body.gstPercent !== undefined) {
          updateData.gstRate = parseFloat(body.gstPercent);
        }
        if (weightGrams !== undefined) {
          updateData.weight = parseFloat(weightGrams);
        }
        if (features && Array.isArray(features)) {
          updateData.features = features;
        }
        if (applications && Array.isArray(applications)) {
          updateData.applications = applications;
        }
        if (shippingTag) {
          updateData.tags = [shippingTag];
        }

        if (seoSlug && typeof seoSlug === "string" && seoSlug.trim()) {
          const cleanSlug = seoSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");
          if (cleanSlug && cleanSlug !== existing.slug) {
            // Check if cleanSlug is not taken by another product
            const conflict = await db.product.findUnique({ where: { slug: cleanSlug } });
            if (!conflict || conflict.id === existing.id) {
              updateData.slug = cleanSlug;
            }
          }
        }

        const existingSpecs = (existing.specifications && typeof existing.specifications === "object")
          ? (existing.specifications as Record<string, unknown>)
          : {};
        const incomingSpecs = (specs && typeof specs === "object") ? specs : null;
        // Preserve internal metadata keys (_seo, _shipping, _whatsIncluded, _subcategory, _videoUrl, _documents)
        const internalKeys = Object.fromEntries(
          Object.entries(existingSpecs).filter(([k]) => k.startsWith("_"))
        );
        const mergedSpecs: Record<string, unknown> = incomingSpecs !== null
          ? { ...internalKeys, ...incomingSpecs }
          : { ...existingSpecs };

        if (Array.isArray(shortDescription)) {
          mergedSpecs._shortDescription = shortDescription
            .map((v: unknown) => String(v).trim())
            .filter(Boolean);
        }
        if (Array.isArray(whatsIncluded)) {
          mergedSpecs._whatsIncluded = whatsIncluded;
        }
        if (Array.isArray(documents)) {
          mergedSpecs._documents = documents;
        }
        if (typeof subcategory === "string") {
          mergedSpecs._subcategory = subcategory.trim();
        }
        if (typeof videoUrl === "string") {
          mergedSpecs._videoUrl = videoUrl.trim();
        }

        const existingSeo = (existingSpecs._seo && typeof existingSpecs._seo === "object")
          ? (existingSpecs._seo as Record<string, unknown>)
          : {};

        mergedSpecs._seo = {
          metaTitle: metaTitle !== undefined ? metaTitle : (existingSeo.metaTitle || `${name || existing.name} - Buy Online at Best Price | Prayog India`),
          metaDescription: metaDescription !== undefined ? metaDescription : (existingSeo.metaDescription || (description || existing.description)?.slice(0, 160) || ""),
          metaKeywords: Array.isArray(metaKeywords) ? metaKeywords : (existingSeo.metaKeywords || []),
          canonicalUrl: canonicalUrl !== undefined ? canonicalUrl : (existingSeo.canonicalUrl || `https://www.prayogindia.com/products/${updateData.slug || existing.slug}`),
          ogImage: ogImage !== undefined ? ogImage : (existingSeo.ogImage || (Array.isArray(images) && images[0]) || ""),
          indexFollow: typeof indexFollow === "boolean" ? indexFollow : (existingSeo.indexFollow !== undefined ? existingSeo.indexFollow : true),
          structuredDataType: structuredDataType || existingSeo.structuredDataType || "Product",
        };

        const existingShipping = (existingSpecs._shipping && typeof existingSpecs._shipping === "object")
          ? (existingSpecs._shipping as Record<string, unknown>)
          : {};

        const finalShipping = {
          shippingTag: shippingTag || (updateData.tags ? (updateData.tags as string[])[0] : (existing.tags?.[0] as string)) || (existingShipping.shippingTag as string) || "Standard Product",
          airFreightAllowed: typeof airFreightAllowed === "boolean"
            ? airFreightAllowed
            : (existingShipping.airFreightAllowed !== undefined ? existingShipping.airFreightAllowed : true),
          surfaceFreightAllowed: typeof surfaceFreightAllowed === "boolean"
            ? surfaceFreightAllowed
            : (existingShipping.surfaceFreightAllowed !== undefined ? existingShipping.surfaceFreightAllowed : true),
          localPickupAllowed: typeof localPickupAllowed === "boolean"
            ? localPickupAllowed
            : (existingShipping.localPickupAllowed !== undefined ? existingShipping.localPickupAllowed : true),
          airFreightCharge: airFreightCharge !== undefined ? parseFloat(airFreightCharge) : ((existingShipping.airFreightCharge as number) ?? 149),
          surfaceFreightCharge: surfaceFreightCharge !== undefined ? parseFloat(surfaceFreightCharge) : ((existingShipping.surfaceFreightCharge as number) ?? 99),
          pickupCharge: pickupCharge !== undefined ? parseFloat(pickupCharge) : ((existingShipping.pickupCharge as number) ?? 0),
          shippingCharge: shippingCharge !== undefined ? parseFloat(shippingCharge) : (existingShipping.shippingCharge as number | undefined),
          weightGrams: weightGrams !== undefined ? parseFloat(weightGrams) : (existing.weight || 250),
          dimensionsCm: dimensionsCm || existingShipping.dimensionsCm || { length: 15, width: 10, height: 5 },
          isBatteryProduct: Boolean(isBatteryProduct || shippingTag === "Battery Product"),
          isHazardousItem: Boolean(isHazardousItem),
          isFragileItem: Boolean(isFragileItem),
          isDangerousGoods: Boolean(isDangerousGoods),
        };

        mergedSpecs._shipping = finalShipping;
        mergedSpecs.airFreightAllowed = finalShipping.airFreightAllowed;
        mergedSpecs.surfaceFreightAllowed = finalShipping.surfaceFreightAllowed;
        mergedSpecs.localPickupAllowed = finalShipping.localPickupAllowed;
        mergedSpecs.airFreightCharge = finalShipping.airFreightCharge;
        mergedSpecs.surfaceFreightCharge = finalShipping.surfaceFreightCharge;
        mergedSpecs.pickupCharge = finalShipping.pickupCharge;
        mergedSpecs.shippingTag = finalShipping.shippingTag;
        if (typeof body.isPopular === "boolean") {
          mergedSpecs._popular = body.isPopular;
        }
        if (typeof body.hideFromStorefront === "boolean") {
          mergedSpecs._hideFromStorefront = body.hideFromStorefront;
        }
        if (typeof body.subSubcategory === "string") {
          mergedSpecs._subSubcategory = body.subSubcategory.trim();
        }
        if (typeof body.subSubSubcategory === "string") {
          mergedSpecs._subSubSubcategory = body.subSubSubcategory.trim();
        }
        if (Array.isArray(body.categoryPath)) {
          mergedSpecs._categoryPath = body.categoryPath
            .map((v: unknown) => String(v).trim())
            .filter(Boolean);
        }
        let hasDirectCategoryId = false;
        if (typeof body.categoryId === "string" && body.categoryId.trim()) {
          const directCat = await db.category.findUnique({
            where: { id: body.categoryId.trim() },
            select: { id: true },
          });
          if (directCat) {
            updateData.categoryId = directCat.id;
            hasDirectCategoryId = true;
          }
        }

        updateData.specifications = mergedSpecs;

        // Handle canonical Parent Category & Subcategory association cleanly without conflict
        if (!hasDirectCategoryId && (categoryName || typeof subcategory === "string")) {
          const resolvedCategory = await resolveDbProductCategoryForWrite({
            categoryId: existing.categoryId,
            categoryName: categoryName || undefined,
            subcategory:
              typeof subcategory === "string"
                ? subcategory
                : (mergedSpecs._subcategory as string | undefined),
          });
          updateData.categoryId = resolvedCategory.categoryId;
          mergedSpecs._subcategory = resolvedCategory.subcategory;
          updateData.specifications = mergedSpecs;
        }

        const updated = await db.product.update({
          where: { id: existing.id },
          data: updateData,
          include: {
            category: { include: { parent: true } },
            images: true,
            variants: true,
          },
        });

        // Sync Ranchi (Central Hub) StoreInventory when stock is edited from Admin Products
        if (stock !== undefined) {
          try {
            const parsedStock = Math.max(0, parseInt(stock, 10) || 0);
            const ranchiStore = await db.store.findFirst({
              where: { OR: [{ code: "RANCHI" }, { isCentralHub: true }] },
            });
            if (ranchiStore) {
              const otherStores = await db.storeInventory.findMany({
                where: {
                  productId: existing.id,
                  NOT: { storeId: ranchiStore.id },
                },
                select: { quantity: true },
              });
              const otherQty = otherStores.reduce((s, r) => s + (r.quantity || 0), 0);
              const ranchiQty = Math.max(0, parsedStock - otherQty);
              const invStatus =
                ranchiQty === 0
                  ? "OUT_OF_STOCK"
                  : ranchiQty <= 5
                    ? "LOW_STOCK"
                    : "IN_STOCK";
              await db.storeInventory.upsert({
                where: {
                  storeId_productId: {
                    storeId: ranchiStore.id,
                    productId: existing.id,
                  },
                },
                update: {
                  quantity: ranchiQty,
                  availableQuantity: ranchiQty,
                  status: invStatus,
                },
                create: {
                  storeId: ranchiStore.id,
                  productId: existing.id,
                  quantity: ranchiQty,
                  availableQuantity: ranchiQty,
                  reservedQuantity: 0,
                  reorderLevel: 10,
                  lowStockThreshold: 5,
                  status: invStatus,
                },
              });
            }
          } catch {}
        }

        // Update product images if provided
        if (Array.isArray(images) && images.length > 0) {
          try {
            await db.productImage.deleteMany({
              where: { productId: existing.id },
            });
            await db.productImage.createMany({
              data: images.map((url: string, idx: number) => ({
                productId: existing.id,
                imageUrl: url,
                sortOrder: idx,
              })),
            });
          } catch {
            // Ignore image relation update issues
          }
        }

        return NextResponse.json({
          success: true,
          message: "Product updated successfully in database.",
          data: updated,
        });
      }
    }

    // Mock Mode fallback
    return NextResponse.json({
      success: true,
      message: "Product updated successfully (Mock Mode).",
      data: {
        id: targetIdOrSlug,
        ...body,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to update product.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
