import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";

// GET /api/admin/categories — List all categories with hierarchy
export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  if (process.env.DATABASE_URL) {
    try {
      const flat = await db.category.findMany({
        include: {
          _count: { select: { products: true } },
        },
        orderBy: { name: "asc" },
      });

      type FlatCat = (typeof flat)[number];
      type TreeNode = FlatCat & { children: TreeNode[]; level: number };
      const byId = new Map<string, TreeNode>();
      for (const c of flat) {
        byId.set(c.id, { ...c, children: [], level: 0 });
      }
      const roots: TreeNode[] = [];
      for (const node of byId.values()) {
        if (node.parentId && byId.has(node.parentId)) {
          byId.get(node.parentId)!.children.push(node);
        } else {
          roots.push(node);
        }
      }
      const assignLevels = (nodes: TreeNode[], depth: number) => {
        for (const n of nodes) {
          n.level = depth;
          assignLevels(n.children, depth + 1);
        }
      };
      assignLevels(roots, 0);

      return NextResponse.json({ success: true, data: roots });
    } catch (error: unknown) {
      return NextResponse.json(
        { success: false, message: (error instanceof Error ? error.message : String(error)) },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ success: true, data: [] });
}

// POST /api/admin/categories — Create a new category
export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const { name, slug, description, image, parentId, parentName, parentSlug } = body;

    if (!name || !slug) {
      return NextResponse.json(
        { success: false, message: "Name and slug are required" },
        { status: 400 },
      );
    }

    const cleanSlug = String(slug)
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, "")
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");

    if (process.env.DATABASE_URL) {
      const existing = await db.category.findUnique({ where: { slug: cleanSlug } });
      if (existing) {
        return NextResponse.json(
          { success: false, message: "Slug already exists" },
          { status: 409 },
        );
      }

      let resolvedParentId: string | null = null;
      if (parentId || parentSlug || parentName) {
        const cleanParentSlug = parentSlug
          ? String(parentSlug).trim().toLowerCase().replace(/^\/+|\/+$/g, "")
          : undefined;
        let parentRow = parentId
          ? await db.category.findUnique({ where: { id: String(parentId) } })
          : null;
        if (!parentRow && (cleanParentSlug || parentName)) {
          parentRow = await db.category.findFirst({
            where: {
              OR: [
                ...(cleanParentSlug ? [{ slug: cleanParentSlug }] : []),
                ...(parentName ? [{ name: { equals: String(parentName).trim(), mode: "insensitive" as const } }] : []),
              ],
            },
          });
        }
        if (!parentRow && parentName && cleanParentSlug) {
          parentRow = await db.category.create({
            data: {
              name: String(parentName).trim(),
              slug: cleanParentSlug,
            },
          });
        }
        resolvedParentId = parentRow?.id || null;
      }

      const category = await db.category.create({
        data: {
          name: String(name).trim(),
          slug: cleanSlug,
          description: description || null,
          image: image || null,
          parentId: resolvedParentId,
        },
      });

      return NextResponse.json(
        { success: true, data: category },
        { status: 201 },
      );
    }

    return NextResponse.json(
      { success: true, data: { id: `mock-${Date.now()}`, name, slug } },
      { status: 201 },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500 },
    );
  }
}

// PATCH /api/admin/categories — Update a category
export async function PATCH(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const { id, name, slug, description, image, parentId } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Category ID required" },
        { status: 400 },
      );
    }

    if (process.env.DATABASE_URL) {
      const category = await db.category.update({
        where: { id },
        data: { name, slug, description, image, parentId: parentId || null },
      });
      return NextResponse.json({ success: true, data: category });
    }

    return NextResponse.json({ success: true, data: { id, name } });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500 },
    );
  }
}

// DELETE /api/admin/categories — Delete a category
export async function DELETE(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Category ID required" },
        { status: 400 },
      );
    }

    if (process.env.DATABASE_URL) {
      // Check if category has products
      const count = await db.product.count({ where: { categoryId: id } });
      if (count > 0) {
        return NextResponse.json(
          {
            success: false,
            message: `Cannot delete — ${count} products are assigned to this category`,
          },
          { status: 409 },
        );
      }

      await db.category.delete({ where: { id } });
      return NextResponse.json({ success: true, message: "Category deleted" });
    }

    return NextResponse.json({ success: true, message: "Deleted (mock)" });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500 },
    );
  }
}
