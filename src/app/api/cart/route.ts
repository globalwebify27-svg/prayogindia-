import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedCustomer } from "@/lib/authUtils";

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1553406830-ef2513450d76?auto=format&fit=crop&w=600&q=80";

const CART_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      product: {
        include: {
          images: { orderBy: { sortOrder: "asc" as const }, take: 2 },
          category: { select: { name: true, slug: true } },
        },
      },
      variant: true,
    },
  },
};

function formatDbCartItems(
  items: Array<{
    id: string;
    productId: string;
    variantId: string | null;
    quantity: number;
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
      gstRate: number;
      weight: number;
      category?: { name: string; slug: string } | null;
      images: Array<{ imageUrl: string }>;
    };
    variant: {
      id: string;
      name: string;
      sku: string;
      price: number;
      stock: number;
    } | null;
  }>,
) {
  return items.map((item) => {
    const p = item.product;
    const v = item.variant;
    const unitPrice = v ? v.price : p.price;
    const mrp = p.mrp && p.mrp > p.price ? p.mrp : p.price;
    const primaryImage = p.images[0]?.imageUrl || FALLBACK_IMAGE;
    const discountPct =
      mrp > p.price ? `${Math.round(((mrp - p.price) / mrp) * 100)}% OFF` : "";

    return {
      // Standard server fields
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      name: p.name,
      image: primaryImage,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
      quantity: item.quantity,
      inStock: p.inStock && (v ? v.stock > 0 : p.stock > 0),
      // Full product & variant shapes matching Zustand CartItem for seamless UI/checkout hydration
      product: {
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        name: p.name,
        brand: p.brand,
        category: p.category?.name || "Robotics & Components",
        price: p.price,
        mrp,
        discount: discountPct,
        rating: p.rating,
        reviews: p.reviewCount,
        stock: p.stock,
        inStock: p.inStock,
        image: primaryImage,
        images: p.images.map((im) => im.imageUrl),
        description: "",
        specs: {},
        gstRate: p.gstRate,
        weightGrams: p.weight,
      },
      variant: v
        ? {
            id: v.id,
            name: v.name,
            sku: v.sku,
            price: v.price,
            stock: v.stock,
          }
        : undefined,
    };
  });
}

async function resolveCartUserId(user: { id: string; phone?: string }) {
  const userExists = await db.user.findUnique({
    where: { id: user.id },
    select: { id: true },
  });
  if (userExists) return user.id;

  const cleanPhone = (user.phone || "").replace(/\D/g, "").slice(-10);
  if (cleanPhone) {
    const byPhone = await db.user.findFirst({
      where: { phone: { contains: cleanPhone } },
      select: { id: true },
    });
    if (byPhone) return byPhone.id;
  }
  return null;
}

// GET /api/cart - Customer Cart Retrieval with Server-Side Trusted Price & Stock Validation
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
    const cartUserId = await resolveCartUserId(user);
    if (!cartUserId) {
      return NextResponse.json({
        success: true,
        data: { items: [], subtotal: 0 },
        source: "database",
      });
    }

    let cart = await db.cart.findUnique({
      where: { userId: cartUserId },
      include: CART_INCLUDE,
    });

    if (!cart) {
      cart = await db.cart
        .create({
          data: { userId: cartUserId },
          include: CART_INCLUDE,
        })
        .catch(() => null);
    }

    const formattedItems = formatDbCartItems(cart?.items || []);
    const subtotal = formattedItems.reduce(
      (acc, curr) => acc + curr.lineTotal,
      0,
    );

    return NextResponse.json({
      success: true,
      data: {
        id: cart?.id,
        items: formattedItems,
        subtotal,
      },
      source: "database",
    });
  } catch (cartErr: unknown) {
    console.error("[GET /api/cart] DB error:", cartErr);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to load cart from database.",
      },
      { status: 500 },
    );
  }
}

// DELETE /api/cart - Clear Customer Cart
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
      const cartUserId = await resolveCartUserId(user);
      if (cartUserId) {
        const cart = await db.cart.findUnique({
          where: { userId: cartUserId },
        });
        if (cart) {
          await db.cartItem.deleteMany({ where: { cartId: cart.id } });
        }
      }
    } catch (err) {
      console.error("[DELETE /api/cart] DB error:", err);
      return NextResponse.json(
        { success: false, message: "Failed to clear cart." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    success: true,
    message: "Cart cleared successfully.",
  });
}

