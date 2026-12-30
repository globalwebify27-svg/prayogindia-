"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import {
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  ChevronRight,
  ChevronLeft,
  X,
  CheckCircle2,
  Banknote,
  QrCode,
  CreditCard,
  Building2,
  FileText,
  User,
  ArrowLeft,
  ArrowRight,
  Package,
  AlertCircle,
  Tablet,
  Bot,
  Cpu,
  Radio,
  Cog,
  Zap,
  Navigation,
  Box,
  GraduationCap,
  Wrench,
  LayoutGrid,
  AlertTriangle,
  Phone,
  Store,
  ShoppingBag,
} from "lucide-react";
import { ConfirmLogoutModal } from "@/components/ui/ConfirmLogoutModal";
import { evaluateLineDiscount, roundMoney } from "@/lib/discountGuard";
import { DiscountSyncInputs } from "@/components/pos/DiscountSyncInputs";
import { StaffPortalLoginForm } from "@/components/auth/StaffPortalLoginForm";
import {
  STORES,
  StoreId,
  WalkInSession,
  WalkInCartItem,
  PaymentMethod,
  saveSession,
  POS_BROADCAST_CHANNEL,
} from "@/data/storeConfig";
import dynamic from "next/dynamic";
import { type Product } from "@/data/mockData";
import { type StaffSessionUser } from "@/lib/staffAuth";
import { OrderTruckButton } from "@/components/walk-in/OrderTruckButton";
import type { BillOrder } from "@/components/invoice/ProfessionalBillModal";

const QuickViewModal = dynamic(
  () =>
    import("@/components/products/QuickViewModal").then(
      (m) => m.QuickViewModal
    ),
  { ssr: false }
);
const RoboticOrderSuccess = dynamic(
  () =>
    import("@/components/walk-in/RoboticOrderSuccess").then(
      (m) => m.RoboticOrderSuccess
    ),
  { ssr: false }
);
const SalesmanProfileDrawer = dynamic(
  () =>
    import("@/components/walk-in/SalesmanProfileDrawer").then(
      (m) => m.SalesmanProfileDrawer
    ),
  { ssr: false }
);
const ProfessionalBillModal = dynamic(
  () =>
    import("@/components/invoice/ProfessionalBillModal").then(
      (m) => m.ProfessionalBillModal
    ),
  { ssr: false }
);
import {
  buildCanonicalCategoryTree,
  resolveCanonicalCategoryPair,
  type CategoryTreeItem,
} from "@/lib/categoryResolver";
import { KioskGridSkeleton } from "@/components/ui/Skeleton";
import { motion, AnimatePresence } from "framer-motion";
import {
  DEFAULT_HERO_BANNERS,
  HeroBanner,
  sortHeroBanners,
} from "@/data/heroBannersData";

// ─────────────────────────────────────────────────────
// Cart item in kiosk state
// ─────────────────────────────────────────────────────
import {
  type KioskCartItem,
  type KioskView,
  KioskHeader,
  ProductCard,
  heroSlideVariants,
} from "@/components/walk-in/WalkInStoreWidgets";

