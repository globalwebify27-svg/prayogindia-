"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CategoryBreadcrumb } from "@/components/categories/CategoryBreadcrumb";
import { ProductGallery } from "@/components/product/ProductGallery";
import { DeliveryEstimatorCard } from "@/components/product/DeliveryEstimatorCard";
import { ProductInformation } from "@/components/product/ProductInformation";
import { QuantityInput } from "@/components/ui/QuantityInput";

const ProductTabsSection = dynamic(
  () =>
    import("@/components/product/ProductTabsSection").then(
      (m) => m.ProductTabsSection
    ),
  { ssr: true }
);
const ProductRecommendations = dynamic(
  () =>
    import("@/components/product/ProductRecommendations").then(
      (m) => m.ProductRecommendations
    ),
  { ssr: true }
);
import { PRODUCTS, Product, ProductVariant, getProductStock } from "@/data/mockData";
import { findMockProduct } from "@/lib/productResolver";
import { useCartStore, useWishlistStore, useUIStore } from "@/store";
import {
  ShoppingCart,
  Loader2,
  ArrowLeft,
  PackageSearch,
  Heart,
  ExternalLink,
  Smartphone,
  Minus,
  Plus,
  ChevronRight,
} from "lucide-react";
import { triggerFlyToCart } from "@/utils/flyToCart";
import { recordProductView } from "@/utils/recentProducts";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  ProductPromoBanner,
  DEFAULT_PRODUCT_PROMO_BANNER,
} from "@/data/productPromoBannerData";

