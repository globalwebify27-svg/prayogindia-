import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { INITIAL_PROMO_COUPONS } from "@/data/promoData";

function normalizeEmails(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input
      .map((e) => String(e).trim().toLowerCase())
      .filter(Boolean);
  }
  if (typeof input === "string") {
    return input
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

// GET /api/admin/offers — List all promo coupons from PostgreSQL
export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 }
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 }
    );
  }

  try {
    let coupons = await db.coupon.findMany({
      orderBy: { createdAt: "desc" },
    });

    // Seed initial coupons into DB on first run if table is empty
    if (coupons.length === 0) {
      await db.coupon.createMany({
        data: INITIAL_PROMO_COUPONS.map((c) => ({
          code: c.code.toUpperCase().trim(),
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountValue,
          minOrderValue: c.minOrderValue,
          maxDiscountAmount: c.maxDiscountAmount,
          customerTypeScope: c.customerTypeScope,
          applicableCategory: c.applicableCategory || "All",
          usageLimitGlobal: c.usageLimitGlobal,
          usageLimitPerUser: c.usageLimitPerUser,
          usageCount: c.usageCount,
          restrictedUserEmails: c.restrictedUserEmails || [],
          expiryDate: c.expiryDate,
          isActive: c.isActive,
        })),
        skipDuplicates: true,
      });

      coupons = await db.coupon.findMany({
        orderBy: { createdAt: "desc" },
      });
    }

    return NextResponse.json({ success: true, data: coupons });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// POST /api/admin/offers — Create a new promo coupon
export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 }
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const rawCode = String(body.code || "").toUpperCase().trim();

    if (!rawCode || rawCode.length < 3) {
      return NextResponse.json(
        { success: false, message: "Coupon code must be at least 3 characters." },
        { status: 400 }
      );
    }

    const existing = await db.coupon.findUnique({ where: { code: rawCode } });
    if (existing) {
      return NextResponse.json(
        { success: false, message: `Coupon code "${rawCode}" already exists.` },
        { status: 409 }
      );
    }

    const discountValue = Number(body.discountValue);
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      return NextResponse.json(
        { success: false, message: "Discount value must be greater than 0." },
        { status: 400 }
      );
    }

    const defaultExpiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];

    const coupon = await db.coupon.create({
      data: {
        code: rawCode,
        description: String(body.description || "").trim(),
        discountType: body.discountType === "flat" ? "flat" : "percentage",
        discountValue,
        minOrderValue: Math.max(0, Number(body.minOrderValue) || 0),
        maxDiscountAmount: Math.max(0, Number(body.maxDiscountAmount) || 0),
        customerTypeScope: String(body.customerTypeScope || "All"),
        applicableCategory: String(body.applicableCategory || "All"),
        usageLimitGlobal: Math.max(1, Number(body.usageLimitGlobal) || 500),
        usageLimitPerUser: Math.max(1, Number(body.usageLimitPerUser) || 1),
        usageCount: 0,
        restrictedUserEmails: normalizeEmails(body.restrictedUserEmails),
        expiryDate: String(body.expiryDate || defaultExpiry),
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      },
    });

    return NextResponse.json({ success: true, data: coupon }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// PATCH /api/admin/offers — Update coupon details or toggle active status
export async function PATCH(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 }
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Coupon ID is required." },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};

    if (body.code !== undefined) {
      const normalized = String(body.code).toUpperCase().trim();
      if (!normalized || normalized.length < 3) {
        return NextResponse.json(
          { success: false, message: "Coupon code must be at least 3 characters." },
          { status: 400 }
        );
      }
      const conflict = await db.coupon.findFirst({
        where: { code: normalized, NOT: { id } },
      });
      if (conflict) {
        return NextResponse.json(
          { success: false, message: `Coupon code "${normalized}" already exists.` },
          { status: 409 }
        );
      }
      updateData.code = normalized;
    }

    if (body.description !== undefined) {
      updateData.description = String(body.description).trim();
    }
    if (body.discountType !== undefined) {
      updateData.discountType = body.discountType === "flat" ? "flat" : "percentage";
    }
    if (body.discountValue !== undefined) {
      updateData.discountValue = Math.max(0, Number(body.discountValue) || 0);
    }
    if (body.minOrderValue !== undefined) {
      updateData.minOrderValue = Math.max(0, Number(body.minOrderValue) || 0);
    }
    if (body.maxDiscountAmount !== undefined) {
      updateData.maxDiscountAmount = Math.max(0, Number(body.maxDiscountAmount) || 0);
    }
    if (body.customerTypeScope !== undefined) {
      updateData.customerTypeScope = String(body.customerTypeScope);
    }
    if (body.applicableCategory !== undefined) {
      updateData.applicableCategory = String(body.applicableCategory || "All");
    }
    if (body.usageLimitGlobal !== undefined) {
      updateData.usageLimitGlobal = Math.max(1, Number(body.usageLimitGlobal) || 1);
    }
    if (body.usageLimitPerUser !== undefined) {
      updateData.usageLimitPerUser = Math.max(1, Number(body.usageLimitPerUser) || 1);
    }
    if (body.restrictedUserEmails !== undefined) {
      updateData.restrictedUserEmails = normalizeEmails(body.restrictedUserEmails);
    }
    if (body.expiryDate !== undefined) {
      updateData.expiryDate = String(body.expiryDate);
    }
    if (body.isActive !== undefined) {
      updateData.isActive = Boolean(body.isActive);
    }

    const coupon = await db.coupon.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ success: true, data: coupon });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// DELETE /api/admin/offers — Delete a coupon
export async function DELETE(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 }
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id");
    if (!id) {
      const body = await request.json().catch(() => ({}));
      id = body.id;
    }

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Coupon ID is required." },
        { status: 400 }
      );
    }

    await db.coupon.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Coupon deleted" });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