export default function StoreKioskPage() {
  const params = useParams();
  const router = useRouter();
  const rawStoreId = String(params?.storeId || "ranchi");
  const storeId = rawStoreId.toLowerCase() as StoreId;
  const [dbStoreMeta, setDbStoreMeta] = useState<{
    code?: string;
    name?: string;
    city?: string;
    address?: string;
    phone?: string;
  } | null>(null);
  const store: (typeof STORES)[StoreId] = useMemo(() => {
    const baseStore: (typeof STORES)[StoreId] = STORES[storeId] || ({
      id: storeId,
      name: `Prayog India ${rawStoreId.toUpperCase()} Store`,
      shortName: `${rawStoreId.toUpperCase()} Store`,
      city: rawStoreId.toUpperCase(),
      address: "",
      phone: "",
      accentColor: "#2563EB",
      timings: "10:00 AM - 8:00 PM",
      terminalKey: storeId,
      kioskUrl: `/walk-in/${rawStoreId}`,
      accentLight: "#EFF6FF",
      managerDevice: "Store Counter",
      gstin: "",
      mapUrl: "",
    } as (typeof STORES)[StoreId]);
    return dbStoreMeta
      ? {
          ...baseStore,
          id: (dbStoreMeta.code || rawStoreId).toLowerCase() as StoreId,
          name: dbStoreMeta.name || baseStore.name,
          shortName: dbStoreMeta.name || baseStore.shortName,
          city: dbStoreMeta.city || baseStore.city,
          address: dbStoreMeta.address || baseStore.address,
          phone: dbStoreMeta.phone || baseStore.phone,
        }
      : baseStore;
  }, [dbStoreMeta, storeId, rawStoreId]);

  // ── Kiosk Device Unlock / Salesman Authentication State ──
  const [isDeviceUnlocked, setIsDeviceUnlocked] = useState<boolean>(false);
  const [staffUser, setStaffUser] = useState<StaffSessionUser | null>(null);
  const [showProfileDrawer, setShowProfileDrawer] = useState<boolean>(false);
  const [profileInvoiceOrder, setProfileInvoiceOrder] = useState<BillOrder | null>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [kioskUsername, setKioskUsername] = useState<string>("");
  const [kioskPassword, setKioskPassword] = useState<string>("");
  const [loginError, setLoginError] = useState<string>("");
  const [loginLoading, setLoginLoading] = useState<boolean>(false);

  const [view, setView] = useState<KioskView>("browse");
  const [cart, setCart] = useState<KioskCartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedSubcategory, setSelectedSubcategory] = useState<string | null>(null);
  const [stockFilterMode, setStockFilterMode] = useState<"IN_STOCK" | "ALL">("ALL");
  const [productsList, setProductsList] = useState<Product[]>([]);
  const [productPricingMeta, setProductPricingMeta] = useState<
    Record<
      string,
      {
        purchasePrice: number | null;
        minSellingPrice: number | null;
        maxDiscountPct: number | null;
      }
    >
  >({});
  const [lineDiscounts, setLineDiscounts] = useState<Record<string, number>>({});
  const [salesChannel, setSalesChannel] = useState<"WALK_IN" | "B2B" | "PHONE_CALL">("WALK_IN");
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [submittingApproval, setSubmittingApproval] = useState(false);
  const [activeApprovalId, setActiveApprovalId] = useState<string | null>(null);
  const [submittedApprovalId, setSubmittedApprovalId] = useState<string | null>(null);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [approvalFeedback, setApprovalFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [showLockConfirm, setShowLockConfirm] = useState(false);
  const [lockingOut, setLockingOut] = useState(false);
  const [apiCategories, setApiCategories] = useState<string[]>([]);
  const [apiCategoryTree, setApiCategoryTree] = useState<CategoryTreeItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState<boolean>(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    PaymentMethod | "CARD" | "BANK_TRANSFER" | "SPLIT"
  >("CASH");
  const [splitBreakdown, setSplitBreakdown] = useState({
    cash: 0,
    upi: 0,
    card: 0,
    bankTransfer: 0,
  });
  const [paymentReference, setPaymentReference] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [completedBillOrder, setCompletedBillOrder] = useState<BillOrder | null>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const idempotencyKeyRef = useRef<string>("");
  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `KIOSK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  }, []);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completedSession, setCompletedSession] =
    useState<WalkInSession | null>(null);
  const [showProductDetail, setShowProductDetail] = useState<Product | null>(
    null,
  );
  const [showStockPopup, setShowStockPopup] = useState<{
    visible: boolean;
    limit: number;
  }>({ visible: false, limit: 0 });
  const stockPopupTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const triggerStockLimitPopup = (limit: number) => {
    setShowStockPopup({ visible: true, limit });
    if (stockPopupTimeoutRef.current) clearTimeout(stockPopupTimeoutRef.current);
    stockPopupTimeoutRef.current = setTimeout(() => {
      setShowStockPopup((p) => ({ ...p, visible: false }));
    }, 2800);
  };

  const broadcastRef = useRef<BroadcastChannel | null>(null);

  const isAuthorizedForStore = useCallback(
    (user: { role?: string; storeCode?: string } | null | undefined) => {
      if (!user) return false;
      const role = String(user.role || "").toUpperCase();
      if (role === "SUPER_ADMIN" || role === "REGIONAL_MANAGER") return true;
      return String(user.storeCode || "").toUpperCase() === rawStoreId.toUpperCase();
    },
    [rawStoreId],
  );

  useEffect(() => {
    // Check if terminal was already unlocked by an authorized salesman or manager
    async function verifyAuth() {
      try {
        const res = await fetch("/api/staff/auth/me");
        const data = await res.json();
        if (data?.success && data?.user) {
          if (isAuthorizedForStore(data.user)) {
            setStaffUser(data.user);
            setIsDeviceUnlocked(true);
          } else {
            setLoginError(
              `Signed-in account belongs to ${data.user.storeCode || "another"} store, not ${rawStoreId.toUpperCase()}.`,
            );
          }
        }
      } catch {
        // Leave locked if server check fails
      } finally {
        setCheckingAuth(false);
      }
    }

    if (typeof window !== "undefined") {
      verifyAuth();
      broadcastRef.current = new BroadcastChannel(POS_BROADCAST_CHANNEL);
    }
    return () => broadcastRef.current?.close();
  }, [rawStoreId, isAuthorizedForStore]);

  // Handle Salesman / Store Manager device login
  const handleUnlockKiosk = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const res = await fetch("/api/staff/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: kioskUsername,
          password: kioskPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setLoginError(
          data.message ||
            "Invalid store salesman or manager credentials.",
        );
        setLoginLoading(false);
        return;
      }

      if (!isAuthorizedForStore(data.user)) {
        setLoginError(
          `Access denied: your account is assigned to ${data.user?.storeCode || "another store"}, not ${rawStoreId.toUpperCase()}.`,
        );
        setLoginLoading(false);
        return;
      }

      setStaffUser(data.user);
      setIsDeviceUnlocked(true);
      setLoginLoading(false);
    } catch {
      setLoginError("Authentication failed. Please check network connection.");
      setLoginLoading(false);
    }
  };

  const handleLockKiosk = () => {
    setShowLockConfirm(true);
  };

  const confirmLockKiosk = async () => {
    setLockingOut(true);
    try {
      await fetch("/api/staff/auth/logout", { method: "POST" });
    } catch {
      // Proceed with UI lock regardless
    } finally {
      setLockingOut(false);
      setShowLockConfirm(false);
      setShowProfileDrawer(false);
      setStaffUser(null);
      setIsDeviceUnlocked(false);
    }
  };

  // ── Load Real Store-Scoped Products & Live Stock from /api/pos/products ──
  const fetchStoreCatalog = useCallback(async () => {
    if (!isDeviceUnlocked) return;
    setLoadingProducts(true);
    try {
      const res = await fetch(
        `/api/pos/products?storeId=${encodeURIComponent(rawStoreId)}`,
      );
      const json = await res.json();
      if (json?.success) {
        if (json.store) {
          setDbStoreMeta(json.store);
        }
        if (Array.isArray(json.categories)) {
          setApiCategories(
            json.categories.filter(
              (c: unknown): c is string => typeof c === "string" && c.trim().length > 0,
            ),
          );
        }
        if (Array.isArray(json.categoryTree)) {
          setApiCategoryTree(json.categoryTree);
        }
        interface RawWalkInApiImage {
          url?: string;
          imageUrl?: string;
        }
        interface RawWalkInApiProduct extends Record<string, unknown> {
          id: string;
          name: string;
          sku?: string;
          slug?: string;
          brand?: string;
          category?: { name?: string } | string | null;
          categoryName?: string;
          subcategory?: string;
          price: number;
          mrp?: number;
          purchasePrice?: number | null;
          minSellingPrice?: number | null;
          maxDiscountPct?: number | null;
          stock?: number;
          inStock?: boolean;
          description?: string;
          image?: string;
          images?: Array<string | RawWalkInApiImage>;
          rating?: number;
          reviews?: number;
        }
        const rawProducts = (Array.isArray(json.products) ? json.products : []) as RawWalkInApiProduct[];
        const pricingMap: Record<
          string,
          {
            purchasePrice: number | null;
            minSellingPrice: number | null;
            maxDiscountPct: number | null;
          }
        > = {};
        const apiProducts: Product[] = rawProducts.map((item) => {
          pricingMap[item.id] = {
            purchasePrice:
              typeof item.purchasePrice === "number" ? item.purchasePrice : null,
            minSellingPrice:
              typeof item.minSellingPrice === "number" ? item.minSellingPrice : null,
            maxDiscountPct:
              typeof item.maxDiscountPct === "number" ? item.maxDiscountPct : null,
          };
          const firstImg = item.images?.[0];
          const rawPrimary =
            (typeof firstImg === "object" ? firstImg?.url || firstImg?.imageUrl : firstImg) ||
            item.image ||
            "";
          const primaryImg =
            rawPrimary && typeof rawPrimary === "string" ? rawPrimary : "";
          const allImages = Array.isArray(item.images)
            ? item.images
                .map((im) =>
                  typeof im === "string" ? im : im.url || im.imageUrl,
                )
                .filter(
                  (url): url is string => typeof url === "string" && url.trim().length > 0,
                )
            : primaryImg
              ? [primaryImg]
              : [];

          const rawCat = item.category;
          const rawCategoryName =
            typeof rawCat === "object" && rawCat !== null
              ? String(rawCat.name || "Electronic Components")
              : String(item.categoryName || rawCat || "Electronic Components");

          const price = Number(item.price) || 0;
          const mrp = Number(item.mrp) || price;
          const discountPct =
            mrp > price
              ? `${Math.round(((mrp - price) / mrp) * 100)}% OFF`
              : "";

          const rawSpecs = (
            item.specifications &&
            typeof item.specifications === "object" &&
            !Array.isArray(item.specifications)
              ? item.specifications
              : item.specs && typeof item.specs === "object"
                ? item.specs
                : {}
          ) as Record<string, unknown>;
          const normalizedSpecs: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawSpecs)) {
            if (!k.startsWith("_") && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) {
              normalizedSpecs[k] = String(v);
            }
          }

          const rawSub =
            (typeof item.subcategory === "string" && item.subcategory) ||
            (typeof rawSpecs._subcategory === "string"
              ? rawSpecs._subcategory
              : "");
          const resolvedCat = resolveCanonicalCategoryPair(rawCategoryName, rawSub);

          return {
            id: item.id,
            slug: item.slug || item.id,
            name: item.name,
            sku: item.sku || `SKU-${item.id.slice(0, 6)}`,
            brand: item.brand || "Prayog India",
            category: resolvedCat.categoryName,
            subcategory: resolvedCat.subcategory,
            price,
            mrp,
            discount: discountPct,
            rating: Number(item.rating ?? 4.9),
            reviews: Number(item.reviewCount ?? item.reviews ?? 12),
            inStock: Number(item.stock ?? 0) > 0,
            stock: Number(item.stock ?? 0),
            image: primaryImg,
            images: allImages.filter(Boolean),
            description: item.description || "",
            features: Array.isArray(item.features) ? item.features : [],
            applications: Array.isArray(item.applications) ? item.applications : [],
            whatsIncluded: [],
            specs: normalizedSpecs,
            documents: [],
          };
        });
        setProductPricingMeta(pricingMap);
        setProductsList(apiProducts);
      }
    } catch (err) {
      console.error("Failed to load store POS products:", err);
    } finally {
      setLoadingProducts(false);
    }
  }, [isDeviceUnlocked, rawStoreId]);

  useEffect(() => {
    if (!isDeviceUnlocked) return;
    const rafId = requestAnimationFrame(() => {
      void fetchStoreCatalog();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isDeviceUnlocked, fetchStoreCatalog]);

  // ── Hero Banners: Live Synchronized with Website CMS ──
  const [heroBanners, setHeroBanners] = useState<HeroBanner[]>(DEFAULT_HERO_BANNERS);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isBannerPaused, setIsBannerPaused] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function loadBanners() {
      try {
        const res = await fetch(`/api/banners?activeOnly=true&_t=${Date.now()}`, {
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && json?.success && Array.isArray(json.data) && json.data.length > 0) {
          let clean = json.data;
          try {
            const deletedRaw = localStorage.getItem("prayog_deleted_banners");
            if (deletedRaw) {
              const deletedList: string[] = JSON.parse(deletedRaw);
              clean = clean.filter((b: HeroBanner) => !deletedList.includes(b.id));
            }
          } catch {}
          if (clean.length > 0) {
            setHeroBanners(sortHeroBanners(clean));
          }
        }
      } catch (err) {
        console.warn("Could not load dynamic banners for kiosk, using defaults:", err);
      }
    }
    loadBanners();
    return () => {
      isMounted = false;
    };
  }, []);

  const bannerCount = heroBanners.length;

  const paginate = (newDirection: number) => {
    setDirection(newDirection);
    setCurrentSlide((prev) => (prev + newDirection + bannerCount) % bannerCount);
  };

  const goToSlide = (idx: number) => {
    if (idx === currentSlide) return;
    setDirection(idx > currentSlide ? 1 : -1);
    setCurrentSlide(idx);
  };

  // Auto-play interval with hover pause
  useEffect(() => {
    if (bannerCount <= 1 || isBannerPaused) return;
    const timer = setInterval(() => {
      setDirection(1);
      setCurrentSlide((prev) => (prev + 1 + bannerCount) % bannerCount);
    }, 6000);
    return () => clearInterval(timer);
  }, [bannerCount, isBannerPaused]);

  const stockScopedProducts = useMemo(
    () =>
      stockFilterMode === "IN_STOCK"
        ? productsList.filter((p) => Number(p.stock ?? 0) > 0)
        : productsList,
    [productsList, stockFilterMode],
  );

  // Canonical hierarchical Parent Categories + Subcategories (matches Website & Mobile App identically)
  const effectiveCategoryTree = useMemo(() => {
    if (apiCategoryTree.length > 0) return apiCategoryTree;
    const baseTree = buildCanonicalCategoryTree([]);
    if (apiCategories.length === 0) return baseTree;
    const knownNames = new Set(baseTree.map((c) => c.name.toLowerCase()));
    const extraRoots: CategoryTreeItem[] = apiCategories
      .filter((name) => !knownNames.has(name.toLowerCase()))
      .map((name) => ({
        id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        subcategories: [],
      }));
    return [...baseTree, ...extraRoots];
  }, [apiCategoryTree, apiCategories]);

  const sidebarCategoriesWithCounts = useMemo(() => {
    const getCategoryIcon = (name: string) => {
      const n = name.toLowerCase();
      if (n.includes("robot")) return Bot;
      if (n.includes("arduino") || n.includes("microcontroller") || n.includes("board") || n.includes("pi")) return Cpu;
      if (n.includes("sensor") || n.includes("iot") || n.includes("wireless")) return Radio;
      if (n.includes("motor") || n.includes("driver") || n.includes("servo")) return Cog;
      if (n.includes("drone") || n.includes("uav")) return Navigation;
      if (n.includes("3d") || n.includes("mechanical")) return Box;
      if (n.includes("stem") || n.includes("edu")) return GraduationCap;
      if (n.includes("tool")) return Wrench;
      if (n.includes("battery") || n.includes("power") || n.includes("electronic") || n.includes("component")) return Zap;
      return Package;
    };

    const parentList = effectiveCategoryTree.map((parent) => {
      const matchingProds = stockScopedProducts.filter((p) => {
        const rawCat = typeof p.category === "object" ? (p.category as { name?: string })?.name : p.category;
        return String(rawCat || "").trim().toLowerCase() === parent.name.toLowerCase();
      });
      const subcategories = parent.subcategories.map((sub) => {
        const subCount = matchingProds.filter(
          (p) => (p.subcategory || "").trim().toLowerCase() === sub.name.toLowerCase(),
        ).length;
        return {
          ...sub,
          count: subCount,
        };
      });

      return {
        id: parent.id || parent.slug,
        name: parent.name,
        icon: getCategoryIcon(parent.name),
        count: matchingProds.length,
        subcategories,
      };
    });

    return [
      {
        id: "all",
        name: "All Products",
        icon: LayoutGrid,
        count: stockScopedProducts.length,
        subcategories: [] as { id: string; name: string; slug: string; count: number }[],
      },
      ...parentList,
    ];
  }, [effectiveCategoryTree, stockScopedProducts]);

  const activeCategorySubcategories = useMemo(() => {
    if (selectedCategory === "All" || selectedCategory === "All Products") return [];
    return (
      sidebarCategoriesWithCounts.find(
        (c) => c.name.toLowerCase() === selectedCategory.trim().toLowerCase(),
      )?.subcategories || []
    );
  }, [selectedCategory, sidebarCategoriesWithCounts]);

  // All canonical categories are listed strictly hierarchically above; no flat leak
  const extraCategories = useMemo(
    () => [] as { id: string; name: string; count: number }[],
    [],
  );

  const availableInStoreCount = useMemo(
    () => productsList.filter((p) => Number(p.stock ?? 0) > 0).length,
    [productsList],
  );

  // Derived filtered products (respects per-store availability filter, parent category, subcategory, and search)
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return productsList
      .filter((p) => {
        if (stockFilterMode === "IN_STOCK" && Number(p.stock ?? 0) <= 0) {
          return false;
        }
        const rawCat = typeof p.category === "object" ? (p.category as { name?: string })?.name : p.category;
        const pCat = String(rawCat || "").toLowerCase();
        const pSub = String(p.subcategory || "").toLowerCase();
        const pName = String(p.name || "").toLowerCase();
        const pSku = String(p.sku || "").toLowerCase();
        const pBrand = String(p.brand || "").toLowerCase();

        const matchesSearch =
          term === "" ||
          pName.includes(term) ||
          pSku.includes(term) ||
          pCat.includes(term) ||
          pSub.includes(term) ||
          pBrand.includes(term);

        if (!matchesSearch) return false;
        if (selectedCategory === "All" || selectedCategory === "All Products") return true;

        if (pCat !== selectedCategory.trim().toLowerCase()) return false;

        if (selectedSubcategory) {
          return pSub === selectedSubcategory.trim().toLowerCase();
        }
        return true;
      })
      .sort((a, b) => {
        const aIn = Number(a.stock ?? 0) > 0 ? 1 : 0;
        const bIn = Number(b.stock ?? 0) > 0 ? 1 : 0;
        return bIn - aIn;
      });
  }, [productsList, search, selectedCategory, selectedSubcategory, stockFilterMode]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const evaluatedCartLines = cart.map((item) => {
    const meta = productPricingMeta[item.product.id];
    const evalResult = evaluateLineDiscount({
      listPrice: item.product.price,
      discountPct: lineDiscounts[item.product.id] ?? 0,
      quantity: item.quantity,
      purchasePrice: meta?.purchasePrice ?? null,
      minSellingPrice: meta?.minSellingPrice ?? null,
    });
    return { item, eval: evalResult };
  });
  const belowFloorLines = evaluatedCartLines.filter((l) => l.eval.isBelowFloor);
  const totalDiscountAmount = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineDiscountTotal, 0),
  );
  const totalEstimatedProfit = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineNetProfit, 0),
  );
  const subtotal = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineSellingTotal, 0),
  );
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);

  const grandTotal = Math.max(0, subtotal - couponDiscount);
  const finalTotal = grandTotal;

  const getQty = (productId: string) =>
    cart.find((i) => i.product.id === productId)?.quantity ?? 0;

  const addToCart = useCallback(
    (product: Product, variantId?: string, qty: number = 1) => {
      const storeStock = typeof product.stock === "number" ? product.stock : 0;
      if (storeStock <= 0) {
        triggerStockLimitPopup(0);
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.product.id === product.id);
        const currentQty = idx >= 0 ? prev[idx].quantity : 0;
        if (currentQty + qty > storeStock) {
          triggerStockLimitPopup(storeStock);
          return prev;
        }
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + qty };
          return updated;
        }
        return [...prev, { product, quantity: qty }];
      });
    },
    [],
  );

  const removeFromCart = useCallback((product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx < 0) return prev;
      const newQty = prev[idx].quantity - 1;
      if (newQty <= 0) {
        setLineDiscounts((d) => {
          if (!(product.id in d)) return d;
          const next = { ...d };
          delete next[product.id];
          return next;
        });
        setActiveApprovalId(null);
        return prev.filter((_, i) => i !== idx);
      }
      const updated = [...prev];
      updated[idx] = { ...updated[idx], quantity: newQty };
      return updated;
    });
  }, []);

  const deleteFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
    setLineDiscounts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setActiveApprovalId(null);
  }, []);

  const handleUpdateLineDiscount = (productId: string, rawPct: string) => {
    const parsed = rawPct === "" ? 0 : Number(rawPct);
    const clamped = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, parsed))
      : 0;
    setLineDiscounts((prev) => ({ ...prev, [productId]: clamped }));
    setActiveApprovalId(null);
    setApprovalFeedback(null);
  };

  const handleResetAllDiscountsToFloor = () => {
    const next: Record<string, number> = { ...lineDiscounts };
    for (const { item, eval: ev } of evaluatedCartLines) {
      if (ev.isBelowFloor) {
        next[item.product.id] = ev.maxAllowedDiscountPct;
      }
    }
    setLineDiscounts(next);
    setActiveApprovalId(null);
    setApprovalFeedback(null);
  };

  const handleSubmitApprovalRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (belowFloorLines.length === 0) return;
    if (!approvalReason.trim()) {
      setApprovalFeedback({
        type: "error",
        message: "Please enter a reason for the Super Admin approval request.",
      });
      return;
    }
    setSubmittingApproval(true);
    setApprovalFeedback(null);
    try {
      const res = await fetch("/api/staff/discount-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salesChannel,
          customerName: customerName.trim() || "Walk-in Customer",
          customerPhone: customerPhone.trim() || undefined,
          reason: approvalReason.trim(),
          items: cart.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            discountPct: lineDiscounts[i.product.id] ?? 0,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setApprovalFeedback({
          type: "error",
          message: data.message || "Failed to submit approval request.",
        });
        return;
      }
      setApprovalModalOpen(false);
      setApprovalReason("");
      const createdId = String(data.data?.id || "");
      setSubmittedApprovalId(createdId || null);
      setApprovalFeedback({
        type: "success",
        message: `Sent to Super Admin (Admin → Discount Approvals). Ref: ${createdId.slice(-6).toUpperCase()}`,
      });
    } catch {
      setApprovalFeedback({
        type: "error",
        message: "Network error submitting approval request.",
      });
    } finally {
      setSubmittingApproval(false);
    }
  };

  const handleCheckApprovalStatus = async () => {
    setCheckingApproval(true);
    try {
      const res = await fetch("/api/staff/discount-approvals", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.data)) {
        setApprovalFeedback({
          type: "error",
          message: data.message || "Could not check approval status.",
        });
        return;
      }
      const list = data.data as Array<{
        id: string;
        status: string;
        adminNote?: string | null;
      }>;
      const target = submittedApprovalId
        ? list.find((r) => r.id === submittedApprovalId)
        : list.find((r) => r.status === "APPROVED" || r.status === "PENDING");

      if (!target) {
        setApprovalFeedback({
          type: "error",
          message: "No matching approval request found.",
        });
        return;
      }
      const ref = target.id.slice(-6).toUpperCase();
      if (target.status === "APPROVED") {
        setActiveApprovalId(target.id);
        setApprovalFeedback({
          type: "success",
          message: `Approved by Super Admin! (Ref: ${ref}) — Checkout is now unlocked.`,
        });
      } else if (target.status === "REJECTED") {
        setSubmittedApprovalId(null);
        setActiveApprovalId(null);
        setApprovalFeedback({
          type: "error",
          message: `Rejected by Super Admin (Ref: ${ref})${target.adminNote ? `: ${target.adminNote}` : "."}`,
        });
      } else if (target.status === "USED") {
        setSubmittedApprovalId(null);
        setActiveApprovalId(null);
        setApprovalFeedback({
          type: "error",
          message: `Approval (Ref: ${ref}) was already used. Submit a new request if needed.`,
        });
      } else {
        setApprovalFeedback({
          type: "success",
          message: `Still pending Super Admin review (Ref: ${ref}). Open Admin → Discount Approvals to approve.`,
        });
      }
    } catch {
      setApprovalFeedback({
        type: "error",
        message: "Network error checking approval status.",
      });
    } finally {
      setCheckingApproval(false);
    }
  };

  const handleSubmitOrder = async () => {
    if (cart.length === 0 || submitting) return;
    if (belowFloorLines.length > 0 && !activeApprovalId) {
      const first = belowFloorLines[0];
      setCheckoutError(
        `Discounted price (₹${first.eval.discountedUnitPrice}) is below floor (₹${first.eval.floorPrice}) for "${first.item.product.name}". Reduce discount or request Super Admin approval.`,
      );
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setCheckoutError("Customer Name and Mobile Number are required.");
      return;
    }
    setCheckoutError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/store/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: rawStoreId,
          salesChannel,
          discountApprovalRequestId: activeApprovalId || undefined,
          items: cart.map((i) => ({
            productId: i.product.id,
            sku: i.product.sku,
            quantity: i.quantity,
            discountPct: lineDiscounts[i.product.id] ?? 0,
          })),
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || undefined,
          customerGstin: customerGstin.trim() || undefined,
          paymentMethod,
          splitBreakdown: paymentMethod === "SPLIT" ? splitBreakdown : undefined,
          paymentReference: paymentReference.trim() || undefined,
          couponCode: appliedCoupon || undefined,
          notes: notes.trim() || undefined,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        setCheckoutError(
          data.error ||
            data.message ||
            "Order rejected. Please verify store stock and payment details.",
        );
        return;
      }

      const serverOrder = data.data;
      interface ServerOrderLineItem {
        productId?: string;
        name?: string;
        sku?: string;
        unitPrice?: number;
        price?: number;
        quantity: number;
        product?: {
          id?: string;
          name?: string;
          sku?: string;
          image?: string;
          price?: number;
        };
      }
      const sessionItems: WalkInCartItem[] = (
        (serverOrder.items || cart) as ServerOrderLineItem[]
      ).map((si) => ({
        productId: si.productId || si.product?.id || "",
        name: si.name || si.product?.name || "",
        sku: si.sku || si.product?.sku || "",
        image: si.product?.image || "/images/placeholder-product.png",
        price: si.unitPrice ?? si.price ?? si.product?.price ?? 0,
        mrp: si.unitPrice ?? si.price ?? si.product?.price ?? 0,
        quantity: si.quantity,
      }));

      const session: WalkInSession = {
        id: serverOrder.orderNumber || serverOrder.id,
        storeId,
        status: "PAID",
        invoiceNo: serverOrder.invoiceNo || undefined,
        customerName: serverOrder.customerName,
        customerPhone: serverOrder.customerPhone,
        customerEmail: serverOrder.customerEmail || "",
        paymentMethod: (serverOrder.paymentMethod === "CASH" ? "CASH" : "UPI") as PaymentMethod,
        items: sessionItems,
        subtotal: serverOrder.subtotal,
        gstAmount: serverOrder.gstAmount,
        total: serverOrder.totalAmount,
        notes: notes.trim(),
        createdAt: serverOrder.createdAt || new Date().toISOString(),
        updatedAt: serverOrder.createdAt || new Date().toISOString(),
      };

      setCompletedSession(session);
      setCompletedBillOrder({
        ...serverOrder,
        storeName: store.name,
        storeCode: rawStoreId.toUpperCase(),
        salesExecutiveName: staffUser?.name || serverOrder.salesExecutiveName,
      });

      try {
        saveSession(session);
        broadcastRef.current?.postMessage({ type: "NEW_SESSION", session });
      } catch {}

      idempotencyKeyRef.current = `KIOSK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await fetchStoreCatalog();
      setView("success");
    } catch {
      setCheckoutError("Network error communicating with POS billing server. Sale was NOT recorded.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── RENDER HELPERS ────────────────────────────────

  const renderBrowseView = () => {
    const activeBanner: HeroBanner =
      heroBanners[currentSlide] || heroBanners[0] || DEFAULT_HERO_BANNERS[0];
    const isAllSelected = selectedCategory === "All" || selectedCategory === "All Products";

    const isTextEmpty = (str?: string) =>
      !str || str.trim() === "" || str.trim() === "." || str.trim() === "-";

    const hasTitleOrDesc =
      !isTextEmpty(activeBanner.titlePrefix) ||
      !isTextEmpty(activeBanner.titleHighlight) ||
      Boolean(activeBanner.subtitle && activeBanner.subtitle.trim().length > 1) ||
      Boolean(activeBanner.description && !isTextEmpty(activeBanner.description) && activeBanner.description.trim().length > 3);

    const hasButtons =
      !isTextEmpty(activeBanner.primaryButtonText) ||
      !isTextEmpty(activeBanner.secondaryButtonText);

    const hasTextOverlay =
      activeBanner.showTextOverlay === true ||
      (activeBanner.showTextOverlay !== false && (hasTitleOrDesc || hasButtons));

    const sidebarContent = (
      <>
        <div className="space-y-1">
          <div className="flex items-center justify-between px-3 py-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Store Categories
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close categories menu"
              className="lg:hidden p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {sidebarCategoriesWithCounts.map((cat) => {
            const isActive =
              (cat.id === "all" && isAllSelected) ||
              selectedCategory === cat.name;
            const IconComp = cat.icon;
            return (
              <div key={cat.id} className="space-y-1">
                <button
                  onClick={() => {
                    setSelectedCategory(cat.name);
                    setSelectedSubcategory(null);
                    setSearch("");
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-between transition cursor-pointer text-left ${
                    isActive
                      ? "bg-[#0070F3] text-white shadow-sm"
                      : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconComp
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-white" : "text-slate-500"
                      }`}
                    />
                    <span className="truncate">{cat.name}</span>
                  </div>
                </button>

                {isActive && cat.subcategories && cat.subcategories.length > 0 && (
                  <div className="ml-4 pl-2.5 border-l border-slate-200 space-y-0.5 py-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubcategory(null);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-between text-left cursor-pointer transition ${
                        selectedSubcategory === null
                          ? "bg-blue-50 text-[#0070F3] font-bold"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <span className="truncate">All {cat.name}</span>
                    </button>
                    {cat.subcategories.map((sub) => {
                      const isSubActive = selectedSubcategory === sub.name;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubcategory(isSubActive ? null : sub.name);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-between text-left cursor-pointer transition ${
                            isSubActive
                              ? "bg-blue-50 text-[#0070F3] font-bold"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <span className="truncate">{sub.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {extraCategories.length > 0 && (
            <div className="pt-2 border-t border-slate-150 mt-2 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-3 py-1">
                More Categories
              </div>
              {extraCategories.map((cat) => {
                const isActive = selectedCategory === cat.name;
                return (
                  <button
                    key={cat.id}
                    onClick={() => {
                      setSelectedCategory(cat.name);
                      setSearch("");
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full py-2 px-3 rounded-xl font-semibold text-xs flex items-center justify-between transition cursor-pointer text-left ${
                      isActive
                        ? "bg-[#0070F3] text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Package className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{cat.name}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#061B40] via-[#0A2E6E] to-[#0051C6] p-4 text-white relative overflow-hidden shadow-sm shrink-0">
          <div className="relative z-10 max-w-[65%]">
            <p className="text-xs font-black tracking-tight leading-snug text-white">
              Explore<br />
              Innovate<br />
              <span className="text-blue-300">Create</span>
            </p>
          </div>
          <div className="absolute -right-2 -bottom-2 w-20 h-20 opacity-95 pointer-events-none">
            <Image
              src="/products/robot_car_stem_transparent.png"
              alt="Robot Kit"
              width={80}
              height={80}
              className="object-contain drop-shadow-md"
            />
          </div>
        </div>
      </>
    );

    return (
      <div className="flex-1 w-full h-full flex overflow-hidden min-h-0 bg-[#F4F7FB]">
        {/* ── Left Sidebar Navigation (Desktop lg+) ── */}
        <aside className="hidden lg:flex w-64 xl:w-72 h-full bg-white border-r border-slate-200/80 shrink-0 flex-col justify-between p-3.5 overflow-y-auto select-none">
          {sidebarContent}
        </aside>

        {/* ── Mobile Slide-Over Sidebar Drawer (< lg) ── */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white border-r border-slate-200/80 flex flex-col justify-between p-3.5 overflow-y-auto select-none shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* ── Main Section Container with Bottom Cart Bar ── */}
        <div className="flex-1 h-full min-w-0 relative flex flex-col overflow-hidden">
          {/* ── Main Content Area (Independent Scroll for Banners & Products) ── */}
          <main className="flex-1 h-full min-w-0 overflow-y-auto p-3 sm:p-6 pb-28 sm:pb-32 space-y-4 sm:space-y-6">
          {/* 1. Hero Banner Carousel — Live Synchronized with Website (Full-Bleed Edge-to-Edge, Zero Blank Space) */}
          <div
            onMouseEnter={() => setIsBannerPaused(true)}
            onMouseLeave={() => setIsBannerPaused(false)}
            className="relative w-full rounded-2xl overflow-hidden shadow-sm h-40 sm:h-48 md:h-52 lg:h-56 max-h-[240px] flex items-center bg-[#07132B] group select-none"
            aria-label="Prayog India Featured Robotics Showcase Banner"
          >
            {/* Animated Swipeable Carousel Track */}
            <div className="absolute inset-0 w-full h-full overflow-hidden">
              <AnimatePresence initial={false} custom={direction} mode="popLayout">
                <motion.div
                  key={activeBanner.id || currentSlide}
                  custom={direction}
                  variants={heroSlideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{
                    x: { type: "tween", ease: [0.16, 1, 0.3, 1], duration: 0.75 },
                    opacity: { duration: 0.4 },
                  }}
                  className="absolute inset-0 w-full h-full flex items-center justify-center select-none"
                >
                  {/* Full-Bleed Edge-to-Edge Banner Image (Eliminates Letterbox Blank/Blurred Space) */}
                  <Image
                    src={activeBanner.image}
                    alt={activeBanner.alt || "Prayog India Banner"}
                    width={1920}
                    height={640}
                    className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
                    draggable={false}
                  />

                  {/* Optional Text Overlay Layer (if configured in CMS) */}
                  {hasTextOverlay && (
                    <div className="absolute inset-0 z-20 w-full h-full px-6 sm:px-10 flex items-center bg-gradient-to-r from-black/60 via-black/25 to-transparent">
                      <div className="max-w-xl text-left space-y-1">
                        {(activeBanner.titlePrefix || activeBanner.titleHighlight) && (
                          <h1 className="text-base sm:text-2xl font-extrabold text-white tracking-tight leading-tight">
                            {activeBanner.titlePrefix}{" "}
                            {activeBanner.titleHighlight && (
                              <span className="text-[#FFC20E]">
                                {activeBanner.titleHighlight}
                              </span>
                            )}
                          </h1>
                        )}
                        {activeBanner.subtitle && (
                          <p className="text-[11px] sm:text-xs font-semibold text-blue-200">
                            {activeBanner.subtitle}
                          </p>
                        )}
                        {activeBanner.description && !isTextEmpty(activeBanner.description) && (
                          <p className="text-[11px] text-slate-200 line-clamp-1">
                            {activeBanner.description}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Hover Navigation Arrows */}
            {bannerCount > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    paginate(-1);
                  }}
                  aria-label="Previous Slide"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/85 hover:bg-white text-slate-800 shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs active:scale-90"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    paginate(1);
                  }}
                  aria-label="Next Slide"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/85 hover:bg-white text-slate-800 shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs active:scale-90"
                >
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </>
            )}

            {/* Carousel Indicator Dots */}
            {bannerCount > 1 && (
              <div className="absolute bottom-2.5 right-3 sm:right-5 flex items-center gap-1 z-30 bg-black/50 backdrop-blur-md px-2 py-0.5 rounded-full border border-white/10 shadow-xs">
                {heroBanners.map((slide, idx) => (
                  <button
                    key={slide.id}
                    onClick={() => goToSlide(idx)}
                    className={`transition-all duration-300 rounded-full cursor-pointer ${
                      currentSlide === idx
                        ? "w-4 sm:w-5 h-1 sm:h-1.5 bg-[#0070F3]"
                        : "w-1 sm:w-1.5 h-1 sm:h-1.5 bg-white/50 hover:bg-white/80"
                    }`}
                    aria-label={`Slide ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 2. Products Section */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-1.5 h-5 bg-[#0070F3] rounded-full inline-block" />
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {search.trim()
                    ? `Search Results for "${search}"`
                    : stockFilterMode === "IN_STOCK" && isAllSelected
                    ? `Available Products in ${rawStoreId.toUpperCase()}`
                    : isAllSelected
                    ? "All Catalog Products"
                    : selectedCategory}
                </h2>
              </div>

              {!isAllSelected && (
                <button
                  onClick={() => {
                    setSelectedCategory("All Products");
                    setSelectedSubcategory(null);
                    setSearch("");
                  }}
                  className="text-xs font-bold text-[#0070F3] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activeCategorySubcategories.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-2 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedSubcategory(null)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                    selectedSubcategory === null
                      ? "bg-[#0070F3] text-white border-[#0070F3] shadow-2xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  All {selectedCategory}
                </button>
                {activeCategorySubcategories.map((sub) => {
                  const active = selectedSubcategory === sub.name;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubcategory(active ? null : sub.name)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                        active
                          ? "bg-[#0070F3] text-white border-[#0070F3] shadow-2xs"
                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Product Cards Grid */}
            {loadingProducts && productsList.length === 0 ? (
              <KioskGridSkeleton count={8} />
            ) : filteredProducts.length === 0 ? (
              <div className="py-10 px-4 text-center text-slate-400 space-y-3">
                <Package className="w-12 h-12 mx-auto opacity-40" />
                <div>
                  <p className="font-bold text-sm text-slate-700">
                    {stockFilterMode === "IN_STOCK" && availableInStoreCount === 0
                      ? `No in-stock inventory allocated to ${store.name} yet`
                      : "No products found"}
                  </p>
                  <p className="text-xs mt-1 text-slate-500">
                    {stockFilterMode === "IN_STOCK" && availableInStoreCount === 0
                      ? "Ask your Super Admin or Store Manager to add inward stock or approve a transfer to this store."
                      : "Try another keyword, select a different category, or view all catalog items."}
                  </p>
                </div>
                {stockFilterMode === "IN_STOCK" && productsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStockFilterMode("ALL")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    View Full Store Catalog ({productsList.length})
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                {filteredProducts.map((p) => {
                  const storeStock = typeof p.stock === "number" ? p.stock : 0;
                  return (
                    <ProductCard
                      key={p.id}
                      product={p}
                      quantity={getQty(p.id)}
                      availableStock={storeStock}
                      storeName={store.shortName}
                      accentColor={store.accentColor}
                      onAdd={() => addToCart(p, undefined, 1)}
                      onRemove={() => removeFromCart(p)}
                      onOpenDetail={() => setShowProductDetail(p)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </main>

        {/* ── Persistent Floating Bottom Cart Bar (Always visible inside real viewport with safe-area padding) ── */}
        {view === "browse" && cartCount > 0 && (
          <aside
            aria-label="Kiosk Floating Cart"
            className="shrink-0 sticky bottom-0 inset-x-0 z-40 px-2.5 sm:px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-slate-100 via-slate-100/95 to-transparent pointer-events-none"
          >
            <div className="pointer-events-auto bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.12)] px-3 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-4 transition-all animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
              {/* Left: Cart Icon + My Cart & Item Count */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <div className="relative">
                  <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6 text-[#0A2558] stroke-[2]" />
                  <span className="absolute -top-2 -right-2 bg-[#EF4444] text-white text-[9.5px] sm:text-[10px] font-black w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full flex items-center justify-center shadow-xs ring-2 ring-white">
                    {cartCount}
                  </span>
                </div>
                <div className="flex flex-col text-left">
                  <span className="hidden sm:inline font-extrabold text-slate-900 text-sm sm:text-base leading-tight">
                    My Cart
                  </span>
                  <span className="text-[11px] sm:text-xs text-slate-500 sm:text-slate-400 font-semibold sm:font-medium leading-tight whitespace-nowrap">
                    {cartCount} {cartCount === 1 ? "Item" : "Items"}
                  </span>
                </div>
              </div>

              {/* Divider */}
              <div className="h-7 sm:h-8 w-px bg-slate-200 shrink-0 mx-0.5 sm:mx-3" />

              {/* Center: Total Amount */}
              <div className="flex flex-col text-left mr-auto min-w-0">
                <span className="text-[10px] sm:text-xs text-slate-400 font-medium leading-tight whitespace-nowrap">
                  <span className="sm:hidden">Total</span>
                  <span className="hidden sm:inline">Total Amount</span>
                </span>
                <span className="font-black text-sm sm:text-lg text-[#0070F3] leading-tight mt-0.5 tabular-nums whitespace-nowrap">
                  ₹{grandTotal.toLocaleString("en-IN")}
                </span>
              </div>

              {/* Right: View Cart Button */}
              <button
                onClick={() => setView("cart")}
                className="bg-[#0070F3] hover:bg-blue-600 active:scale-95 text-white font-bold text-xs sm:text-sm px-3.5 sm:px-7 py-2 sm:py-3 rounded-xl shadow-xs flex items-center gap-1.5 sm:gap-2 transition cursor-pointer shrink-0 whitespace-nowrap"
              >
                <span>View Cart</span>
                <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
              </button>
            </div>
          </aside>
        )}
      </div>
      </div>
    );
  };

  const handleApplyCoupon = () => {
    const code = couponCode.trim().toUpperCase();
    if (code === "PRAYOG10") {
      setCouponDiscount(Math.round(subtotal * 0.1));
      setAppliedCoupon("PRAYOG10");
    } else if (code === "STORE50") {
      setCouponDiscount(Math.min(subtotal, 50));
      setAppliedCoupon("STORE50");
    } else {
      alert("Invalid coupon code. Try PRAYOG10 for 10% discount.");
    }
  };

  const renderCartView = () => (
    <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
      {/* Backdrop */}
      <div
        onClick={() => setView("browse")}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      />

      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between border-l border-slate-100 animate-in slide-in-from-right duration-300 z-10">
        {/* Cart Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#00AEEF]/10 flex items-center justify-center">
              <ShoppingCart className="w-4 h-4 text-[#00AEEF]" />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Your Cart
              </h2>
              <span className="bg-[#00AEEF]/10 text-[#0077B6] text-[11px] font-bold px-2 py-0.5 rounded-full">
                {cartCount} {cartCount === 1 ? "item" : "items"}
              </span>
            </div>
          </div>
          <button
            onClick={() => setView("browse")}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40">
          {cart.length === 0 ? (
            <div className="text-center py-20 text-slate-400 space-y-3">
              <ShoppingCart className="w-12 h-12 mx-auto stroke-1 text-slate-300" />
              <p className="text-sm font-bold text-slate-600">
                Your cart is currently empty
              </p>
              <button
                onClick={() => setView("browse")}
                className="mt-2 bg-[#00AEEF] text-white text-xs font-black px-5 py-2.5 rounded-full shadow-md hover:bg-[#0096D6] transition-all cursor-pointer"
              >
                Browse Store Products
              </button>
            </div>
          ) : (
            evaluatedCartLines.map(({ item, eval: ev }) => (
              <div
                key={item.product.id}
                className={`p-3.5 rounded-2xl border transition-all space-y-3 ${
                  ev.isBelowFloor
                    ? "bg-rose-50/70 border-rose-300 shadow-xs"
                    : "bg-white border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl bg-slate-50 p-1.5 border border-slate-100 shrink-0 relative overflow-hidden">
                    <Image
                      src={item.product.image}
                      alt={item.product.name}
                      fill
                      sizes="56px"
                      className="object-contain"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-[13px] font-semibold text-slate-900 line-clamp-1 leading-snug">
                        {item.product.name}
                      </h4>
                      <button
                        onClick={() => deleteFromCart(item.product.id)}
                        className="p-1 -mt-0.5 -mr-1 text-slate-300 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                        title="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10.5px] tabular-nums">
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                        List ₹{ev.listPrice.toLocaleString("en-IN")}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                        Buy ₹{ev.purchasePrice.toLocaleString("en-IN")}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-[#005CA9] font-semibold">
                        Floor ₹{ev.floorPrice.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Discount control + Quantity + Line Total */}
                <div className="flex items-end justify-between gap-3 pt-2.5 border-t border-slate-100">
                  <div className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Discount
                    </span>
                    <DiscountSyncInputs
                      listPrice={ev.listPrice}
                      floorPrice={ev.floorPrice}
                      discountPct={lineDiscounts[item.product.id] ?? 0}
                      discountAmountPerUnit={ev.discountAmountPerUnit}
                      maxAllowedDiscountPct={ev.maxAllowedDiscountPct}
                      isBelowFloor={ev.isBelowFloor}
                      onChangeDiscountPct={(pct) =>
                        handleUpdateLineDiscount(item.product.id, String(pct))
                      }
                    />
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="inline-flex items-center h-7 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                      <button
                        onClick={() => removeFromCart(item.product)}
                        className="w-6 h-full flex items-center justify-center text-slate-500 hover:bg-white hover:text-slate-900 rounded-md cursor-pointer active:scale-95 transition-colors"
                        aria-label="Decrease"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold px-2 text-slate-900 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => addToCart(item.product)}
                        className="w-6 h-full flex items-center justify-center text-slate-500 hover:bg-white hover:text-slate-900 rounded-md cursor-pointer active:scale-95 transition-colors"
                        aria-label="Increase"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="text-right leading-tight">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        ₹{ev.lineSellingTotal.toLocaleString("en-IN")}
                        {ev.discountPct > 0 && (
                          <span className="ml-1 text-[10px] font-medium text-slate-400">
                            @₹{ev.discountedUnitPrice.toLocaleString("en-IN")}
                          </span>
                        )}
                      </div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums ${
                          ev.lineNetProfit >= 0
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-600"
                        }`}
                      >
                        Profit ₹{ev.lineNetProfit.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>

                {ev.isBelowFloor && (
                  <div className="flex items-center justify-between gap-2 bg-rose-100/80 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 text-[11px] font-semibold">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      ₹{ev.discountedUnitPrice.toLocaleString("en-IN")} is below floor ₹{ev.floorPrice.toLocaleString("en-IN")}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateLineDiscount(
                          item.product.id,
                          String(ev.maxAllowedDiscountPct),
                        )
                      }
                      className="underline font-bold cursor-pointer hover:text-rose-950"
                    >
                      Reset
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Cart Footer */}
        {cart.length > 0 && (
          <div className="px-5 pt-4 pb-5 border-t border-slate-100 bg-white space-y-3 shrink-0 shadow-[0_-4px_20px_rgba(15,23,42,0.04)]">
            {/* Coupon Code Input */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Enter coupon code"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="flex-1 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs uppercase font-medium tracking-wide placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-[#00AEEF] transition-colors"
              />
              <button
                onClick={handleApplyCoupon}
                className="bg-slate-900 text-white text-xs font-semibold px-4 py-2 rounded-xl hover:bg-[#00AEEF] transition-colors cursor-pointer shrink-0"
              >
                Apply
              </button>
            </div>

            {appliedCoupon && (
              <p className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Coupon {appliedCoupon}{" "}
                applied (−₹{couponDiscount.toLocaleString("en-IN")})
              </p>
            )}

            {/* Calculations Breakdown */}
            <div className="space-y-1.5 text-xs pt-0.5 tabular-nums">
              {totalDiscountAmount > 0 && (
                <div className="flex justify-between text-amber-700 font-semibold">
                  <span>Negotiated Discount</span>
                  <span>−₹{totalDiscountAmount.toLocaleString("en-IN")}</span>
                </div>
              )}
              <div className="flex justify-between font-medium">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-semibold text-slate-900">
                  ₹{subtotal.toLocaleString("en-IN")}
                </span>
              </div>
              {couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Coupon Discount</span>
                  <span>−₹{couponDiscount.toLocaleString("en-IN")}</span>
                </div>
              )}
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">
                  GST (18% Included) · Store Pickup
                </span>
                <span className="text-emerald-600 font-semibold">Free Handover</span>
              </div>

              <div
                className={`flex justify-between items-center rounded-xl px-3 py-1.5 text-[11px] font-semibold ${
                  totalEstimatedProfit >= 0
                    ? "bg-emerald-50/80 text-emerald-700"
                    : "bg-rose-50 text-rose-600"
                }`}
              >
                <span>Est. Order Profit</span>
                <span>₹{totalEstimatedProfit.toLocaleString("en-IN")}</span>
              </div>

              <div className="flex justify-between items-baseline font-bold text-base text-slate-900 pt-2 border-t border-slate-100">
                <span>Total</span>
                <span className="text-lg text-[#00AEEF]">
                  ₹{finalTotal.toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            {approvalFeedback && (
              <div
                className={`p-2.5 rounded-xl text-[11px] font-semibold border ${
                  approvalFeedback.type === "success"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
              >
                {approvalFeedback.message}
              </div>
            )}

            {belowFloorLines.length > 0 && !activeApprovalId && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 space-y-2 text-[11px]">
                <div className="flex items-start gap-1.5 text-rose-800 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {belowFloorLines.length} item(s) below floor price. Adjust discount or request Super Admin approval.
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {submittedApprovalId ? (
                    <button
                      type="button"
                      disabled={checkingApproval}
                      onClick={() => void handleCheckApprovalStatus()}
                      className="flex-1 bg-[#005CA9] hover:bg-[#004A87] disabled:opacity-60 text-white font-bold py-1.5 rounded-lg text-[10px] cursor-pointer"
                    >
                      {checkingApproval ? "Checking..." : "Check Approval Status"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setApprovalModalOpen(true)}
                      className="flex-1 bg-slate-900 hover:bg-black text-white font-bold py-1.5 rounded-lg text-[10px] cursor-pointer"
                    >
                      Request Approval
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedApprovalId(null);
                      handleResetAllDiscountsToFloor();
                    }}
                    className="px-3 bg-white border border-slate-200 text-slate-700 font-bold py-1.5 rounded-lg text-[10px] cursor-pointer"
                  >
                    Reset All
                  </button>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => setView("browse")}
                className="border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 py-3 rounded-xl font-semibold text-xs text-center transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
              <button
                disabled={belowFloorLines.length > 0 && !activeApprovalId}
                onClick={() => setView("checkout")}
                className="bg-[#00AEEF] hover:bg-[#0096D6] disabled:bg-slate-200 disabled:text-slate-400 text-white py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-center transition-all shadow-sm shadow-[#00AEEF]/25 flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>Checkout</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-400 pt-0.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Pan-India Dispatch · 100% Genuine</span>
            </div>
          </div>
        )}
      </div>

      {/* Super Admin Discount Approval Modal */}
      {approvalModalOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Request Super Admin Approval
                </h3>
                <p className="text-[11px] text-slate-500">
                  Below-floor discount needs one-time Super Admin approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalModalOpen(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
              {belowFloorLines.map(({ item, eval: ev }) => (
                <div key={item.product.id} className="flex justify-between gap-2">
                  <span className="font-bold text-slate-800 truncate">
                    {item.product.name} (×{item.quantity})
                  </span>
                  <span className="font-bold text-rose-700 shrink-0">
                    ₹{ev.discountedUnitPrice} &lt; Floor ₹{ev.floorPrice}
                  </span>
                </div>
              ))}
            </div>
            <form onSubmit={handleSubmitApprovalRequest} className="space-y-3">
              <textarea
                rows={3}
                required
                value={approvalReason}
                onChange={(e) => setApprovalReason(e.target.value)}
                placeholder="Reason (e.g. regular client, bulk order)..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-[#00AEEF]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApprovalModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingApproval}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submittingApproval ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  const renderCheckoutView = () => (
    <div className="flex-1 overflow-y-auto bg-slate-50/50 py-6 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-4">
        {/* Top Header Card */}
        <div className="flex items-center justify-between pb-1">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              Your Details &amp; Payment
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Quick walk-in billing details for counter fulfillment
            </p>
          </div>
          <button
            onClick={() => setView("cart")}
            className="text-xs font-bold text-[#00AEEF] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Edit Cart</span>
          </button>
        </div>

        {/* Customer Information Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3.5 shadow-2xs">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <User className="w-4 h-4 text-[#00AEEF]" />
            <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider">
              Customer Information
            </h3>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Order Channel
            </label>
            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
              {(
                [
                  { id: "WALK_IN", label: "Walk-in", Icon: Store },
                  { id: "B2B", label: "B2B", Icon: ShoppingBag },
                  { id: "PHONE_CALL", label: "Phone Call", Icon: Phone },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSalesChannel(id)}
                  className={`flex items-center justify-center gap-1 py-2 rounded-xl border transition-colors cursor-pointer ${
                    salesChannel === id
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Om Kumar"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#00AEEF] transition-all"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Mobile Number <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="10-digit number"
                maxLength={10}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#00AEEF] transition-all"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Email Address{" "}
                <span className="text-slate-400 font-normal">(for e-bill)</span>
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="name@email.com"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#00AEEF] transition-all"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Customer GSTIN{" "}
                <span className="text-slate-400 font-normal">(optional for B2B)</span>
              </label>
              <input
                type="text"
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                placeholder="e.g. 20ABCDE1234F1Z5"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#00AEEF] transition-all"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Notes / Requirements{" "}
                <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Pack with 9V battery connector"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#00AEEF] transition-all"
              />
            </div>
          </div>
        </div>

        {/* Payment Method Selector */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Banknote className="w-4 h-4 text-[#00AEEF]" />
            <h3 className="text-xs font-black uppercase text-slate-800 tracking-wider">
              Payment Method
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  value: "CASH",
                  label: "Cash",
                  sub: "Counter tender",
                  icon: Banknote,
                  color: "#059669",
                },
                {
                  value: "UPI",
                  label: "UPI / QR",
                  sub: "Instant UPI",
                  icon: QrCode,
                  color: "#7C3AED",
                },
                {
                  value: "CARD",
                  label: "Card",
                  sub: "POS swipe / tap",
                  icon: CreditCard,
                  color: "#2563EB",
                },
                {
                  value: "BANK_TRANSFER",
                  label: "Bank Transfer",
                  sub: "NEFT / IMPS / RTGS",
                  icon: Building2,
                  color: "#0F766E",
                },
                {
                  value: "SPLIT",
                  label: "Split Payment",
                  sub: "Combine modes",
                  icon: FileText,
                  color: "#D97706",
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const isSelected = paymentMethod === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`p-3 rounded-xl border-2 transition-all flex items-start gap-2.5 text-left cursor-pointer active:scale-95 ${
                    isSelected
                      ? "border-current bg-emerald-50/40 shadow-xs"
                      : "border-slate-200 hover:border-slate-300 bg-slate-50/50"
                  }`}
                  style={
                    isSelected
                      ? { borderColor: opt.color, background: `${opt.color}0D` }
                      : undefined
                  }
                >
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ background: isSelected ? opt.color : "#E2E8F0" }}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${isSelected ? "text-white" : "text-slate-600"}`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900">
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-slate-500 font-medium">
                      {opt.sub}
                    </div>
                    {isSelected && (
                      <div
                        className="text-[9px] font-black uppercase tracking-wider mt-0.5"
                        style={{ color: opt.color }}
                      >
                        Selected ✓
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {paymentMethod === "SPLIT" ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
              {(["cash", "upi", "card", "bankTransfer"] as const).map((leg) => (
                <div key={leg}>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    {leg === "bankTransfer" ? "Bank" : leg.toUpperCase()} (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={splitBreakdown[leg]}
                    onChange={(e) =>
                      setSplitBreakdown((prev) => ({
                        ...prev,
                        [leg]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold"
                  />
                </div>
              ))}
            </div>
          ) : paymentMethod !== "CASH" ? (
            <div className="pt-2">
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder={`${paymentMethod} Transaction ID / UTR (optional)`}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
          ) : null}
        </div>

        {/* Order Summary & Price Box */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-700 pb-1.5 border-b border-slate-100">
            <span>Order Summary</span>
            <span className="text-slate-400 font-mono text-[11px]">
              {cartCount} items
            </span>
          </div>

          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1 text-xs">
            {cart.map((item) => (
              <div
                key={item.product.id}
                className="flex justify-between items-center text-slate-600"
              >
                <span className="truncate max-w-[280px] font-medium">
                  {item.product.name} × {item.quantity}
                </span>
                <span className="font-bold text-slate-900 shrink-0 ml-2">
                  ₹
                  {(item.product.price * item.quantity).toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span>₹{subtotal.toLocaleString("en-IN")}</span>
            </div>
            {couponDiscount > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold">
                <span>Coupon Discount</span>
                <span>-₹{couponDiscount.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>In-Store GST &amp; Local Dispatch</span>
              <span className="text-emerald-600 font-bold">Included</span>
            </div>
            <div className="flex justify-between font-black text-sm text-slate-900 pt-1.5 border-t border-slate-100">
              <span>Payable Amount</span>
              <span className="text-[#00AEEF] text-base">
                ₹{finalTotal.toLocaleString("en-IN")}
              </span>
            </div>
          </div>
        </div>

        {checkoutError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-bold text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{checkoutError}</span>
          </div>
        )}

        {/* Validation Error Message */}
        {(!customerName.trim() || !customerPhone.trim()) && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-bold text-amber-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Please enter Customer Name and 10-digit Mobile Number to place the
              order.
            </span>
          </div>
        )}

        {/* Submission Button */}
        <div className="pt-3 pb-12 flex flex-col items-center justify-center">
          <OrderTruckButton
            defaultText={submitting ? "Processing..." : "Complete Order"}
            successText="Order Placed"
            disabled={
              submitting || !customerName.trim() || !customerPhone.trim()
            }
            onClick={() => {
              handleSubmitOrder();
            }}
          />
          <span className="text-[11px] text-slate-400 mt-2.5 font-medium">
            Commits atomic inventory deduction &amp; generates official GST invoice
          </span>
        </div>
      </div>
    </div>
  );

  const handleStartNewSession = () => {
    setCart([]);
    setLineDiscounts({});
    setActiveApprovalId(null);
    setSubmittedApprovalId(null);
    setApprovalFeedback(null);
    setSalesChannel("WALK_IN");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setCustomerGstin("");
    setPaymentReference("");
    setSplitBreakdown({ cash: 0, upi: 0, card: 0, bankTransfer: 0 });
    setCheckoutError("");
    setNotes("");
    setCouponCode("");
    setCouponDiscount(0);
    setAppliedCoupon(null);
    setCompletedSession(null);
    setCompletedBillOrder(null);
    setShowInvoiceModal(false);
    setView("browse");
  };

  const renderSuccessView = () => (
    <div className="h-full w-full relative">
      <RoboticOrderSuccess
        session={completedSession}
        store={store}
        onReset={handleStartNewSession}
        onViewInvoice={completedBillOrder ? () => setShowInvoiceModal(true) : undefined}
        invoiceLabel={completedBillOrder?.invoiceNo || completedBillOrder?.orderNumber}
      />
      {showInvoiceModal && completedBillOrder && (
        <ProfessionalBillModal
          order={completedBillOrder}
          onClose={() => setShowInvoiceModal(false)}
          showThermalFormats={true}
        />
      )}
    </div>
  );

  if (checkingAuth) {
    return <KioskGridSkeleton count={8} />;
  }


  // ── 1. KIOSK LOCKED: Store Manager Setup & Login Form (Shared StaffPortalLoginForm) ──
  if (!isDeviceUnlocked) {
    return (
      <StaffPortalLoginForm
        badgeIcon={<Tablet className="w-3.5 h-3.5 text-[#FFC20E]" />}
        badgeText={`${store.shortName} · In-Store Kiosk`}
        branchSubtext={
          <>
            Assigned Store:{" "}
            <span className="font-bold text-slate-200">{store.city}</span>
          </>
        }
        subtitle="DEVICE AUTHENTICATION REQUIRED FOR KIOSK."
        username={kioskUsername}
        onUsernameChange={setKioskUsername}
        usernamePlaceholder={`KIOSK USERNAME (E.G. ${storeId.toUpperCase()}_KIOSK)`}
        password={kioskPassword}
        onPasswordChange={setKioskPassword}
        passwordPlaceholder="DEVICE SECURITY PASSWORD"
        submitLabel="UNLOCK KIOSK FOR CUSTOMERS"
        loadingLabel="UNLOCKING TERMINAL..."
        loading={loginLoading}
        error={loginError}
        onSubmit={handleUnlockKiosk}
        forgotPasswordHref="/staff/forgot-password"
      />
    );
  }

  // ── 2. KIOSK UNLOCKED: Customer Shopping Screen ──
  return (
    <div
      className="fixed inset-0 h-[100dvh] max-h-[100dvh] w-full overflow-hidden bg-slate-100 flex flex-col select-none"
      style={{ "--accent": store.accentColor } as React.CSSProperties}
    >
      <KioskHeader
        store={store}
        view={view}
        search={search}
        setSearch={setSearch}
        products={stockScopedProducts}
        onSelectProduct={(p) => setShowProductDetail(p)}
        onBack={() => setView(view === "checkout" ? "cart" : "browse")}
        onLock={handleLockKiosk}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        staffName={staffUser?.name}
        onOpenProfile={() => router.push(`/walk-in/${store.id}/profile`)}
      />

      <SalesmanProfileDrawer
        isOpen={showProfileDrawer}
        onClose={() => setShowProfileDrawer(false)}
        staffUser={staffUser}
        storeName={store.name}
        storeId={rawStoreId}
        onLogout={handleLockKiosk}
        onProceedWithApproval={(approval) => {
          const nextCart: KioskCartItem[] = [];
          const nextDiscounts: Record<string, number> = {};
          for (const it of approval.items) {
            const match = productsList.find((p) => p.id === it.productId);
            if (!match) continue;
            nextCart.push({ product: match, quantity: it.quantity });
            nextDiscounts[match.id] = it.discountPct;
          }
          if (nextCart.length === 0) {
            alert("Approved product(s) are not available in this store catalog right now.");
            return;
          }
          setCart(nextCart);
          setLineDiscounts(nextDiscounts);
          if (
            approval.salesChannel === "WALK_IN" ||
            approval.salesChannel === "B2B" ||
            approval.salesChannel === "PHONE_CALL"
          ) {
            setSalesChannel(approval.salesChannel);
          }
          if (approval.customerName && approval.customerName !== "Walk-in Customer") {
            setCustomerName(approval.customerName);
          }
          setActiveApprovalId(approval.id);
          setSubmittedApprovalId(null);
          setApprovalFeedback({
            type: "success",
            message: `Approved by Super Admin (#${approval.id.slice(-6).toUpperCase()}) — Checkout unlocked!`,
          });
          setShowProfileDrawer(false);
          setView("checkout");
        }}
        onViewInvoice={(order) => setProfileInvoiceOrder(order)}
      />

      {profileInvoiceOrder && (
        <ProfessionalBillModal
          order={profileInvoiceOrder}
          onClose={() => setProfileInvoiceOrder(null)}
          showThermalFormats={true}
        />
      )}

      <div className="flex-1 min-h-0 h-full flex flex-col overflow-hidden relative">
        {renderBrowseView()}
        {view === "cart" && renderCartView()}
        {view === "checkout" && (
          <div className="absolute inset-0 bg-slate-100 z-50 flex flex-col">
            {renderCheckoutView()}
          </div>
        )}
        {view === "success" && (
          <div className="absolute inset-0 bg-[#E4ECFA] z-50 flex flex-col overflow-y-auto">
            {renderSuccessView()}
          </div>
        )}
      </div>

      {/* ── Full Multiple Images, Video & 360° View Modal ── */}
      {showProductDetail && (
        <QuickViewModal
          product={showProductDetail}
          storeId={storeId}
          isWalkIn={true}
          onClose={() => setShowProductDetail(null)}
          onAddToCart={(prod, variantId, qty) => {
            addToCart(prod, variantId, qty || 1);
          }}
          onBuyNow={(prod, variantId, qty) => {
            addToCart(prod, variantId, qty || 1);
            setShowProductDetail(null);
            setView("cart");
          }}
        />
      )}

      {/* ── Top Floating Stock Limit Pill Popup ── */}
      <AnimatePresence>
        {showStockPopup.visible && (
          <aside
            aria-live="polite"
            className="fixed top-6 sm:top-8 left-1/2 -translate-x-1/2 z-[100] pointer-events-auto select-none"
            onClick={() => setShowStockPopup((prev) => ({ ...prev, visible: false }))}
          >
            <motion.div
              initial={{ opacity: 0, y: -24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.94 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="bg-white rounded-2xl shadow-[0_12px_38px_-6px_rgba(0,0,0,0.16),0_4px_16px_rgba(0,0,0,0.06)] border border-slate-200/90 px-6 py-3.5 flex items-center gap-3.5 whitespace-nowrap cursor-pointer hover:shadow-md transition-shadow"
            >
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#EF4444] flex items-center justify-center shrink-0 shadow-xs text-white">
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3.5] text-white" />
              </div>
              <span className="text-[14px] sm:text-[15px] font-bold text-slate-900 tracking-tight font-sans">
                {showStockPopup.limit <= 0
                  ? `This item is currently out of stock at ${store.shortName}.`
                  : `Only ${showStockPopup.limit} units available in stock`}
              </span>
            </motion.div>
          </aside>
        )}
      </AnimatePresence>
      {/* Custom In-App Lock & Logout Confirmation Modal */}
      <ConfirmLogoutModal
        open={showLockConfirm}
        loading={lockingOut}
        title="Lock & Sign Out?"
        description="This will lock the store terminal. You will need to log in again to resume billing."
        confirmLabel="Lock & Logout"
        loadingLabel="Locking..."
        onCancel={() => setShowLockConfirm(false)}
        onConfirm={() => void confirmLockKiosk()}
      />
    </div>
  );
}
