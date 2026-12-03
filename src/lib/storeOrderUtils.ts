export interface OrderStoreSourceInput {
  orderNumber?: string | null;
  shippingAddress?: string | null;
  storeCode?: string | null;
  storeName?: string | null;
  storeLocation?: string | null;
  storeId?: string | null;
}

const KNOWN_STORE_LABELS: Record<string, string> = {
  RANCHI: "Ranchi Hub",
  RNC: "Ranchi Hub",
  PATNA: "Patna Store",
  PAT: "Patna Store",
  DELHI: "Delhi Branch",
  DEL: "Delhi Branch",
  MUMBAI: "Mumbai Store",
  BOM: "Mumbai Store",
  JK: "JK / Kashmir Store",
  KASHMIR: "Kashmir Store",
};

/**
 * Resolves the authoritative branch store code from an order's explicit metadata,
 * `[POS:<CODE>]` shipping tag, or `POS-<CODE>-` / `ORD-<CODE>-` order number.
 */
export function extractOrderStoreCode(ord: OrderStoreSourceInput): string | null {
  const directCode = (ord.storeCode || "").trim().toUpperCase();
  if (directCode) return directCode;

  const shipping = String(ord.shippingAddress || "");
  const tagMatch = shipping.match(/\[POS:([A-Z0-9_-]+)\]/i);
  if (tagMatch?.[1]) {
    return tagMatch[1].trim().toUpperCase();
  }

  const orderNo = String(ord.orderNumber || "").trim();
  const posMatch = orderNo.match(/^(?:PRG-)?(?:POS|WI)-([A-Z0-9_-]+?)-/i);
  if (posMatch?.[1]) {
    return posMatch[1].trim().toUpperCase();
  }

  const ordMatch = orderNo.match(/^ORD-(PATNA|RANCHI|DELHI|MUMBAI|KASHMIR|JK)(?:-|$)/i);
  if (ordMatch?.[1]) {
    return ordMatch[1].trim().toUpperCase();
  }

  const fallbackText = `${shipping} ${ord.storeLocation || ""} ${ord.storeId || ""}`.toUpperCase();
  if (fallbackText.includes("PATNA")) return "PATNA";
  if (fallbackText.includes("DELHI")) return "DELHI";
  if (fallbackText.includes("MUMBAI")) return "MUMBAI";
  if (fallbackText.includes("KASHMIR")) return "KASHMIR";
  if (fallbackText.includes("RANCHI")) return "RANCHI";

  return null;
}

/**
 * Formats a human-readable branch label for any static or dynamically created store.
 */
export function formatStoreBranchLabel(
  storeCode: string | null | undefined,
  storeName?: string | null,
): string {
  if (storeName && storeName.trim()) {
    return storeName.trim();
  }
  const normalized = (storeCode || "").trim().toUpperCase();
  if (!normalized) return "Store POS";
  return KNOWN_STORE_LABELS[normalized] || `${normalized} Store`;
}
