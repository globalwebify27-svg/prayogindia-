import { PRODUCTS, Product } from "@/data/mockData";

export interface PopularProduct extends Product {
  secondaryImage?: string;
}

const STORAGE_KEY_PRODUCTS = "prayog_live_catalog_cache";
const STORAGE_KEY_POPULAR = "prayog_live_popular_cache";
const STORAGE_KEY_FETCHED_AT = "prayog_live_catalog_fetched_at";
const CATALOG_TTL_MS = 300_000;

let inMemoryProducts: Product[] | null = null;
let inMemoryPopular: PopularProduct[] | null = null;
let lastFetchedAt = 0;
let activeFetchPromise: Promise<{ products: Product[]; popular: PopularProduct[] }> | null = null;

export function hasCachedProducts(): boolean {
  if (inMemoryProducts && inMemoryProducts.length > 0) return true;
  if (typeof window !== "undefined") {
    try {
      const cached = sessionStorage.getItem(STORAGE_KEY_PRODUCTS);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryProducts = parsed;
          return true;
        }
      }
    } catch {}
  }
  return false;
}

export function hasCachedPopularProducts(): boolean {
  if (inMemoryPopular && inMemoryPopular.length > 0) return true;
  if (typeof window !== "undefined") {
    try {
      const cached = sessionStorage.getItem(STORAGE_KEY_POPULAR);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryPopular = parsed;
          return true;
        }
      }
    } catch {}
  }
  return false;
}

export function getCachedProducts(): Product[] {
  if (inMemoryProducts && inMemoryProducts.length > 0) {
    return inMemoryProducts;
  }
  if (typeof window !== "undefined") {
    try {
      const cached = sessionStorage.getItem(STORAGE_KEY_PRODUCTS);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryProducts = parsed;
          return parsed;
        }
      }
    } catch {}
  }
  return PRODUCTS;
}

export function getCachedPopularProducts(fallback: PopularProduct[]): PopularProduct[] {
  if (inMemoryPopular && inMemoryPopular.length > 0) {
    return inMemoryPopular;
  }
  if (typeof window !== "undefined") {
    try {
      const cached = sessionStorage.getItem(STORAGE_KEY_POPULAR);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          inMemoryPopular = parsed;
          return parsed;
        }
      }
    } catch {}
  }
  return fallback;
}

