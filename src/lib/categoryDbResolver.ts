import { db } from "@/lib/db";
import { CATEGORIES_HIERARCHY } from "@/data/categoriesHierarchy";
import { resolveCanonicalCategoryPair } from "@/lib/categoryResolver";

export interface ResolvedDbWriteCategory {
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  subcategory: string;
}

/**
 * Resolves and guarantees a clean Parent Category link (`parentId === null`) + normalized `subcategory`
 * whenever an Admin creates, updates, or bulk-imports a product.
 * Prevents parent/subcategory collisions across Website, Mobile App, Admin, and Offline POS.
 */
export async function resolveDbProductCategoryForWrite(input: {
  categoryId?: string | null;
  categoryName?: string | null;
  subcategory?: string | null;
}): Promise<ResolvedDbWriteCategory> {
  const { categoryId, categoryName, subcategory } = input;

  let lookupName = (categoryName || "").trim();
  let dbParent: { id: string; name: string; slug: string } | null = null;

  // If explicit categoryId was passed, inspect whether it refers to a parent or a child row
  if (categoryId && typeof categoryId === "string" && categoryId.trim()) {
    const existingById = await db.category.findUnique({
      where: { id: categoryId.trim() },
      include: { parent: { select: { id: true, name: true, slug: true } } },
    });
    if (existingById) {
      if (existingById.parent) {
        dbParent = existingById.parent;
        lookupName = existingById.name;
      } else {
        lookupName = existingById.name;
      }
    }
  }

  const resolved = resolveCanonicalCategoryPair(lookupName, subcategory, dbParent);
  const hierarchyParent = CATEGORIES_HIERARCHY.find(
    (p) => p.slug === resolved.categorySlug,
  );

  // Locate the canonical parent category row in PostgreSQL (`parentId: null`)
  let parentRecord = await db.category.findFirst({
    where: {
      OR: [
        { slug: resolved.categorySlug },
        { name: { equals: resolved.categoryName, mode: "insensitive" } },
      ],
    },
    include: { parent: { select: { id: true, name: true, slug: true } } },
  });

  // If matched record happens to be a child row in DB, walk up to its parent
  if (parentRecord?.parent) {
    const topParent = await db.category.findUnique({
      where: { id: parentRecord.parent.id },
      include: { parent: { select: { id: true, name: true, slug: true } } },
    });
    if (topParent) {
      parentRecord = topParent;
    }
  }

  if (!parentRecord) {
    parentRecord = await db.category.create({
      data: {
        name: resolved.categoryName,
        slug: resolved.categorySlug,
        description:
          hierarchyParent?.description || `${resolved.categoryName} products`,
        image: hierarchyParent?.bannerUrl || null,
        parentId: null,
      },
      include: { parent: { select: { id: true, name: true, slug: true } } },
    });
  }

  // Optionally ensure child subcategory row exists under this parent so /admin/categories stays in sync
  if (resolved.subcategory) {
    const subSlug = resolved.subcategory
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    if (subSlug) {
      const existingSub = await db.category.findFirst({
        where: {
          OR: [
            { slug: subSlug },
            {
              name: { equals: resolved.subcategory, mode: "insensitive" },
              parentId: parentRecord.id,
            },
          ],
        },
      });
      if (!existingSub) {
        await db.category
          .create({
            data: {
              name: resolved.subcategory,
              slug: subSlug,
              parentId: parentRecord.id,
            },
          })
          .catch(() => {
            // Ignore race or duplicate slug collision safely
          });
      }
    }
  }

  return {
    categoryId: parentRecord.id,
    categoryName: parentRecord.name,
    categorySlug: parentRecord.slug,
    subcategory: resolved.subcategory,
  };
}