interface IncomingMergeItem {
  productId?: string;
  id?: string;
  variantId?: string | null;
  quantity?: number;
  product?: { id?: string };
  variant?: { id?: string } | null;
}

// POST /api/cart - Idempotently Merge Guest Cart into User Account Cart upon Login
export async function POST(request: Request) {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Authentication required to merge cart." },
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
    const rawItems: IncomingMergeItem[] = Array.isArray(body?.items)
      ? body.items
      : [];

    const cartUserId = await resolveCartUserId(user);
    if (!cartUserId) {
      return NextResponse.json({
        success: true,
        message: "Guest cart merge skipped (user record initializing).",
        data: { items: [], subtotal: 0 },
      });
    }

    let cart = await db.cart.findUnique({ where: { userId: cartUserId } });
    if (!cart) {
      cart = await db.cart.create({ data: { userId: cartUserId } });
    }

    // Aggregate incoming guest items by (productId, variantId) so duplicates in the payload are merged cleanly
    const aggregated = new Map<
      string,
      { productId: string; variantId: string | null; quantity: number }
    >();

    for (const item of rawItems) {
      if (!item || typeof item !== "object") continue;
      // Support both flat { productId, variantId, quantity } and nested Zustand { product: { id }, variant: { id }, quantity }
      const prodId = String(
        item.productId || item.product?.id || item.id || "",
      ).trim();
      if (!prodId) continue;
      const varId = item.variantId || item.variant?.id || null;
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const key = `${prodId}:${varId ?? ""}`;
      const existing = aggregated.get(key);
      if (existing) {
        existing.quantity += qty;
      } else {
        aggregated.set(key, {
          productId: prodId,
          variantId: varId,
          quantity: qty,
        });
      }
    }

    if (aggregated.size > 0) {
      const prodIds = Array.from(
        new Set(Array.from(aggregated.values()).map((a) => a.productId)),
      );

      const [products, existingCartItems] = await Promise.all([
        db.product.findMany({
          where: { id: { in: prodIds }, inStock: true },
          select: {
            id: true,
            stock: true,
            inStock: true,
            variants: { select: { id: true, stock: true } },
          },
        }),
        db.cartItem.findMany({
          where: { cartId: cart.id, productId: { in: prodIds } },
          select: {
            id: true,
            productId: true,
            variantId: true,
            quantity: true,
          },
        }),
      ]);

      const productMap = new Map(products.map((p) => [p.id, p]));
      const existingMap = new Map(
        existingCartItems.map((ci) => [
          `${ci.productId}:${ci.variantId ?? ""}`,
          ci,
        ]),
      );

      await db.$transaction(async (tx) => {
        for (const [key, entry] of aggregated.entries()) {
          const product = productMap.get(entry.productId);
          if (!product) continue;

          let availableStock = product.stock;
          let validVariantId: string | null = entry.variantId;
          if (entry.variantId) {
            const variant = product.variants.find(
              (v) => v.id === entry.variantId,
            );
            if (!variant) {
              // Skip invalid variant references cleanly
              continue;
            }
            availableStock = variant.stock;
          } else {
            validVariantId = null;
          }

          if (availableStock <= 0) continue;

          const existingCartItem = existingMap.get(key);
          if (existingCartItem) {
            const mergedQty = Math.min(
              existingCartItem.quantity + entry.quantity,
              availableStock,
            );
            if (mergedQty !== existingCartItem.quantity) {
              await tx.cartItem.update({
                where: { id: existingCartItem.id },
                data: { quantity: mergedQty },
              });
            }
          } else {
            const initialQty = Math.min(entry.quantity, availableStock);
            await tx.cartItem.create({
              data: {
                cartId: cart!.id,
                productId: entry.productId,
                variantId: validVariantId,
                quantity: initialQty,
              },
            });
          }
        }
      });
    }

    const updatedCart = await db.cart.findUnique({
      where: { id: cart.id },
      include: CART_INCLUDE,
    });

    const formattedItems = formatDbCartItems(updatedCart?.items || []);
    const subtotal = formattedItems.reduce(
      (acc, curr) => acc + curr.lineTotal,
      0,
    );

    return NextResponse.json({
      success: true,
      message: "Guest cart merged successfully.",
      data: {
        id: cart.id,
        items: formattedItems,
        subtotal,
      },
      source: "database",
    });
  } catch (err: unknown) {
    console.error("[POST /api/cart] DB error:", err);
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : undefined) ||
          "Failed to merge cart.",
      },
      { status: 500 },
    );
  }
}
