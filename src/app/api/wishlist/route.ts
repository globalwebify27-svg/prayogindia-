import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedCustomer } from "@/lib/authUtils";

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1553406830-ef2513450d76?auto=format&fit=crop&w=600&q=80";

const WISHLIST_INCLUDE = {
  items: {
    orderBy: { createdAt: "desc" as const },
    include: {
      product: {
        include: {
          images: { orderBy: { sortOrder: "asc" as const }, take: 2 },
          category: { select: { name: true, slug: true } },
        },
      },
    },
  },
};

function formatDbWishlistItems(
  items: Array<{
    id: string;
    productId: string;
    product: {
      id: string;
      slug: string;
      sku: string;
      name: string;
      brand: string;
      price: number;
      mrp: number | null;
      rating: number;
      reviewCount: number;
      stock: number;
      inStock: boolean;
      category?: { name: string; slug: string } | null;
      images: Array<{ imageUrl: string }>;
    };
  }>,
) {
  return items.map((item) => {
    const p = item.product;
    const mrp = p.mrp && p.mrp > p.price ? p.mrp : p.price;
    const primaryImage = p.images[0]?.imageUrl || FALLBACK_IMAGE;
    const discount =
      mrp > p.price ? `${Math.round(((mrp - p.price) / mrp) * 100)}% OFF` : "";

    return {
      // Flat fields for API consumers
      id: p.id,
      wishlistItemId: item.id,
      productId: p.id,
      slug: p.slug,
      sku: p.sku,
      name: p.name,
      brand: p.brand,
      category: p.category?.name || "Robotics & Components",
      price: p.price,
      mrp,
      discount,
      rating: p.rating,
      reviews: p.reviewCount,
      stock: p.stock,
      inStock: p.inStock,
      image: primaryImage,
      images: p.images.map((im) => im.imageUrl),
      description: "",
      specs: {},
    };
  });
}

// GET /api/wishlist - Get Authenticated Customer Wishlist
export async function GET() {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database not configured." },
      { status: 503 },
    );
  }

  try {
    let wishlist = await db.wishlist.findUnique({
      where: { userId: user.id },
      include: WISHLIST_INCLUDE,
    });

    if (!wishlist) {
      wishlist = await db.wishlist.create({
        data: { userId: user.id },
        include: WISHLIST_INCLUDE,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: wishlist.id,
        items: formatDbWishlistItems(wishlist.items),
      },
      source: "database",
    });
  } catch (err) {
    console.error("[GET /api/wishlist] DB error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to load wishlist." },
      { status: 500 },
    );
  }
}

// POST /api/wishlist - Idempotently Merge Guest Wishlist into User Account Wishlist upon Login
export async function POST(request: Request) {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Authentication required to merge wishlist." },
      { status: 401 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database not configured." },
      { status: 503 },
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawList = Array.isArray(body?.productIds)
      ? body.productIds
      : Array.isArray(body?.items)
        ? body.items
        : [];

    const incomingIds = Array.from(
      new Set(
        rawList
          .map((entry: unknown) => {
            if (typeof entry === "string") return entry.trim();
            if (entry && typeof entry === "object") {
              const obj = entry as { id?: string; productId?: string };
              return String(obj.productId || obj.id || "").trim();
            }
            return "";
          })
          .filter(Boolean),
      ),
    ) as string[];

    let wishlist = await db.wishlist.findUnique({
      where: { userId: user.id },
    });
    if (!wishlist) {
      wishlist = await db.wishlist.create({ data: { userId: user.id } });
    }

    if (incomingIds.length > 0) {
      const validProducts = await db.product.findMany({
        where: { id: { in: incomingIds } },
        select: { id: true },
      });
      const validIds = validProducts.map((p) => p.id);

      if (validIds.length > 0) {
        await db.wishlistItem.createMany({
          data: validIds.map((productId) => ({
            wishlistId: wishlist!.id,
            productId,
          })),
          skipDuplicates: true,
        });
      }
    }

    const updatedWishlist = await db.wishlist.findUnique({
      where: { id: wishlist.id },
      include: WISHLIST_INCLUDE,
    });

    return NextResponse.json({
      success: true,
      message: "Guest wishlist merged successfully.",
      data: {
        id: wishlist.id,
        items: formatDbWishlistItems(updatedWishlist?.items || []),
      },
      source: "database",
    });
  } catch (err) {
    console.error("[POST /api/wishlist] DB error:", err);
    return NextResponse.json(
      { success: false, message: "Failed to merge wishlist." },
      { status: 500 },
    );
  }
}

// DELETE /api/wishlist - Clear Wishlist
export async function DELETE() {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401 },
    );
  }

  if (process.env.DATABASE_URL) {
    try {
      const wishlist = await db.wishlist.findUnique({
        where: { userId: user.id },
      });
      if (wishlist) {
        await db.wishlistItem.deleteMany({
          where: { wishlistId: wishlist.id },
        });
      }
    } catch (err) {
      console.error("[DELETE /api/wishlist] DB error:", err);
      return NextResponse.json(
        { success: false, message: "Failed to clear wishlist." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ success: true, message: "Wishlist cleared." });
}
