/**
 * Single source of truth for storefront product action button styles (DRY).
 * Keeps Add to Cart, Added, Buy Now, and WhatsApp buttons consistent across
 * ProductCard, ProductsListingView, and QuickViewModal.
 */
export const PRODUCT_BTN_ADD_TO_CART =
  "border border-[#2563EB] bg-white text-[#2563EB] hover:bg-[#2563EB] hover:text-white active:bg-[#1D4ED8] active:text-white shadow-2xs";

export const PRODUCT_BTN_ADDED =
  "border border-emerald-600 bg-emerald-600 text-white shadow-2xs";

export const PRODUCT_BTN_BUY_NOW =
  "bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] text-white shadow-md shadow-blue-500/20";

export const PRODUCT_BTN_WHATSAPP =
  "bg-[#25D366] hover:bg-[#20bd5a] text-white shadow-2xs";
