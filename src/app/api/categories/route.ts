import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CATEGORIES } from "@/data/mockData";
import { buildCanonicalCategoryTree } from "@/lib/categoryResolver";

const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
};

// GET /api/categories - Public Customer Categories API (Top-Level Parent Categories + Subcategories)
export async function GET() {
  try {
    if (process.env.DATABASE_URL) {
      const dbCategories = await db.category.findMany({
        include: {
          parent: { select: { id: true, name: true, slug: true, image: true } },
          children: { orderBy: { name: "asc" } },
        },
        orderBy: { name: "asc" },
      });
      if (dbCategories.length > 0) {
        const tree = buildCanonicalCategoryTree(dbCategories);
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
