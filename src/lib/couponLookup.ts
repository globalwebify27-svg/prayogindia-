import { db } from "@/lib/db";
import {
  INITIAL_PROMO_COUPONS,
  PromoCoupon,
  CustomerTypeScope,
  DiscountType,
} from "@/data/promoData";

/**
 * Looks up a promo coupon by code from PostgreSQL `Coupon` table.
 * Falls back to `INITIAL_PROMO_COUPONS` only when DB is not configured or
 * the `Coupon` table has not been seeded yet.
 */
export async function findPromoCouponByCode(
  code: string
): Promise<PromoCoupon | null> {
  const normalized = code.toUpperCase().trim();
  if (!normalized) return null;

  if (process.env.DATABASE_URL) {
    try {
      const dbCoupon = await db.coupon.findUnique({
        where: { code: normalized },
      });
      if (dbCoupon) {
        return {
          id: dbCoupon.id,
          code: dbCoupon.code,
          description: dbCoupon.description,
          discountType: (dbCoupon.discountType === "flat"
            ? "flat"
            : "percentage") as DiscountType,
          discountValue: dbCoupon.discountValue,
          minOrderValue: dbCoupon.minOrderValue,
          maxDiscountAmount: dbCoupon.maxDiscountAmount,
          customerTypeScope: (dbCoupon.customerTypeScope ||
            "All") as CustomerTypeScope,
          applicableCategory: dbCoupon.applicableCategory || "All",
          usageLimitGlobal: dbCoupon.usageLimitGlobal,
          usageLimitPerUser: dbCoupon.usageLimitPerUser,
          usageCount: dbCoupon.usageCount,
          restrictedUserEmails: dbCoupon.restrictedUserEmails || [],
          expiryDate: dbCoupon.expiryDate,
          isActive: dbCoupon.isActive,
        };
      }

      // Only fall back to INITIAL_PROMO_COUPONS if the DB table is completely empty
      const totalDbCoupons = await db.coupon.count();
      if (totalDbCoupons > 0) {
        return null;
      }
    } catch {
      // Fall through to fallback list if DB query fails
    }
  }

  return (
    INITIAL_PROMO_COUPONS.find((c) => c.code.toUpperCase() === normalized) ||
    null
  );
}
