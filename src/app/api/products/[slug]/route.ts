import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { PRODUCTS } from "@/data/mockData";

interface Props {
  params: Promise<{ slug: string }>;
}

// GET /api/products/[slug] - Product Detail & Related Hardware Retrieval
export async function GET(request: Request, { params }: Props) {
  try {
    const { slug } = await params;

    if (process.env.DATABASE_URL) {
      const productInclude = {
        category: true,
        images: { orderBy: { sortOrder: "asc" as const } },
        variants: true,
      };
      let dbProduct = await db.product.findUnique({
        where: { slug },
        include: productInclude,
      });
      if (!dbProduct) {
        dbProduct = await db.product.findFirst({
          where: {
            OR: [{ id: slug }, { sku: slug }],
          },
          include: productInclude,
        });
      }

      if (dbProduct) {
        const rawSpecs = dbProduct.specifications && typeof dbProduct.specifications === "object"
          ? (dbProduct.specifications as Record<string, unknown>)
          : {};
        if (rawSpecs._hideFromStorefront) {
          return NextResponse.json(
            { success: false, message: "Product not found." },
            { status: 404 },
          );
        }

        // Retrieve Related Products in Same Category
        const relatedRaw = await db.product.findMany({
          where: {
            categoryId: dbProduct.categoryId,
            NOT: { id: dbProduct.id },
          },
          take: 8,
        });
        const related = relatedRaw
          .filter((r) => {
            const rSpecs =
              r.specifications && typeof r.specifications === "object"
                ? (r.specifications as Record<string, unknown>)
                : null;
            return !rSpecs?._hideFromStorefront;
          })
          .slice(0, 4);
        const rawShipping = (rawSpecs._shipping as Record<string, unknown>) || {};
        const shippingTag = (rawShipping.shippingTag as string) || (rawSpecs.shippingTag as string) || dbProduct.tags?.[0] || "Standard Express";
        const hasBatteryTag = shippingTag === "Battery Product" || shippingTag.toLowerCase().includes("battery") || (Array.isArray(dbProduct.tags) && dbProduct.tags.some((t: string) => t.toLowerCase().includes("battery")));

        const airFreightAllowed = typeof rawShipping.airFreightAllowed === "boolean"
          ? rawShipping.airFreightAllowed
          : typeof rawSpecs.airFreightAllowed === "boolean"
          ? rawSpecs.airFreightAllowed
          : !hasBatteryTag;

        const surfaceFreightAllowed = typeof rawShipping.surfaceFreightAllowed === "boolean"
          ? rawShipping.surfaceFreightAllowed
          : typeof rawSpecs.surfaceFreightAllowed === "boolean"
          ? rawSpecs.surfaceFreightAllowed
          : true;

        const localPickupAllowed = typeof rawShipping.localPickupAllowed === "boolean"
          ? rawShipping.localPickupAllowed
          : typeof rawSpecs.localPickupAllowed === "boolean"
          ? rawSpecs.localPickupAllowed
          : true;

        return NextResponse.json({
          success: true,
          data: {
            ...dbProduct,
            shippingTag,
            airFreightAllowed,
            surfaceFreightAllowed,
            localPickupAllowed,
            airFreightCharge: typeof rawShipping.airFreightCharge === "number" ? rawShipping.airFreightCharge : typeof rawSpecs.airFreightCharge === "number" ? rawSpecs.airFreightCharge : (dbProduct as typeof dbProduct & { shippingCharge?: number | null }).shippingCharge ?? 149,
            surfaceFreightCharge: typeof rawShipping.surfaceFreightCharge === "number" ? rawShipping.surfaceFreightCharge : typeof rawSpecs.surfaceFreightCharge === "number" ? rawSpecs.surfaceFreightCharge : 99,
            pickupCharge: typeof rawShipping.pickupCharge === "number" ? rawShipping.pickupCharge : typeof rawSpecs.pickupCharge === "number" ? rawSpecs.pickupCharge : 0,
            shippingCharge: typeof rawShipping.shippingCharge === "number" ? rawShipping.shippingCharge : typeof rawSpecs.shippingCharge === "number" ? rawSpecs.shippingCharge : (dbProduct as typeof dbProduct & { shippingCharge?: number | null }).shippingCharge ?? 99,
            relatedProducts: related,
          },
          source: "database",
        }, {
          headers: {
            "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
          },
        });
      }
    }

    const product =
      PRODUCTS.find(
        (p) =>
          p.id === slug ||
          p.sku === slug ||
          p.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .includes(slug.toLowerCase()),
      ) || PRODUCTS[0];

    const relatedProducts = PRODUCTS.filter(
      (p) => p.category === product.category && p.id !== product.id,
    ).slice(0, 4);

    return NextResponse.json({
      success: true,
      data: {
        ...product,
        relatedProducts,
      },
      source: "mock",
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to fetch product details" },
      { status: 500 },
    );
  }
}
