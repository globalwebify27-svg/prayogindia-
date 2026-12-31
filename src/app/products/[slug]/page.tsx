import { cache } from "react";
import { Metadata } from "next";
import { db } from "@/lib/db";
import { PRODUCTS, Product } from "@/data/mockData";
import { getCandidateSlugs, findMockProduct } from "@/lib/productResolver";
import { ProductDetailView } from "@/components/product/ProductDetailView";

interface Props {
  params: Promise<{ slug: string }>;
}

const getProduct = cache(async function getProduct(rawSlug: string): Promise<Product | null> {
  const candidates = getCandidateSlugs(rawSlug);
  const mockFallback = findMockProduct(rawSlug);

  if (process.env.DATABASE_URL) {
    try {
      const productInclude = {
        category: true,
        images: { orderBy: { sortOrder: "asc" as const } },
        variants: true,
        storeInventory: {
          where: {
            store: {
              OR: [{ code: "RANCHI" }, { isCentralHub: true }],
            },
          },
          select: {
            availableQuantity: true,
            quantity: true,
            status: true,
          },
        },
      };

      // Fast unique-index lookup by exact slug first; fall back to multi-key OR only if needed
      let dbProduct = await db.product.findUnique({
        where: { slug: rawSlug },
        include: productInclude,
      });

      if (!dbProduct) {
        dbProduct = await db.product.findFirst({
          where: {
            OR: [
              { slug: { in: candidates } },
              { id: { in: candidates } },
              { sku: { in: candidates } },
            ],
          },
          include: productInclude,
        });
      }

      if (dbProduct) {
        const specsObj =
          dbProduct.specifications && typeof dbProduct.specifications === "object"
            ? (dbProduct.specifications as Record<string, unknown>)
            : null;
        if (specsObj?._hideFromStorefront) {
          return null;
        }

        const mockFallbackEnriched =
          mockFallback ||
          PRODUCTS.find(
            (p) =>
              (p.slug && candidates.includes(p.slug.toLowerCase())) ||
              candidates.includes(p.id.toLowerCase()) ||
              (p.sku && candidates.includes(p.sku.toLowerCase())) ||
              (dbProduct.sku && p.sku && p.sku.toLowerCase() === dbProduct.sku.toLowerCase()) ||
              p.name.toLowerCase() === dbProduct.name.toLowerCase()
          );

        const rawImages = dbProduct.images.map((img) => img.imageUrl).filter(Boolean);
        const imageUrls =
          rawImages.length > 0
            ? rawImages
            : (dbProduct as { imageUrl?: string }).imageUrl
            ? [(dbProduct as { imageUrl?: string }).imageUrl!]
            : mockFallbackEnriched?.images && mockFallbackEnriched.images.length > 0
            ? mockFallbackEnriched.images
            : mockFallbackEnriched?.image
            ? [mockFallbackEnriched.image]
            : ["/images/products/4wd-robot-chassis-kit.jpg"];

        const primaryImage =
          imageUrls[0] ||
          mockFallbackEnriched?.image ||
          "/images/products/4wd-robot-chassis-kit.jpg";

        const rawSpecs =
          dbProduct.specifications &&
          typeof dbProduct.specifications === "object"
            ? (dbProduct.specifications as Record<string, unknown>)
            : {};

        const rawShipping = (rawSpecs._shipping as Record<string, unknown>) || {};
        const shippingTag =
          (rawShipping.shippingTag as string) ||
          (rawSpecs.shippingTag as string) ||
          dbProduct.tags?.[0] ||
          mockFallbackEnriched?.shippingTag ||
          "Standard Express";

        const hasBatteryTag =
          shippingTag === "Battery Product" ||
          shippingTag.toLowerCase().includes("battery") ||
          (Array.isArray(dbProduct.tags) && dbProduct.tags.some((t: string) => t.toLowerCase().includes("battery")));

        type DbProductExtras = typeof dbProduct & {
          airFreightAllowed?: boolean;
          surfaceFreightAllowed?: boolean;
          localPickupAllowed?: boolean;
          shippingCharge?: number | null;
          storeInventory?: Array<{ availableQuantity: number }>;
        };
        const extProduct = dbProduct as DbProductExtras;

        const airFreightAllowed =
          typeof rawShipping.airFreightAllowed === "boolean"
            ? rawShipping.airFreightAllowed
            : typeof rawSpecs.airFreightAllowed === "boolean"
            ? rawSpecs.airFreightAllowed
            : typeof extProduct.airFreightAllowed === "boolean"
            ? extProduct.airFreightAllowed
            : typeof mockFallbackEnriched?.airFreightAllowed === "boolean"
            ? mockFallbackEnriched.airFreightAllowed
            : !hasBatteryTag;

        const surfaceFreightAllowed =
          typeof rawShipping.surfaceFreightAllowed === "boolean"
            ? rawShipping.surfaceFreightAllowed
            : typeof rawSpecs.surfaceFreightAllowed === "boolean"
            ? rawSpecs.surfaceFreightAllowed
            : typeof extProduct.surfaceFreightAllowed === "boolean"
            ? extProduct.surfaceFreightAllowed
            : typeof mockFallbackEnriched?.surfaceFreightAllowed === "boolean"
            ? mockFallbackEnriched.surfaceFreightAllowed
            : true;

        const localPickupAllowed =
          typeof rawShipping.localPickupAllowed === "boolean"
            ? rawShipping.localPickupAllowed
            : typeof rawSpecs.localPickupAllowed === "boolean"
            ? rawSpecs.localPickupAllowed
            : typeof extProduct.localPickupAllowed === "boolean"
            ? extProduct.localPickupAllowed
            : typeof mockFallbackEnriched?.localPickupAllowed === "boolean"
            ? mockFallbackEnriched.localPickupAllowed
            : true;

        const seoData = (rawSpecs._seo as Record<string, unknown>) || {};
        const cleanSpecs: Record<string, string> = { ...(mockFallbackEnriched?.specs || {}) };
        for (const [k, v] of Object.entries(rawSpecs)) {
          if (!k.startsWith("_") && typeof v === "string") {
            cleanSpecs[k] = v;
          }
        }

        const ranchiInv = extProduct.storeInventory?.[0];
        const effectiveStock =
          ranchiInv !== undefined ? ranchiInv.availableQuantity : dbProduct.stock;
        const isAvailable = effectiveStock > 0;

        return {
          id: dbProduct.id,
          slug: dbProduct.slug,
          name: dbProduct.name,
          sku: dbProduct.sku,
          brand: dbProduct.brand || mockFallbackEnriched?.brand || "Prayog India",
          category: dbProduct.category?.name || mockFallbackEnriched?.category || "Robotics & Hardware",
          subcategory: (rawSpecs._subcategory as string) || mockFallbackEnriched?.subcategory || "",
          price: dbProduct.price,
          mrp: dbProduct.mrp || mockFallbackEnriched?.mrp || Math.round(dbProduct.price * 1.3),
          discount: `${Math.round((((dbProduct.mrp || dbProduct.price * 1.3) - dbProduct.price) / (dbProduct.mrp || dbProduct.price * 1.3)) * 100)}% OFF`,
          rating: dbProduct.rating,
          reviews: dbProduct.reviewCount,
          stock: effectiveStock,
          inStock: isAvailable,
          gstRate: typeof dbProduct.gstRate === "number" ? dbProduct.gstRate : 18,
          image: primaryImage,
          images: imageUrls,
          videoUrl: (rawSpecs._videoUrl as string) || mockFallbackEnriched?.videoUrl,
          description:
            dbProduct.description ||
            mockFallbackEnriched?.description ||
            "High-precision engineering component engineered for robotics and electronics prototyping.",
          shortDescription: Array.isArray(rawSpecs._shortDescription)
            ? (rawSpecs._shortDescription as unknown[])
                .map((v) => String(v).trim())
                .filter(Boolean)
            : [],
          features:
            dbProduct.features && dbProduct.features.length > 0
              ? dbProduct.features
              : mockFallbackEnriched?.features || [],
          specs: cleanSpecs,
          whatsIncluded:
            Array.isArray(rawSpecs._whatsIncluded) && rawSpecs._whatsIncluded.length > 0
              ? (rawSpecs._whatsIncluded as string[])
              : mockFallbackEnriched?.whatsIncluded || [],
          applications:
            dbProduct.applications && dbProduct.applications.length > 0
              ? dbProduct.applications
              : mockFallbackEnriched?.applications || [],
          documents:
            Array.isArray(rawSpecs._documents) && rawSpecs._documents.length > 0
              ? (rawSpecs._documents as Product["documents"])
              : mockFallbackEnriched?.documents || [],
          shippingTag: shippingTag as Product["shippingTag"],
          airFreightAllowed,
          surfaceFreightAllowed,
          localPickupAllowed,
          airFreightCharge: typeof rawShipping.airFreightCharge === "number" ? rawShipping.airFreightCharge : typeof rawSpecs.airFreightCharge === "number" ? (rawSpecs.airFreightCharge as number) : extProduct.shippingCharge ?? mockFallbackEnriched?.airFreightCharge ?? 149,
          surfaceFreightCharge: typeof rawShipping.surfaceFreightCharge === "number" ? rawShipping.surfaceFreightCharge : typeof rawSpecs.surfaceFreightCharge === "number" ? (rawSpecs.surfaceFreightCharge as number) : mockFallbackEnriched?.surfaceFreightCharge ?? 99,
          pickupCharge: typeof rawShipping.pickupCharge === "number" ? rawShipping.pickupCharge : typeof rawSpecs.pickupCharge === "number" ? (rawSpecs.pickupCharge as number) : mockFallbackEnriched?.pickupCharge ?? 0,
          shippingCharge: typeof rawShipping.shippingCharge === "number" ? rawShipping.shippingCharge : typeof rawSpecs.shippingCharge === "number" ? (rawSpecs.shippingCharge as number) : extProduct.shippingCharge ?? mockFallbackEnriched?.shippingCharge ?? 99,
          weightGrams: Number(dbProduct.weight) || (rawShipping.weightGrams as number) || mockFallbackEnriched?.weightGrams || 250,
          dimensionsCm: (rawShipping.dimensionsCm as Product["dimensionsCm"]) || mockFallbackEnriched?.dimensionsCm || { length: 15, width: 10, height: 5 },
          isBatteryProduct: Boolean(rawShipping.isBatteryProduct),
          isHazardousItem: Boolean(rawShipping.isHazardousItem),
          isFragileItem: Boolean(rawShipping.isFragileItem),
          isDangerousGoods: Boolean(rawShipping.isDangerousGoods),
          metaTitle: (seoData.metaTitle as string) || undefined,
          metaDescription: (seoData.metaDescription as string) || undefined,
          metaKeywords: Array.isArray(seoData.metaKeywords) ? (seoData.metaKeywords as string[]) : undefined,
          canonicalUrl: (seoData.canonicalUrl as string) || undefined,
          ogImage: (seoData.ogImage as string) || undefined,
          indexFollow: typeof seoData.indexFollow === "boolean" ? seoData.indexFollow : true,
          structuredDataType: (seoData.structuredDataType as string) || "Product",
        };
      }
    } catch {
      // Fallback to mock
    }
  }

  return mockFallback || null;
});


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = (await getProduct(slug)) || PRODUCTS[0];

  const title =
    product?.metaTitle ||
    (product
      ? `${product.name} - Buy Online at Best Price | Prayog India`
      : "Product Details | Prayog India");

  const description =
    product?.metaDescription ||
    product?.description ||
    "Buy genuine robotics, STEM kits, and hardware components with fast express shipping from Prayog India.";

  const siteBase = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "https://prayogindia-six.vercel.app")
  ).replace(/\/$/, "");

  const canonicalUrl =
    product?.canonicalUrl || `${siteBase}/products/${product?.slug || slug}`;

  const rawOgImage = product?.ogImage || product?.image || "";
  const ogImageUrl = rawOgImage
    ? rawOgImage.startsWith("http")
      ? rawOgImage
      : `${siteBase}${rawOgImage.startsWith("/") ? "" : "/"}${rawOgImage}`
    : "";

  const shortHighlights = Array.isArray(product?.shortDescription)
    ? product.shortDescription.map((s) => s.trim()).filter(Boolean).slice(0, 3)
    : [];
  const pricePrefix = product
    ? `₹${product.price.toLocaleString("en-IN")} · ${product.inStock ? "In Stock" : "Out of Stock"} — `
    : "";
  const ogDescription =
    product?.metaDescription ||
    (shortHighlights.length > 0
      ? `${pricePrefix}${shortHighlights.join(" | ")}`
      : `${pricePrefix}${description}`);

  return {
    title,
    description: ogDescription,
    keywords: product?.metaKeywords || [
      product?.name,
      product?.brand,
      product?.category,
      "Prayog India",
      "Robotics India",
      "STEM Hardware",
    ].filter(Boolean) as string[],
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: product?.indexFollow !== false,
      follow: product?.indexFollow !== false,
    },
    openGraph: {
      title,
      description: ogDescription,
      url: canonicalUrl,
      siteName: "Prayog India",
      type: "website",
      images: ogImageUrl
        ? [{ url: ogImageUrl, width: 1200, height: 630, alt: title }]
        : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: ogDescription,
      images: ogImageUrl ? [ogImageUrl] : [],
    },
  };
}

export default async function ProductSlugPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProduct(slug);
  const siteBase = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "";

  const schemaType = product?.structuredDataType || "Product";

  const jsonLd = product
    ? {
        "@context": "https://schema.org",
        "@type": schemaType,
        name: product.metaTitle || product.name,
        image: product.images || [product.image],
        description: product.metaDescription || product.description,
        sku: product.sku,
        brand: {
          "@type": "Brand",
          name: product.brand || "Prayog India",
        },
        offers: {
          "@type": "Offer",
          url: product.canonicalUrl || (siteBase ? `${siteBase}/products/${product.slug || slug}` : `/products/${product.slug || slug}`),
          priceCurrency: "INR",
          price: product.price,
          availability: product.inStock
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
          seller: {
            "@type": "Organization",
            name: "Prayog India",
          },
        },
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: product.rating || 4.9,
          reviewCount: product.reviews || 12,
        },
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <ProductDetailView slug={slug} initialProduct={product} />
    </>
  );
}
