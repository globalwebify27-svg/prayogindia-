/**
 * Shared pure helpers for Product Floor Price (₹ & % two-way sync),
 * Per-Product Negotiation Discount validation, and Profit Calculation.
 * Used identically by Admin Product form, POS checkout, Staff dashboard,
 * and backend order/approval APIs (DRY single source of truth).
 */

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** Given list price and floor price (₹), calculate max allowed discount %. */
export function calculateMaxDiscountPct(
  listPrice: number,
  minSellingPrice: number | null | undefined,
): number | null {
  if (
    minSellingPrice === null ||
    minSellingPrice === undefined ||
    !Number.isFinite(minSellingPrice) ||
    !Number.isFinite(listPrice) ||
    listPrice <= 0
  ) {
    return null;
  }
  const clampedMin = Math.max(0, Math.min(listPrice, minSellingPrice));
  return roundMoney(((listPrice - clampedMin) / listPrice) * 100);
}

/** Given list price and max discount %, calculate lowest allowed selling price (₹). */
export function calculateMinSellingPrice(
  listPrice: number,
  maxDiscountPct: number | null | undefined,
): number | null {
  if (
    maxDiscountPct === null ||
    maxDiscountPct === undefined ||
    !Number.isFinite(maxDiscountPct) ||
    !Number.isFinite(listPrice) ||
    listPrice <= 0
  ) {
    return null;
  }
  const clampedPct = Math.max(0, Math.min(100, maxDiscountPct));
  return roundMoney(listPrice * (1 - clampedPct / 100));
}

/** Given list price and per-unit discount amount (₹), calculate equivalent discount %. */
export function calculateDiscountPctFromAmount(
  listPrice: number,
  discountAmount: number,
): number {
  if (!Number.isFinite(listPrice) || listPrice <= 0) return 0;
  if (!Number.isFinite(discountAmount) || discountAmount <= 0) return 0;
  const clampedAmount = Math.min(listPrice, Math.max(0, discountAmount));
  return roundMoney((clampedAmount / listPrice) * 100);
}

export interface LineDiscountInput {
  listPrice: number;
  discountPct: number;
  quantity: number;
  purchasePrice?: number | null;
  minSellingPrice?: number | null;
}

export interface LineDiscountEvaluation {
  listPrice: number;
  discountPct: number;
  quantity: number;
  discountedUnitPrice: number;
  discountAmountPerUnit: number;
  lineDiscountTotal: number;
  lineSellingTotal: number;
  purchasePrice: number;
  floorPrice: number;
  isUsingPurchaseFallback: boolean;
  lineNetProfit: number;
  unitProfit: number;
  /** Equal to floor price IS allowed (>=). */
  isBelowFloor: boolean;
  isBelowPurchaseCost: boolean;
  maxAllowedDiscountPct: number;
}

/**
 * Evaluates a single product line's negotiated discount against the floor price.
 * Floor precedence: product.minSellingPrice -> fallback to product.purchasePrice -> 0.
 * Equal to floor price IS allowed (discountedUnitPrice >= floorPrice).
 */
export function evaluateLineDiscount(
  input: LineDiscountInput,
): LineDiscountEvaluation {
  const listPrice = Math.max(0, Number(input.listPrice) || 0);
  const rawPct = Number(input.discountPct) || 0;
  const discountPct = roundMoney(Math.max(0, Math.min(100, rawPct)));
  const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));

  const purchasePrice =
    typeof input.purchasePrice === "number" && Number.isFinite(input.purchasePrice)
      ? Math.max(0, input.purchasePrice)
      : 0;

  const hasExplicitFloor =
    typeof input.minSellingPrice === "number" &&
    Number.isFinite(input.minSellingPrice) &&
    input.minSellingPrice >= 0;

  const floorPrice = hasExplicitFloor
    ? roundMoney(input.minSellingPrice!)
    : roundMoney(purchasePrice);

  const discountedUnitPrice = roundMoney(listPrice * (1 - discountPct / 100));
  const discountAmountPerUnit = roundMoney(listPrice - discountedUnitPrice);
  const lineDiscountTotal = roundMoney(discountAmountPerUnit * quantity);
  const lineSellingTotal = roundMoney(discountedUnitPrice * quantity);
  const unitProfit = roundMoney(discountedUnitPrice - purchasePrice);
  const lineNetProfit = roundMoney(unitProfit * quantity);

  // Small 0.009 tolerance avoids floating-point false positives when user hits exact floor
  const isBelowFloor = discountedUnitPrice + 0.009 < floorPrice;
  const isBelowPurchaseCost = discountedUnitPrice + 0.009 < purchasePrice;

  const maxAllowedDiscountPct =
    listPrice > 0
      ? roundMoney(Math.max(0, Math.min(100, ((listPrice - floorPrice) / listPrice) * 100)))
      : 0;

  return {
    listPrice,
    discountPct,
    quantity,
    discountedUnitPrice,
    discountAmountPerUnit,
    lineDiscountTotal,
    lineSellingTotal,
    purchasePrice,
    floorPrice,
    isUsingPurchaseFallback: !hasExplicitFloor,
    lineNetProfit,
    unitProfit,
    isBelowFloor,
    isBelowPurchaseCost,
    maxAllowedDiscountPct,
  };
}

export interface DiscountApprovalItemSnapshot {
  productId: string;
  variantId?: string | null;
  productName: string;
  productSku: string;
  quantity: number;
  originalUnitPrice: number;
  purchasePrice: number;
  minSellingPrice: number;
  discountPct: number;
  requestedUnitPrice: number;
  estimatedLineProfit: number;
}