interface ProductDetailViewProps {
  slug: string;
  initialProduct?: Product | null;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  slug,
  initialProduct,
}) => {
  const decodedSlug = decodeURIComponent(slug || "").trim();
  const slugLower = decodedSlug.toLowerCase();

  // ── Product lookup: check passed DB initialProduct first, enrich with mock catalog
  const matchingMock = React.useMemo(
    () =>
      findMockProduct(slug) ||
      PRODUCTS.find(
        (p) =>
          (p.slug && p.slug.toLowerCase() === slugLower) ||
          p.id.toLowerCase() === slugLower ||
          (p.sku && p.sku.toLowerCase() === slugLower) ||
          (initialProduct?.sku && p.sku && p.sku.toLowerCase() === initialProduct.sku.toLowerCase()) ||
          (initialProduct?.name && p.name.toLowerCase() === initialProduct.name.toLowerCase()) ||
          p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slugLower ||
          p.name.toLowerCase() === slugLower,
      ),
    [slug, slugLower, initialProduct],
  );

  const product = React.useMemo(
    () =>
      initialProduct
        ? {
            ...matchingMock,
            ...initialProduct,
            image:
              initialProduct.image && initialProduct.image.trim() !== ""
                ? initialProduct.image
                : matchingMock?.image || "/images/products/4wd-robot-chassis-kit.jpg",
            images:
              initialProduct.images && initialProduct.images.filter(Boolean).length > 0
                ? initialProduct.images.filter(Boolean)
                : matchingMock?.images && matchingMock.images.length > 0
                ? matchingMock.images
                : matchingMock?.image
                ? [matchingMock.image]
                : ["/images/products/4wd-robot-chassis-kit.jpg"],
            features:
              initialProduct.features && initialProduct.features.length > 0
                ? initialProduct.features
                : matchingMock?.features || [],
            specs: {
              ...(matchingMock?.specs || {}),
              ...(initialProduct.specs || {}),
            },
          }
        : matchingMock || null,
    [initialProduct, matchingMock],
  );

  const isInvalidSlug = !product;

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(
    product?.variants && product.variants.length > 0
      ? product.variants[0]
      : null,
  );
  const cart = useCartStore((s) => s.cart);
  const storeAddToCart = useCartStore((s) => s.addToCart);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const storeToggleWishlist = useWishlistStore((s) => s.toggleWishlist);
  const isProductWishlisted = useWishlistStore((s) =>
    s.wishlist.some((p) => p.id === product?.id)
  );

  // Compute live quantity in cart for this specific product & variant
  const currentCartItem = product
    ? cart.find(
        (item) =>
          item.product.id === product.id &&
          (!selectedVariant || item.variant?.id === selectedVariant?.id)
      )
    : undefined;
  const currentQuantityInCart = currentCartItem?.quantity || 0;
  const totalCartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartPrice = cart.reduce(
    (acc, item) =>
      acc + (item.variant?.price ?? item.product.price) * item.quantity,
    0
  );
  const [stickyAdded, setStickyAdded] = useState(false);
  const [isBuyingNow, setIsBuyingNow] = useState(false);
  const [stickyQuantity, setStickyQuantity] = useState(1);

  // Synchronize stickyQuantity with current cart quantity when present in cart
  const [prevCartQty, setPrevCartQty] = useState(currentQuantityInCart);
  if (currentQuantityInCart !== prevCartQty) {
    setPrevCartQty(currentQuantityInCart);
    if (currentQuantityInCart > 0) {
      setStickyQuantity(currentQuantityInCart);
    }
  }
  const [showStickyBar, setShowStickyBar] = useState(false);
  const router = useRouter();
  const openB2BModal = useUIStore((s) => s.openB2BModal);

  // Warm the /checkout route ahead of time so clicking "Buy Now" navigates instantly.
  // In production, router.prefetch handles this; in dev, Next.js skips prefetch so we
  // warm the route compilation once in the background.
  useEffect(() => {
    router.prefetch("/checkout");
    if (process.env.NODE_ENV === "development") {
      fetch("/checkout", { priority: "low" }).catch(() => {});
    }
  }, [router]);

  // Share the currently viewed product with the floating WhatsApp widget (zero extra fetch,
  // works for storefront AND B2B-only products alike).
  useEffect(() => {
    if (typeof window === "undefined" || !product?.id) return;
    const w = window as unknown as {
      __PRAYOG_ACTIVE_PRODUCT__?: {
        id: string;
        name: string;
        sku?: string;
        slug?: string;
        price: number;
        mrp?: number;
        inStock?: boolean;
        image?: string;
        shortDescription?: string[];
        description?: string;
      } | null;
    };
    const primaryImage =
      (Array.isArray(product.images) && product.images.find(Boolean)) ||
      product.image ||
      "";
    const payload = {
      id: product.id,
      name: product.name,
      sku: selectedVariant?.sku || product.sku,
      slug: product.slug || slug,
      price: selectedVariant?.price ?? product.price,
      mrp: selectedVariant?.mrp ?? product.mrp,
      inStock: selectedVariant ? selectedVariant.inStock : product.inStock,
      image: primaryImage,
      shortDescription: Array.isArray(product.shortDescription)
        ? product.shortDescription
        : [],
      description: product.description || "",
    };
    w.__PRAYOG_ACTIVE_PRODUCT__ = payload;
    window.dispatchEvent(new CustomEvent("prayog:active-product", { detail: payload }));
    return () => {
      w.__PRAYOG_ACTIVE_PRODUCT__ = null;
      window.dispatchEvent(new CustomEvent("prayog:active-product", { detail: null }));
    };
  }, [product, selectedVariant, slug]);

  const buyNowTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (buyNowTimerRef.current) clearTimeout(buyNowTimerRef.current);
    };
  }, []);
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    const handleScroll = () => {
      // 1. When user is at or near the top of the product page, sticky bar is NEVER shown
      if (typeof window !== "undefined" && window.scrollY < 200) {
        setShowStickyBar(false);
        return;
      }

      const target = document.getElementById("main-product-cta");
      if (!target) {
        setShowStickyBar(typeof window !== "undefined" && window.scrollY > 600);
        return;
      }

      const rect = target.getBoundingClientRect();
      const hasScrolledPastMainCta = rect.bottom < 80;
      setShowStickyBar(hasScrolledPastMainCta);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  const handleOpenB2BQuotation = () => {
    openB2BModal({
      name: product?.name || "Robotics Hardware Component",
      link: typeof window !== "undefined" ? window.location.href : undefined,
      quantity: String(stickyQuantity || 1),
      targetPrice: product?.price ? String(product.price) : "",
    });
  };

  const [promoBanner, setPromoBanner] = useState<ProductPromoBanner>(
    DEFAULT_PRODUCT_PROMO_BANNER
  );

  // Fetch admin configured product promo banner
  useEffect(() => {
    let isMounted = true;
    const fetchPromoBanner = async () => {
      try {
        const res = await fetch("/api/banners/promo");
        const data = await res.json();
        if (data?.success && data?.data && isMounted) {
          setPromoBanner(data.data);
        }
      } catch (err) {
        console.error("Failed to load promo banner:", err);
      }
    };
    fetchPromoBanner();
    return () => {
      isMounted = false;
    };
  }, []);

  // Record customer product view in browsing history
  useEffect(() => {
    if (product?.id) {
      recordProductView(product);
    }
  }, [product]);

  // ── Derived data (Only show images provided for this product)
  const galleryImages = React.useMemo(() => {
    if (!product) return [];
    const validImgs = (product.images || []).filter(Boolean);
    if (validImgs.length > 0) {
      return validImgs;
    }
    if (product.image && product.image.trim() !== "") {
      return [product.image];
    }
    if (matchingMock?.images && matchingMock.images.length > 0) {
      return matchingMock.images;
    }
    if (matchingMock?.image) {
      return [matchingMock.image];
    }
    return ["/images/products/4wd-robot-chassis-kit.jpg"];
  }, [product, matchingMock]);

  if (isInvalidSlug || !product) {
    return (
      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-red-50 text-[#FF3B30] flex items-center justify-center mx-auto border border-red-200">
          <PackageSearch className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-black text-slate-900">
          Product Not Found
        </h1>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          The requested hardware component could not be located in our
          catalogue.
        </p>
        <Link
          href="/products"
          className="inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 text-white px-6 py-3 rounded-full text-xs font-black uppercase tracking-wider transition-colors shadow-md shadow-blue-500/20"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </Link>
      </div>
    );
  }

  const currentPrice = selectedVariant?.price ?? product.price;
  const currentMrp = selectedVariant?.mrp ?? product.mrp;

  const cat = (product.category || "").toLowerCase();

  // 1. Related Products (Same category / subcategory or explicitly tagged)
  let relatedProducts = PRODUCTS.filter(
    (p) =>
      p.id !== product.id &&
      (p.category.toLowerCase() === cat ||
        (cat && p.category.toLowerCase().includes(cat)) ||
        (cat && cat.includes(p.category.toLowerCase())) ||
        product.relatedProductIds?.includes(p.id)),
  ).slice(0, 6);
  if (relatedProducts.length === 0) {
    relatedProducts = PRODUCTS.filter((p) => p.id !== product.id).slice(0, 6);
  }

  // 2. Frequently Bought Together (explicit IDs or smart companion hardware)
  let frequentlyBoughtTogether = PRODUCTS.filter((p) =>
    product.frequentlyBoughtTogetherIds?.includes(p.id),
  ).slice(0, 4);
  if (frequentlyBoughtTogether.length === 0) {
    frequentlyBoughtTogether = PRODUCTS.filter(
      (p) =>
        p.id !== product.id &&
        (p.category.includes("Sensor") ||
          p.category.includes("Electronic") ||
          p.name.includes("Sensor") ||
          p.name.includes("Cable") ||
          p.name.includes("Board")),
    ).slice(0, 3);
  }

  // 3. Recommended Accessories (Cables, power supplies, shields, breadboards)
  let recommendedAccessories = PRODUCTS.filter((p) =>
    product.recommendedAccessoryIds?.includes(p.id),
  ).slice(0, 6);
  if (recommendedAccessories.length === 0) {
    recommendedAccessories = PRODUCTS.filter(
      (p) =>
        p.id !== product.id &&
        (p.category.includes("Electronic") ||
          p.category.includes("Motors") ||
          p.name.includes("Motor") ||
          p.name.includes("Sensor") ||
          p.name.includes("Wire") ||
          p.name.includes("Cable")),
    ).slice(0, 5);
  }

  // 4. Similar Products (Alternative hardware options with comparable pricing/specs)
  let similarProducts = PRODUCTS.filter(
    (p) =>
      p.id !== product.id &&
      !relatedProducts.some((r) => r.id === p.id) &&
      !frequentlyBoughtTogether.some((f) => f.id === p.id) &&
      (p.category.toLowerCase() === cat || Math.abs(p.price - product.price) < 1200),
  ).slice(0, 6);
  if (similarProducts.length === 0) {
    similarProducts = PRODUCTS.filter(
      (p) =>
        p.id !== product.id &&
        !relatedProducts.some((r) => r.id === p.id) &&
        !frequentlyBoughtTogether.some((f) => f.id === p.id),
    ).slice(0, 5);
  }

  const recoGroups = [
    {
      id: "similar",
      label: "Similar Products",
      subtitle: "Comparable hardware alternatives.",
      products: similarProducts,
    },
    {
      id: "fbt",
      label: "Frequently Bought Together",
      subtitle: "Pair these companion items for your project.",
      products: frequentlyBoughtTogether,
    },
    {
      id: "related",
      label: "Related Products",
      subtitle: "Popular products from the same category.",
      products: relatedProducts,
    },
    {
      id: "accessories",
      label: "Recommended Accessories",
      subtitle: "Essential add-ons, cables & expansion shields.",
      products: recommendedAccessories,
    },
  ];

  const handleToggleWishlist = (prod: Product) => {
    storeToggleWishlist(prod);
  };

  const handleAddToCart = (prod: Product, qty: number = 1) => {
    storeAddToCart(prod, selectedVariant || undefined, qty);
  };

  const handleBuyNow = (prod: Product, qty: number = 1) => {
    const maxStock = getProductStock(prod, selectedVariant);
    if (qty > maxStock) {
      useUIStore.getState().showToast({
        title: `Only ${maxStock} units available.`,
        type: "error",
        iconType: "stock-limit",
        duration: 3000,
      });
      return;
    }
    if (isBuyingNow) return;
    setIsBuyingNow(true);
    storeAddToCart(prod, selectedVariant || undefined, qty, {
      openDrawer: false,
    });
    if (buyNowTimerRef.current) clearTimeout(buyNowTimerRef.current);
    buyNowTimerRef.current = setTimeout(() => {
      setIsBuyingNow(false);
    }, 8000);
    router.push("/checkout");
  };

  const handleStickyAddToCart = (e?: React.MouseEvent) => {
    const maxStock = getProductStock(product, selectedVariant);
    if (stickyQuantity > maxStock) {
      useUIStore.getState().showToast({
        title: `Only ${maxStock} units available.`,
        type: "error",
        iconType: "stock-limit",
        duration: 3000,
      });
      return;
    }
    const productImage = product.images?.[0] || product.image;
    if (e?.currentTarget) {
      triggerFlyToCart(e.currentTarget as HTMLElement, productImage);
    }
    handleAddToCart(product, stickyQuantity);
    useUIStore.getState().showToast({
      type: "success",
      title: "Product added to cart!",
      iconType: "cart-add",
      duration: 3000,
    });
    setStickyAdded(true);
    setTimeout(() => setStickyAdded(false), 1800);
  };

  const isInStock = selectedVariant ? selectedVariant.inStock : product.inStock;

  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-4 space-y-4 sm:space-y-5 pb-36 sm:pb-10">
      {/* ── Breadcrumb ── */}
      <CategoryBreadcrumb
        items={[
          { label: "Products", href: "/products" },
          {
            label: product.category,
            href: `/products?category=${encodeURIComponent(product.category)}`,
          },
          ...(product.subcategory
            ? [
                {
                  label: product.subcategory,
                  href: `/products?category=${encodeURIComponent(product.subcategory)}`,
                },
              ]
            : []),
          { label: product.name },
        ]}
      />

      {/* ── 2-Column Top Section: Gallery + Info ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* Left — Bordered Gallery Card + Check Estimated Delivery Card */}
        <div className="lg:col-span-5 flex flex-col gap-3.5">
          <ProductGallery
            images={galleryImages}
            productName={product.name}
            videoUrl={product.videoUrl}
            media360={product.media360}
            isWishlisted={isProductWishlisted}
            onToggleWishlist={() => handleToggleWishlist(product)}
          />
          <DeliveryEstimatorCard product={product} />
        </div>

        {/* Right — Product Information */}
        <div className="lg:col-span-7 flex flex-col justify-start">
          <ProductInformation
            product={product}
            selectedVariant={selectedVariant}
            onSelectVariant={setSelectedVariant}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
            isBuyingNow={isBuyingNow}
            onToggleWishlist={handleToggleWishlist}
            isWishlisted={isProductWishlisted}
            quantity={stickyQuantity}
            onQuantityChange={setStickyQuantity}
            onOpenB2BModal={handleOpenB2BQuotation}
          />
        </div>
      </div>



      {/* ── Side-by-Side Promotional Cards: Bulk Order + Prayog App Download ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6 pt-1">
        {/* Card 1: Bulk Order Box */}
        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-slate-200/90 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-3 sm:space-y-4">
          <div className="space-y-1.5 sm:space-y-2">
            <h3 className="text-base sm:text-2xl font-black text-slate-900 tracking-tight">
              Bulk Order?
            </h3>
            <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
              For Best Price Contact on{" "}
              <a
                href={`https://wa.me/918709789641?text=${encodeURIComponent(
                  `Hello Prayog India, I want a bulk price quotation for ${product.name} (SKU: ${product.sku}).`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-black text-[#25D366] hover:underline inline-flex items-center gap-1 align-baseline"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 fill-[#25D366] shrink-0" />
                <span>WhatsApp</span>
              </a>{" "}
              for bulk discounts!
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 font-medium">
              Or Fill the Form Below
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenB2BQuotation}
            className="w-full py-2.5 sm:py-3.5 px-4 sm:px-5 bg-[#005CA9] hover:bg-[#004a88] text-white rounded-xl sm:rounded-2xl font-extrabold text-xs sm:text-sm shadow-md shadow-blue-900/15 transition-all cursor-pointer flex items-center justify-center gap-2 hover:scale-[1.01]"
          >
            Submit your Bulk Enquiry Here
          </button>
        </div>

        {/* Card 2: Promotional Banner (Configured from Admin with Redirect Link) */}
        {promoBanner.isActive && (
          promoBanner.useCustomImage && promoBanner.bannerImageUrl ? (
            /* Mode 1: Custom Artwork Banner Uploaded by Admin */
            <a
              href={promoBanner.redirectUrl || "/download"}
              target={promoBanner.redirectUrl?.startsWith("http") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/90 shadow-sm hover:shadow-md transition-all group block relative bg-[#0A1128] min-h-[140px] sm:min-h-[170px]"
            >
              <Image
                src={promoBanner.bannerImageUrl}
                alt={promoBanner.title || "Special Promotion - Prayog India"}
                width={1200}
                height={320}
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
              <span className="absolute bottom-3 right-3 bg-[#0A1128]/80 hover:bg-black text-white text-[10px] font-bold px-2.5 py-1 rounded-lg backdrop-blur-md border border-white/20 inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <span>Open Link</span>
                <ExternalLink className="w-3 h-3" />
              </span>
            </a>
          ) : (
            /* Mode 2: Dynamic Interactive Offer / App Banner Card */
            <>
              {/* ── MOBILE COMPACT BANNER (Small, Sleek & Professional) ── */}
              <div className="flex sm:hidden flex-col gap-2.5 p-3.5 bg-gradient-to-br from-[#0A1128] via-[#005CA9] to-[#00AEEF] rounded-2xl text-white shadow-xs relative overflow-hidden border border-cyan-500/30">
                {/* Subtle radial grid background */}
                <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#00F0FF_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />

                <div className="relative z-10 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#061128]/90 border border-cyan-400/40 p-1 flex flex-col items-center justify-center shrink-0 shadow-2xs">
                      <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="text-[6.5px] font-black text-[#FFC20E] tracking-tighter leading-none mt-0.5">
                        5% OFF
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black uppercase tracking-wider text-white truncate">
                        {promoBanner.title || "ORDER ON PRAYOG APP"}
                      </h4>
                      <p className="text-[10px] text-cyan-200 font-semibold truncate mt-0.5">
                        Code: <span className="font-mono font-bold text-[#FFC20E]">{promoBanner.couponCode || "PRGAPP"}</span> • {promoBanner.tagText || "5% OFF"}
                      </p>
                    </div>
                  </div>

                  {promoBanner.redirectUrl && (
                    <a
                      href={promoBanner.redirectUrl}
                      target={promoBanner.redirectUrl?.startsWith("http") ? "_blank" : undefined}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 bg-[#FFC20E] hover:bg-[#E5AC0D] text-slate-950 font-black px-2.5 py-1.5 rounded-xl text-[11px] shadow-xs shrink-0 transition-transform active:scale-95 cursor-pointer"
                    >
                      <span>Explore</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Quick App Store Pills */}
                <div className="relative z-10 flex items-center gap-2 pt-1 border-t border-white/10">
                  <a
                    href={promoBanner.googlePlayUrl || promoBanner.redirectUrl || "/download"}
                    target={promoBanner.googlePlayUrl?.startsWith("http") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex-1 py-1 text-center bg-[#061128]/85 hover:bg-[#0A1A3E] text-white rounded-lg text-[10px] font-bold border border-cyan-400/25 transition-colors cursor-pointer"
                  >
                    Google Play
                  </a>
                  <a
                    href={promoBanner.appStoreUrl || promoBanner.redirectUrl || "/download"}
                    target={promoBanner.appStoreUrl?.startsWith("http") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex-1 py-1 text-center bg-[#061128]/85 hover:bg-[#0A1A3E] text-white rounded-lg text-[10px] font-bold border border-cyan-400/25 transition-colors cursor-pointer"
                  >
                    App Store
                  </a>
                </div>
              </div>

              {/* ── DESKTOP VIEW: Full Interactive Offer Card with Phone Mockup ── */}
              <div className="hidden sm:flex bg-gradient-to-br from-[#0A1128] via-[#005CA9] to-[#00AEEF] rounded-3xl p-6 sm:p-7 text-white shadow-md relative overflow-hidden flex-row items-center justify-between gap-6 group border border-cyan-500/20">
                {/* Subtle grid pattern background */}
                <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#00F0FF_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

                {/* Left Phone Mockup Graphic - Clickable to redirect */}
                <a
                  href={promoBanner.redirectUrl || "/download"}
                  target={promoBanner.redirectUrl?.startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  className="relative w-28 h-40 sm:w-32 sm:h-44 shrink-0 rounded-2xl bg-[#061128]/85 backdrop-blur-md border border-cyan-400/30 p-2 shadow-xl flex flex-col items-center justify-between overflow-hidden transition-transform group-hover:scale-105 cursor-pointer"
                  title={`Redirect to ${promoBanner.redirectUrl || "/download"}`}
                >
                  <div className="w-12 h-1 bg-white/40 rounded-full" />
                  <div className="w-full flex-1 flex flex-col items-center justify-center text-center p-1">
                    <span className="text-[10px] font-black tracking-widest uppercase text-[#00AEEF]">
                      PRAYOG
                    </span>
                    <span className="text-xs font-black text-white mt-0.5">
                      {promoBanner.phoneTitle || "APP 2.0"}
                    </span>
                    <span className="text-[9px] bg-[#FFC20E] text-slate-950 font-black px-2 py-0.5 rounded-full mt-2 shadow-2xs">
                      {promoBanner.phoneBadgeText || "5% OFF"}
                    </span>
                  </div>
                  <div className="w-8 h-1 bg-white/30 rounded-full" />
                </a>

                {/* Right Text Content & Download Badges */}
                <div className="flex-1 text-left space-y-3 z-10">
                  <div>
                    <a
                      href={promoBanner.redirectUrl || "/download"}
                      target={promoBanner.redirectUrl?.startsWith("http") ? "_blank" : undefined}
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      <h3 className="text-lg sm:text-xl font-black uppercase tracking-wider text-white leading-tight">
                        {promoBanner.title || "ORDER ON PRAYOG APP"}
                      </h3>
                    </a>
                    <p className="text-[11px] font-bold tracking-widest text-[#00F0FF] uppercase mt-0.5">
                      {promoBanner.subtitle || "ROBOTICS AT YOUR FINGERTIPS"}
                    </p>
                  </div>

                  {/* Discount Coupon Tag */}
                  <div className="inline-flex items-center gap-1.5 p-1 bg-black/40 rounded-xl border border-cyan-400/30">
                    <span className="bg-[#FFC20E] text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-lg uppercase shadow-2xs">
                      {promoBanner.tagText || "GET FLAT 5% OFF"}
                    </span>
                    <span className="text-[10px] font-mono font-bold text-cyan-200 px-1.5">
                      CODE: {promoBanner.couponCode || "PRGAPP"}
                    </span>
                  </div>

                  {/* App Store / Play Store Links / Redirection */}
                  <div className="flex flex-wrap items-center justify-start gap-2 pt-1">
                    <a
                      href={promoBanner.googlePlayUrl || promoBanner.redirectUrl || "/download"}
                      target={promoBanner.googlePlayUrl?.startsWith("http") ? "_blank" : undefined}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-[#061128] hover:bg-[#0A1A3E] text-white px-3 py-1.5 rounded-xl text-[10px] font-bold border border-cyan-400/30 transition-transform hover:scale-105 cursor-pointer"
                    >
                      <span>Google Play</span>
                    </a>
                    <a
                      href={promoBanner.appStoreUrl || promoBanner.redirectUrl || "/download"}
                      target={promoBanner.appStoreUrl?.startsWith("http") ? "_blank" : undefined}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-[#061128] hover:bg-[#0A1A3E] text-white px-3 py-1.5 rounded-xl text-[10px] font-bold border border-cyan-400/30 transition-transform hover:scale-105 cursor-pointer"
                    >
                      <span>App Store</span>
                    </a>
                    {promoBanner.redirectUrl && (
                      <a
                        href={promoBanner.redirectUrl}
                        target={promoBanner.redirectUrl?.startsWith("http") ? "_blank" : undefined}
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 bg-[#FFC20E] hover:bg-[#E5AC0D] text-slate-950 font-black px-3 py-1.5 rounded-xl text-[10px] transition-transform hover:scale-105 cursor-pointer shadow-xs"
                      >
                        <span>Explore</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>

      {/* ── Lower Section: Horizontal Tabs Container (Description, Specs, Resources, Reviews, FAQ) ── */}
      <ProductTabsSection product={product} />

      {/* ── Section: Recommendations & Related Products ── */}
      {recoGroups.length > 0 && (
        <div className="pt-4">
          <ProductRecommendations groups={recoGroups} mainProduct={product} />
        </div>
      )}

      {/* ── Sticky Bottom Action Bar: Always docked on Mobile (matching reference), conditional on Desktop ── */}
      {mounted && createPortal(
        <aside
          aria-label="Sticky purchase action bar"
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 50,
            backgroundColor: "#ffffff",
          }}
          className={`border-t border-slate-200/90 shadow-[0_-8px_25px_rgba(15,23,42,0.12)] px-3 sm:px-6 lg:px-8 xl:px-12 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] transition-all duration-300 ease-in-out translate-y-0 opacity-100 pointer-events-auto ${
            showStickyBar
              ? "sm:translate-y-0 sm:opacity-100 sm:pointer-events-auto"
              : "sm:translate-y-full sm:opacity-0 sm:pointer-events-none"
          }`}
        >
        {/* ── MOBILE VIEW: [ ♡ ] [ Add To Cart / Stepper ] [ Buy Now ] ── */}
        <div className="flex sm:hidden items-center gap-2.5 w-full">
          {/* 1. Wishlist Button */}
          <button
            type="button"
            onClick={() => handleToggleWishlist(product)}
            className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-2xs active:scale-95 ${
              isProductWishlisted
                ? "bg-red-50 border-red-200 text-red-500"
                : "bg-slate-50 border-slate-200 text-slate-600 hover:text-red-500"
            }`}
            title={isProductWishlisted ? "In Wishlist" : "Add to Wishlist"}
            aria-label={isProductWishlisted ? "In Wishlist" : "Add to Wishlist"}
          >
            <Heart
              className={`w-5 h-5 ${isProductWishlisted ? "fill-red-500 text-red-500" : ""}`}
            />
          </button>

          {isInStock ? (
            <>
              {/* 2. Add To Cart / Quantity Stepper Button (Left) */}
              {currentQuantityInCart > 0 && !isBuyingNow ? (
                <div className="flex-1 h-12 rounded-xl bg-[#0B0F6B] text-white flex items-center justify-between px-2 shadow-sm border border-blue-900/40 select-none animate-in zoom-in-95 duration-200">
                  <button
                    type="button"
                    onClick={() => updateQuantity(product.id, -1, selectedVariant?.id)}
                    className="w-9 h-9 rounded-lg hover:bg-white/15 active:bg-white/25 flex items-center justify-center text-white transition-all cursor-pointer font-black active:scale-90"
                    title="Reduce quantity"
                    aria-label="Reduce quantity"
                  >
                    <Minus className="w-4 h-4 stroke-[3]" />
                  </button>

                  <QuantityInput
                    value={currentQuantityInCart}
                    max={getProductStock(product, selectedVariant)}
                    onChangeQuantity={(newQty) => {
                      const delta = newQty - currentQuantityInCart;
                      if (delta !== 0) {
                        updateQuantity(product.id, delta, selectedVariant?.id);
                      }
                    }}
                    className="w-12 h-8 font-mono font-black text-base text-white tracking-tight bg-transparent hover:bg-white/10 focus:bg-white/15 focus:ring-1 focus:ring-white/40 rounded-lg mx-0.5"
                  />

                  <button
                    type="button"
                    onClick={(e) => {
                      const maxStock = getProductStock(product, selectedVariant);
                      if (currentQuantityInCart >= maxStock) {
                        useUIStore.getState().showToast({
                          title: `Only ${maxStock} units available.`,
                          type: "error",
                          iconType: "stock-limit",
                          duration: 2500,
                        });
                        return;
                      }
                      const productImage = product.images?.[0] || product.image;
                      triggerFlyToCart(e.currentTarget as HTMLElement, productImage);
                      updateQuantity(product.id, 1, selectedVariant?.id);
                      useUIStore.getState().showToast({
                        type: "success",
                        title: "Product added to cart!",
                        iconType: "cart-add",
                        duration: 3000,
                      });
                    }}
                    className="w-9 h-9 rounded-lg hover:bg-white/15 active:bg-white/25 flex items-center justify-center text-white transition-all cursor-pointer font-black active:scale-90"
                    title="Add more"
                    aria-label="Add more"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => handleStickyAddToCart(e)}
                  className={`flex-1 h-12 rounded-xl font-bold text-sm tracking-wide flex items-center justify-center transition-all cursor-pointer shadow-2xs active:scale-[0.98] select-none ${
                    stickyAdded
                      ? "bg-emerald-600 text-white shadow-emerald-600/20"
                      : "bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-900 border border-slate-200/80"
                  }`}
                >
                  <span>{stickyAdded ? "Added!" : "Add To Cart"}</span>
                </button>
              )}

              {/* 3. Buy Now Button (Right) */}
              <button
                type="button"
                disabled={isBuyingNow}
                onClick={() => handleBuyNow(product, stickyQuantity)}
                className="flex-1 h-12 rounded-xl bg-[#0B0F6B] hover:bg-[#080B52] active:bg-[#050738] disabled:opacity-75 text-white font-bold text-sm tracking-wide flex items-center justify-center transition-all cursor-pointer shadow-sm active:scale-[0.98] select-none"
              >
                <span>{isBuyingNow ? "Proceeding..." : "Buy Now"}</span>
              </button>
            </>
          ) : (
            <a
              href={`https://wa.me/918709789641?text=${encodeURIComponent(
                `Hello Prayog India Team, I want to inquire about ${product.name} (SKU: ${product.sku || product.id}) which is currently out of stock.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-12 bg-[#25D366] hover:bg-[#20bd5a] text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] shadow-md shadow-[#25D366]/20"
            >
              <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
              <span>Ask for Availability</span>
            </a>
          )}
        </div>

        {/* ── DESKTOP VIEW: Preserves Thumbnail, Title, Price, Quantity counter, and Actions ── */}
        <div className="hidden sm:flex max-w-7xl mx-auto items-center justify-between gap-2 sm:gap-4 w-full">
          {/* Left: Product Thumbnail, Title & Live Price */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0 min-w-0">
            {/* Thumbnail */}
            <div className="flex relative w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 items-center justify-center p-1">
              <Image
                src={galleryImages[0] || product.image}
                alt={product.name}
                width={48}
                height={48}
                className="w-full h-full object-contain"
              />
            </div>

            {/* Title & Price Breakdown */}
            <div className="flex flex-col shrink-0 min-w-0">
              <div className="hidden md:flex items-center gap-2">
                <span className="text-xs font-extrabold text-slate-900 truncate max-w-xs xl:max-w-md">
                  {product.name}
                </span>
                {selectedVariant && (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                    {selectedVariant.name}
                  </span>
                )}
              </div>

              {/* Price Row */}
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2 leading-tight">
                <div className="flex items-baseline gap-1 sm:gap-2">
                  <span className="text-base sm:text-2xl font-black text-slate-900 tracking-tight whitespace-nowrap">
                    ₹{currentPrice.toLocaleString("en-IN")}
                  </span>
                  {currentMrp > currentPrice && (
                    <span className="text-[11px] sm:text-sm font-semibold text-slate-400 line-through whitespace-nowrap">
                      ₹{currentMrp.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 whitespace-nowrap">
                    (Incl. GST)
                  </span>
                  {currentMrp > currentPrice && (
                    <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200 hidden sm:inline-block">
                      {Math.round(((currentMrp - currentPrice) / currentMrp) * 100)}% OFF
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Quantity Selector, Add to Cart and Buy Now Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-3 flex-1 sm:flex-initial justify-end min-w-0">
            {isInStock ? (
              <>
                {/* Quantity Selector: [ - 1 + ] (Only shown when not yet added to cart) */}
                {currentQuantityInCart === 0 && (
                  <div className="flex items-center border border-slate-200 rounded-xl h-10 sm:h-11 bg-white shrink-0 overflow-hidden shadow-2xs">
                    <button
                      type="button"
                      onClick={() => setStickyQuantity((q) => Math.max(1, q - 1))}
                      disabled={stickyQuantity <= 1}
                      className="w-7 sm:w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-50 disabled:opacity-30 font-bold text-sm cursor-pointer transition-colors"
                      aria-label="Decrease quantity"
                    >
                      -
                    </button>
                    <span className="w-6 sm:w-8 text-center text-xs sm:text-sm font-extrabold text-slate-900 select-none">
                      {stickyQuantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const maxStock = getProductStock(product, selectedVariant);
                        if (stickyQuantity >= maxStock) {
                          useUIStore.getState().showToast({
                            title: `Only ${maxStock} units available.`,
                            type: "error",
                            iconType: "stock-limit",
                            duration: 3000,
                          });
                          return;
                        }
                        setStickyQuantity((q) => q + 1);
                      }}
                      className="w-7 sm:w-9 h-full flex items-center justify-center text-slate-500 hover:bg-slate-50 font-bold text-sm cursor-pointer transition-colors"
                      aria-label="Increase quantity"
                    >
                      +
                    </button>
                  </div>
                )}

                {/* Add to Cart Button or Stepper (Secondary CTA) */}
                {currentQuantityInCart > 0 && !isBuyingNow ? (
                  <div className="h-10 sm:h-11 rounded-xl bg-[#0B0F6B] text-white flex items-center justify-between px-2 shadow-2xs border border-blue-900/40 select-none">
                    <button
                      type="button"
                      onClick={() => updateQuantity(product.id, -1, selectedVariant?.id)}
                      className="w-7 sm:w-8 h-full flex items-center justify-center text-white hover:bg-white/15 active:bg-white/25 rounded cursor-pointer transition-colors"
                      title="Reduce quantity"
                    >
                      <Minus className="w-3.5 h-3.5 stroke-[3]" />
                    </button>
                    <QuantityInput
                      value={currentQuantityInCart}
                      max={getProductStock(product, selectedVariant)}
                      onChangeQuantity={(newQty) => {
                        const delta = newQty - currentQuantityInCart;
                        if (delta !== 0) {
                          updateQuantity(product.id, delta, selectedVariant?.id);
                        }
                      }}
                      className="w-10 h-7 font-mono font-black text-sm text-white bg-transparent hover:bg-white/10 focus:bg-white/15 focus:ring-1 focus:ring-white/40 rounded-lg mx-0.5"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        const maxStock = getProductStock(product, selectedVariant);
                        if (currentQuantityInCart >= maxStock) {
                          useUIStore.getState().showToast({
                            title: `Only ${maxStock} units available.`,
                            type: "error",
                            iconType: "stock-limit",
                            duration: 2500,
                          });
                          return;
                        }
                        const productImage = product.images?.[0] || product.image;
                        triggerFlyToCart(e.currentTarget as HTMLElement, productImage);
                        updateQuantity(product.id, 1, selectedVariant?.id);
                        useUIStore.getState().showToast({
                          type: "success",
                          title: "Product added to cart!",
                          iconType: "cart-add",
                          duration: 3000,
                        });
                      }}
                      className="w-7 sm:w-8 h-full flex items-center justify-center text-white hover:bg-white/15 active:bg-white/25 rounded cursor-pointer transition-colors"
                      title="Add more"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleStickyAddToCart(e)}
                    className={`h-10 sm:h-11 px-3 sm:px-6 rounded-xl font-bold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center active:scale-95 transition-all cursor-pointer whitespace-nowrap shadow-2xs flex-1 sm:flex-initial min-w-0 ${
                      stickyAdded
                        ? "bg-emerald-600 text-white shadow-emerald-600/20"
                        : "bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 shadow-2xs"
                    }`}
                  >
                    <span className="truncate">{stickyAdded ? "ADDED!" : "ADD TO CART"}</span>
                  </button>
                )}

                {/* Buy Now Button — Brand Primary Blue #2563EB */}
                <button
                  type="button"
                  disabled={isBuyingNow}
                  onMouseEnter={() => router.prefetch("/checkout")}
                  onClick={() => handleBuyNow(product, stickyQuantity)}
                  className="h-10 sm:h-11 px-2.5 sm:px-7 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-80 disabled:cursor-wait text-white font-black text-xs sm:text-sm uppercase tracking-normal sm:tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer whitespace-nowrap flex-1 sm:flex-initial min-w-0"
                >
                  {isBuyingNow && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                  <span className="truncate">{isBuyingNow ? "PROCEEDING..." : "BUY NOW"}</span>
                </button>

                {/* Wishlist Button */}
                <button
                  type="button"
                  onClick={() => handleToggleWishlist(product)}
                  className={`flex h-10 sm:h-11 w-10 sm:w-11 rounded-xl border items-center justify-center shrink-0 transition-all cursor-pointer ${
                    isProductWishlisted
                      ? "bg-red-50 border-red-200 text-red-500"
                      : "bg-white border-slate-200 hover:border-slate-300 text-slate-400 hover:text-red-500"
                  }`}
                  title={isProductWishlisted ? "In Wishlist" : "Add to Wishlist"}
                  aria-label={isProductWishlisted ? "In Wishlist" : "Add to Wishlist"}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isProductWishlisted ? "fill-red-500 text-red-500" : ""
                    }`}
                  />
                </button>
              </>
            ) : (
              <a
                href={`https://wa.me/918709789641?text=${encodeURIComponent(
                  `Hello Prayog India Team, I want to inquire about ${product.name} (SKU: ${product.sku || product.id}) which is currently out of stock.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 sm:h-11 px-3 sm:px-6 bg-[#25D366] hover:bg-[#20bd5a] text-white rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider transition-all shadow-md shadow-[#25D366]/25 flex items-center justify-center gap-1.5 sm:gap-2 active:scale-95 cursor-pointer whitespace-nowrap flex-1 sm:flex-initial min-w-0"
              >
                <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                <span>Ask for Availability</span>
              </a>
            )}
          </div>
        </div>
        </aside>,
        document.body
      )}

      {/* ── Floating "View Cart" Pill: Floats cleanly above the bottom action bar with rounded pill shape & shadow (mobile only) ── */}
      {mounted && totalCartCount > 0 && createPortal(
        <div
          style={{
            position: "fixed",
            zIndex: 45,
          }}
          className="sm:hidden fixed left-3 right-3 z-45 transition-all duration-300 animate-in slide-in-from-bottom-3 select-none pointer-events-auto bottom-[calc(78px+env(safe-area-inset-bottom,0px))]"
        >
          <Link
            href="/cart"
            className="w-full flex items-center justify-between bg-gradient-to-r from-[#0B0F6B] via-[#0D1F80] to-[#1D4ED8] hover:from-[#080C54] hover:to-[#1E40AF] text-white p-2.5 sm:p-3 rounded-2xl shadow-xl shadow-blue-950/35 border border-white/20 transition-all active:scale-[0.98] group cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition-transform">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[11px] sm:text-xs font-bold text-blue-100 uppercase tracking-wider whitespace-nowrap">
                  {totalCartCount} {totalCartCount === 1 ? "ITEM" : "ITEMS"}
                </span>
                <span className="text-blue-300 text-xs font-bold whitespace-nowrap">•</span>
                <span className="text-xs sm:text-sm font-black font-mono text-white leading-tight whitespace-nowrap">
                  ₹{totalCartPrice.toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-white text-[#0B0F6B] font-black text-xs px-3.5 py-2 rounded-xl shadow-xs group-hover:bg-blue-50 transition-colors shrink-0">
              <span>View Cart</span>
              <ChevronRight className="w-3.5 h-3.5 stroke-[3] group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>
        </div>,
        document.body
      )}
    </div>
  );
};
