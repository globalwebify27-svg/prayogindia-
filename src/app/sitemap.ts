import { MetadataRoute } from "next";
import { PRODUCTS } from "@/data/mockData";
import { SERVICES_DATA } from "@/data/servicesData";
import { JOB_OPENINGS } from "@/data/companyData";
import { CATEGORIES_DATA } from "@/data/categories";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://prayogindia.com";

  const staticRoutes = [
    "",
    "/categories",
    "/products",
    "/services",
    "/about",
    "/contact",
    "/careers",
    "/learning",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "daily" as const,
    priority: route === "" ? 1.0 : 0.8,
  }));

  const categoryRoutes = CATEGORIES_DATA.map((c) => ({
    url: `${baseUrl}/categories/${c.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  let productRoutes = PRODUCTS.map((p) => ({
    url: `${baseUrl}/products/${p.slug || p.id}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  if (process.env.DATABASE_URL) {
    try {
      const { db } = await import("@/lib/db");
      const dbProducts = await db.product.findMany({
        select: { slug: true, updatedAt: true },
        take: 300,
      });
      if (dbProducts.length > 0) {
        productRoutes = dbProducts.map((p) => ({
          url: `${baseUrl}/products/${p.slug}`,
          lastModified: p.updatedAt || new Date(),
          changeFrequency: "weekly" as const,
          priority: 0.7,
        }));
      }
    } catch {
      // Fall back to mock product routeszs
    }
  }

  const serviceRoutes = SERVICES_DATA.map((s) => ({
    url: `${baseUrl}/services/${s.slug}`,
    lastModified: new Date(),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const careerRoutes = JOB_OPENINGS.map((j) => ({
    url: `${baseUrl}/careers/${j.slug}`,
    lastModified: new Date(),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [
    ...staticRoutes,
    ...categoryRoutes,
    ...productRoutes,
    ...serviceRoutes,
    ...careerRoutes,
  ];
}
