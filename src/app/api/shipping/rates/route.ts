import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getShiprocketShippingRates } from "@/lib/shiprocket";

export const dynamic = "force-dynamic";

interface CartRateItemInput {
  productId: string;
  quantity: number;
}

/**
 * POST /api/shipping/rates
 * Calculates live Shiprocket courier rates from either:
 *   1. Real DB product weights & dimensions (`items: [{ productId, quantity }]`)
 *   2. Direct weight/dimensions (`weightGrams, lengthCm, widthCm, heightCm`) — e.g. Admin Calculator
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const deliveryPostcode = String(body?.deliveryPostcode || body?.pincode || "").trim();
    const isCod = Boolean(body?.isCod);
    let deadWeightGrams = Number(body?.weightGrams) || 0;
    let lengthCm = Number(body?.lengthCm) || 0;
    let widthCm = Number(body?.widthCm) || 0;
    let heightCm = Number(body?.heightCm) || 0;
    let hasBatteryOrHazardous = Boolean(body?.hasBatteryOrHazardous);
    let subtotal = Number(body?.subtotal) || 0;

    // Authoritative DB lookup when cart items are provided
    if (Array.isArray(body?.items) && body.items.length > 0 && process.env.DATABASE_URL) {
      const items = (body.items as CartRateItemInput[]).filter(
        (i) => i?.productId && Number(i.quantity) > 0,
      );
      if (items.length > 0) {
        const products = await db.product.findMany({
          where: { id: { in: items.map((i) => i.productId) } },
          select: {
            id: true,
            name: true,
            weight: true,
            price: true,
            tags: true,
            specifications: true,
          },
        });

        const byId = new Map(products.map((p) => [p.id, p]));
        let totalWeight = 0;
        let maxL = 0;
        let maxW = 0;
        let totalH = 0;
        let computedSubtotal = 0;

        for (const item of items) {
          const p = byId.get(item.productId);
          if (!p) continue;
          const qty = Math.max(1, Math.floor(Number(item.quantity)));
          const specs =
            p.specifications && typeof p.specifications === "object"
              ? (p.specifications as Record<string, unknown>)
              : {};
          const shipMeta =
            specs._shipping && typeof specs._shipping === "object"
              ? (specs._shipping as Record<string, unknown>)
              : {};

          const itemWeightGm = Number(p.weight) > 0 ? Number(p.weight) : 250;
          totalWeight += itemWeightGm * qty;
          computedSubtotal += Number(p.price) * qty;

          const dimsObj =
            shipMeta.dimensionsCm && typeof shipMeta.dimensionsCm === "object"
              ? (shipMeta.dimensionsCm as Record<string, unknown>)
              : {};
          const l =
            Number(
              dimsObj.length ??
                shipMeta.lengthCm ??
                shipMeta.length ??
                specs.lengthCm ??
                0,
            ) || 0;
          const w =
            Number(
              dimsObj.width ??
                dimsObj.breadth ??
                shipMeta.widthCm ??
                shipMeta.breadthCm ??
                specs.widthCm ??
                0,
            ) || 0;
          const h =
            Number(
              dimsObj.height ??
                shipMeta.heightCm ??
                shipMeta.height ??
                specs.heightCm ??
                0,
            ) || 0;
          maxL = Math.max(maxL, l);
          maxW = Math.max(maxW, w);
          totalH += h * qty;

          const lowerName = (p.name || "").toLowerCase();
          const tagStr = Array.isArray(p.tags) ? p.tags.join(" ").toLowerCase() : "";
          const shipTag = String(shipMeta.shippingTag || "").toLowerCase();
          if (
            shipTag.includes("battery") ||
            shipTag.includes("hazardous") ||
            lowerName.includes("battery") ||
            lowerName.includes("lipo") ||
            tagStr.includes("battery") ||
            tagStr.includes("lipo")
          ) {
            hasBatteryOrHazardous = true;
          }
        }

        deadWeightGrams = totalWeight;
        lengthCm = maxL;
        widthCm = maxW;
        heightCm = totalH;
        if (subtotal <= 0) subtotal = computedSubtotal;
      }
    }

    const result = await getShiprocketShippingRates({
      deliveryPostcode,
      deadWeightGrams: deadWeightGrams || 250,
      lengthCm,
      widthCm,
      heightCm,
      isCod,
      hasBatteryOrHazardous,
      subtotal,
    });

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error) {
    console.error("POST /api/shipping/rates error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to calculate Shiprocket shipping rates.",
      },
      { status: 500 },
    );
  }
}
