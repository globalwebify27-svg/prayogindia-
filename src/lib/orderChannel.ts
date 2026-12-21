export const FREE_SHIPPING_THRESHOLD = 2000;

export type OrderChannelType = "website" | "mobile_app" | "physical_store";
export type PaymentCategoryType = "cash" | "upi" | "neft" | "cardOnline";

export interface OrderClassificationInput {
  orderNumber: string;
  shippingAddress: string;
  paymentMethod: string | null;
  customerType?: string | null;
  shipment?: {
    courierCode: string | null;
    courierName: string | null;
  } | null;
}

/**
 * Single source of truth for classifying an order's sales channel
 * (Website, Mobile App, Physical Store), store pickup status, and payment mode.
 */
export function classifyOrderChannel(order: OrderClassificationInput): {
  channel: OrderChannelType;
  isWalkIn: boolean;
  isStorePickup: boolean;
  payCategory: PaymentCategoryType;
} {
  const num = (order.orderNumber || "").toUpperCase();
  const addr = (order.shippingAddress || "").toUpperCase();
  const pay = (order.paymentMethod || "").toUpperCase();
  const courierCode = (order.shipment?.courierCode || "").toUpperCase();
  const courierName = (order.shipment?.courierName || "").toUpperCase();

  const isStorePickup =
    courierCode === "STORE_PICKUP" ||
    courierName.includes("STORE PICKUP") ||
    courierName.includes("IN-STORE PICKUP") ||
    addr.includes("STORE PICKUP");

  const isWalkIn =
    order.customerType === "WALK_IN" ||
    num.startsWith("WI-") ||
    num.includes("POS") ||
    addr.includes("[POS:") ||
    addr.includes("WALK-IN");

  const channel: OrderChannelType =
    isWalkIn || isStorePickup
      ? "physical_store"
      : num.includes("APP") || pay.includes("MOBILE")
        ? "mobile_app"
        : "website";

  const payCategory: PaymentCategoryType =
    pay.includes("CASH") || pay === "COD" || pay.includes("CASH_ON_DELIVERY")
      ? "cash"
      : pay.includes("UPI") || pay.includes("QR")
        ? "upi"
        : pay.includes("NEFT") ||
            pay.includes("RTGS") ||
            pay.includes("IMPS") ||
            pay.includes("BANK") ||
            pay.includes("WIRE")
          ? "neft"
          : "cardOnline";

  return { channel, isWalkIn, isStorePickup, payCategory };
}
