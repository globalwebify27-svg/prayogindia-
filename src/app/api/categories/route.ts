import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CATEGORIES } from "@/data/mockData";
import { buildCanonicalCategoryTree } from "@/lib/categoryResolver";

const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
};

// GET /api/categories - Public Customer Categories API (Top-Level Parent Categories + Subcategories)
export async function GET() {
  try {
    if (process.env.DATABASE_URL) {
      const dbCategories = await db.category.findMany({
        include: {
          parent: { select: { id: true, name: true, slug: true, image: true } },
          children: {
            orderBy: { name: "asc" },
            include: {
              children: {
                orderBy: { name: "asc" },
                include: {
                  children: { orderBy: { name: "asc" } },
                },
              },
            },
          },
        },
        orderBy: { name: "asc" },
      });
      if (dbCategories.length > 0) {
        const mapChildren = (
          nodes: typeof dbCategories[number]["children"],
        ): Array<{
          id: string;
          name: string;
          slug: string;
          image?: string | null;
          children?: Array<{
            id: string;
            name: string;
            slug: string;
            image?: string | null;
          }>;
        }> =>
          (nodes || []).map((child) => ({
            id: child.id,
            name: child.name,
            slug: child.slug,
            image: child.image || null,
            children:
              "children" in child && Array.isArray(child.children)
                ? mapChildren(child.children as typeof dbCategories[number]["children"])
                : [],
          }));

        const dbChildrenBySlug = new Map<
          string,
          ReturnType<typeof mapChildren>
        >();
        for (const c of dbCategories) {
          if (Array.isArray(c.children) && c.children.length > 0) {
            dbChildrenBySlug.set(c.slug, mapChildren(c.children));
          }
        }

        const tree = buildCanonicalCategoryTree(dbCategories).map((parent) => ({
          ...parent,
          subcategories: parent.subcategories.map((sub) => ({
            ...sub,
            children: dbChildrenBySlug.get(sub.slug) || [],
          })),
        }));

        return NextResponse.json(
          {
            success: true,
            data: tree,
            source: "database",
          },
          { headers: PUBLIC_CACHE_HEADERS },
        );
      }
    }

    const fallbackTree = buildCanonicalCategoryTree([]);
    return NextResponse.json(
      {
        success: true,
        data: fallbackTree.length > 0 ? fallbackTree : CATEGORIES,
        source: "mock",
      },
      { headers: PUBLIC_CACHE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to fetch categories" },
      { status: 500 },
    );
  }
}