export async function fetchAndCacheLiveCatalog(
  popularFallback: PopularProduct[],
  forceRefresh = false,
): Promise<{
  products: Product[];
  popular: PopularProduct[];
}> {
  if (!forceRefresh) {
    let freshAt = lastFetchedAt;
    if (freshAt === 0 && typeof window !== "undefined") {
      try {
        freshAt = Number(sessionStorage.getItem(STORAGE_KEY_FETCHED_AT) || 0);
      } catch {}
    }
    if (freshAt > 0 && Date.now() - freshAt < CATALOG_TTL_MS && hasCachedProducts()) {
      return {
        products: getCachedProducts(),
        popular: getCachedPopularProducts(popularFallback),
      };
    }
  }

  if (activeFetchPromise) {
    return activeFetchPromise;
  }

  activeFetchPromise = (async () => {
    try {
      const res = await fetch("/api/products?limit=100&lite=1");
      if (!res.ok) throw new Error("Failed to fetch products");
      const json = await res.json();

      if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
        interface ApiImageEntry {
          imageUrl?: string;
        }
        interface ApiProductEntry {
          id: string;
          slug?: string;
          sku?: string;
          name: string;
          brand?: string;
          category?: { name?: string };
          categoryName?: string;
          subcategory?: string;
          price: number;
          mrp?: number;
          images?: Array<string | ApiImageEntry>;
          specifications?: Record<string, unknown>;
          description?: string;
          badge?: string;
          rating?: number;
          reviewsCount?: number;
          reviewCount?: number;
          inStock?: boolean;
          stock?: number;
          features?: string[];
          applications?: string[];
          gstRate?: number;
          airFreightAllowed?: boolean;
          surfaceFreightAllowed?: boolean;
          localPickupAllowed?: boolean;
        }
        const apiProducts: Product[] = (json.data as ApiProductEntry[]).map((item) => {
          const firstImg = item.images?.[0];
          const secondImg = item.images?.[1];
          const primaryImg =
            (typeof firstImg === "object" ? firstImg?.imageUrl : firstImg) ||
            "/placeholder-product.png";
          const secondaryImg =
            (typeof secondImg === "object" ? secondImg?.imageUrl : secondImg) ||
            primaryImg;
          const allImages = Array.isArray(item.images)
            ? item.images.map((im) =>
                typeof im === "string" ? im : im.imageUrl || primaryImg,
              )
            : [primaryImg];

          const rawSpecs =
            item.specifications && typeof item.specifications === "object"
              ? item.specifications
              : {};
          const stringSpecs: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawSpecs)) {
            if (!k.startsWith("_") && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) {
              stringSpecs[k] = String(v);
            }
          }

          return {
            id: item.id,
            slug: item.slug || item.id,
            sku: item.sku || item.id,
            name: item.name,
            brand:
              item.brand && item.brand.trim().toLowerCase() !== "prayog india"
                ? item.brand
                : undefined,
            category: item.category?.name || item.categoryName || "Robotics & Components",
            subcategory:
              item.subcategory ||
              (typeof rawSpecs._subcategory === "string" ? rawSpecs._subcategory : undefined),
            price: item.price,
            mrp: item.mrp && item.mrp > item.price ? item.mrp : item.price,
            discount:
              item.mrp && item.mrp > item.price
                ? `${Math.round(((item.mrp - item.price) / item.mrp) * 100)}% OFF`
                : "",
            rating: item.rating ?? 4.8,
            reviews: item.reviewCount ?? item.reviewsCount ?? 12,
            stock: item.stock,
            inStock: item.inStock ?? (item.stock ?? 0) > 0,
            image: primaryImg,
            secondaryImage: secondaryImg,
            images: allImages,
            badge: item.badge,
            description: item.description || "",
            shortDescription: Array.isArray(rawSpecs._shortDescription)
              ? rawSpecs._shortDescription.map((v) => String(v).trim()).filter(Boolean)
              : [],
            features: Array.isArray(item.features) ? item.features : [],
            applications: Array.isArray(item.applications) ? item.applications : [],
            whatsIncluded: Array.isArray(rawSpecs._whatsIncluded)
              ? rawSpecs._whatsIncluded.map((v) => String(v))
              : [],
            specs: stringSpecs,
            gstRate: item.gstRate,
            isPopular: Boolean(rawSpecs._popular),
          };
        });

        // 1. Process all products
        const existingIds = new Set(PRODUCTS.map((p) => p.id));
        const existingSlugs = new Set(PRODUCTS.map((p) => p.slug).filter(Boolean));
        const newDbOnly = apiProducts.filter(
          (p) => !existingIds.has(p.id) && (!p.slug || !existingSlugs.has(p.slug)),
        );
        const updatedMock = PRODUCTS.map((p) => {
          const match = apiProducts.find(
            (ap) => ap.id === p.id || (ap.slug && p.slug && ap.slug === p.slug),
          );
          return match || p;
        });

        const combinedProducts = [...newDbOnly, ...updatedMock];
        const seenIds = new Set<string>();
        const uniqueProducts = combinedProducts.filter((p) => {
          if (!p.id || seenIds.has(p.id)) return false;
          seenIds.add(p.id);
          return true;
        });

        // 2. Process popular products (admin-marked isPopular products prioritized first)
        const adminMarkedPopular = apiProducts.filter(
          (p) => Boolean((p as Product & { isPopular?: boolean }).isPopular),
        ) as PopularProduct[];
        const nonMarkedApi = apiProducts.filter(
          (p) => !(p as Product & { isPopular?: boolean }).isPopular,
        );
        const popularExistingIds = new Set(popularFallback.map((p) => p.id));
        const popularExistingSlugs = new Set(popularFallback.map((p) => p.slug).filter(Boolean));
        const popularNewDb = nonMarkedApi.filter(
          (p) => !popularExistingIds.has(p.id) && (!p.slug || !popularExistingSlugs.has(p.slug)),
        );
        const popularUpdatedMock = popularFallback.map((p) => {
          const match = apiProducts.find(
            (ap) => ap.id === p.id || (ap.slug && p.slug && ap.slug === p.slug),
          );
          return (match as PopularProduct) || p;
        });

        const combinedPopular = [
          ...adminMarkedPopular,
          ...popularNewDb,
          ...popularUpdatedMock,
        ];
        const seenPopIds = new Set<string>();
        const uniquePopular = combinedPopular.filter((p) => {
          if (!p.id || seenPopIds.has(p.id)) return false;
          seenPopIds.add(p.id);
          return true;
        });

        inMemoryProducts = uniqueProducts;
        inMemoryPopular = uniquePopular;
        lastFetchedAt = Date.now();

        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(uniqueProducts));
            sessionStorage.setItem(STORAGE_KEY_POPULAR, JSON.stringify(uniquePopular));
            sessionStorage.setItem(STORAGE_KEY_FETCHED_AT, String(lastFetchedAt));
          } catch {}
        }

        return { products: uniqueProducts, popular: uniquePopular };
      }
    } catch (err) {
      console.warn("fetchAndCacheLiveCatalog error:", err);
    } finally {
      activeFetchPromise = null;
    }

    return { products: PRODUCTS, popular: popularFallback };
  })();

  return activeFetchPromise;
}
