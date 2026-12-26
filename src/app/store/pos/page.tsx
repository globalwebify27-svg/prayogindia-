"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  CreditCard,
  Banknote,
  QrCode,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  RefreshCw,
  Store,
  User,
  Percent,
  FileText,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Package,
  Phone,
  ShoppingBag,
  X,
} from "lucide-react";
import { PRODUCTS, Product } from "@/data/mockData";
import { STORES, StoreId } from "@/data/storeConfig";
import { ProfessionalBillModal } from "@/components/invoice/ProfessionalBillModal";
import type { CategoryTreeItem } from "@/lib/categoryResolver";
import { evaluateLineDiscount, roundMoney } from "@/lib/discountGuard";
import { DiscountSyncInputs } from "@/components/pos/DiscountSyncInputs";

interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
}

function createPosIdempotencyKey(): string {
  return `POS-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function StorePOSPage() {
  const [storeCode, setStoreCode] = useState("PATNA");
  const [storeName, setStoreName] = useState("Patna Branch");
  const [inventoryList, setInventoryList] = useState<
    Array<Product & { localStock?: number; availableQuantity?: number; quantity?: number }>
  >([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedSubcategory, setSelectedSubcategory] = useState("All");
  const [canonicalCategories, setCanonicalCategories] = useState<string[]>([]);
  const [canonicalCategoryTree, setCanonicalCategoryTree] = useState<CategoryTreeItem[]>([]);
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
  const [stockView, setStockView] = useState<"IN_STOCK" | "ALL">("IN_STOCK");

  // Customer & Bill Details
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<
    "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "SPLIT"
  >("UPI");
  const [splitBreakdown, setSplitBreakdown] = useState({
    cash: 0,
    upi: 0,
    card: 0,
    bankTransfer: 0,
  });
  const [paymentReference, setPaymentReference] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const idempotencyKeyRef = useRef<string>("");
  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createPosIdempotencyKey();
    }
  }, []);
  const [notes, setNotes] = useState("");

  // Completed Invoice Modal State
  const [completedOrder, setCompletedOrder] = useState<Record<string, unknown> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  // Load Store Products & Stock – uses the inventory API which enforces staff store isolation
  const loadStoreData = async (overrideStore?: string) => {
    setLoading(true);
    try {
      const target = (overrideStore || storeCode || "PATNA").toUpperCase();
      const [res, catRes] = await Promise.all([
        fetch(`/api/store/inventory?storeId=${encodeURIComponent(target)}`, {
          cache: "no-store",
        }),
        fetch(`/api/pos/products?storeId=${encodeURIComponent(target)}`, {
          cache: "no-store",
        }).catch(() => null),
      ]);
      const data = await res.json();
      if (data.success) {
        const resolvedStore = overrideStore || data.store || target;
        setStoreCode(resolvedStore.toUpperCase());
        setInventoryList(data.data.items || []);
        const sMeta = STORES[((resolvedStore).toLowerCase() as StoreId)] || STORES.patna || STORES.ranchi;
        setStoreName(sMeta.name);
      }
      if (catRes && catRes.ok) {
        const catJson = await catRes.json();
        if (Array.isArray(catJson?.categories)) {
          setCanonicalCategories(
            catJson.categories.filter(
              (c: unknown): c is string => typeof c === "string" && c.trim().length > 0,
            ),
          );
        }
        if (Array.isArray(catJson?.categoryTree)) {
          setCanonicalCategoryTree(catJson.categoryTree);
        }
        if (Array.isArray(catJson?.products)) {
          const pricingMap: Record<
            string,
            {
              purchasePrice: number | null;
              minSellingPrice: number | null;
              maxDiscountPct: number | null;
            }
          > = {};
          for (const item of catJson.products as Array<{
            id: string;
            purchasePrice?: number | null;
            minSellingPrice?: number | null;
            maxDiscountPct?: number | null;
          }>) {
            if (!item?.id) continue;
            pricingMap[item.id] = {
              purchasePrice:
                typeof item.purchasePrice === "number" ? item.purchasePrice : null,
              minSellingPrice:
                typeof item.minSellingPrice === "number" ? item.minSellingPrice : null,
              maxDiscountPct:
                typeof item.maxDiscountPct === "number" ? item.maxDiscountPct : null,
            };
          }
          setProductPricingMeta(pricingMap);
        }
      }
    } catch {
      // Fallback to local catalog
      setInventoryList(PRODUCTS.map((p) => ({ ...p, localStock: p.stock || 25 })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // First: load staff session to get the authoritative store assignment
    fetch("/api/staff/auth/me")
      .then((r) => r.json())
      .then((d) => {
        const assigned = (d.success && d.user?.storeCode
          ? d.user.storeCode
          : "PATNA"
        ).toUpperCase();
        setStoreCode(assigned);
        const sMeta = STORES[(assigned.toLowerCase() as StoreId)] || STORES.patna || STORES.ranchi;
        setStoreName(sMeta.name);
        void loadStoreData(assigned);
      })
      .catch(() => {
        void loadStoreData("PATNA");
      });
  }, []);

  const getItemStock = (p: (typeof inventoryList)[number]) =>
    p.localStock ?? p.availableQuantity ?? p.quantity ?? 0;

  const inStockCount = inventoryList.filter((p) => getItemStock(p) > 0).length;

  const baseStockList =
    stockView === "IN_STOCK"
      ? inventoryList.filter((p) => getItemStock(p) > 0)
      : inventoryList;

  // Filter products by store availability, search, canonical parent category, and subcategory
  const filteredProducts = baseStockList
    .filter((p) => {
      const q = search.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.category?.toLowerCase().includes(q) ||
        p.subcategory?.toLowerCase().includes(q);
      const matchesCat =
        selectedCategory === "All" ||
        p.category?.toLowerCase() === selectedCategory.toLowerCase();
      const matchesSub =
        selectedSubcategory === "All" ||
        (p.subcategory || "").toLowerCase() === selectedSubcategory.toLowerCase();
      return matchesSearch && matchesCat && matchesSub;
    })
    .sort((a, b) => {
      const aStock = getItemStock(a);
      const bStock = getItemStock(b);
      if ((aStock > 0) !== (bStock > 0)) return bStock > 0 ? 1 : -1;
      return (a.name || "").localeCompare(b.name || "");
    });

  const categories = [
    "All",
    ...Array.from(
      new Set([
        ...canonicalCategories,
        ...canonicalCategoryTree.map((c) => c.name),
        ...inventoryList.map((p) => p.category).filter((c): c is string => Boolean(c)),
      ]),
    ).sort((a, b) => a.localeCompare(b)),
  ];

  const treeSubcategories =
    selectedCategory === "All"
      ? []
      : (canonicalCategoryTree
          .find((c) => c.name.toLowerCase() === selectedCategory.toLowerCase())
          ?.subcategories?.map((s) => s.name) || []);

  const subcategories =
    selectedCategory === "All"
      ? []
      : Array.from(
          new Set([
            ...treeSubcategories,
            ...inventoryList
              .filter(
                (p) =>
                  p.category?.toLowerCase() === selectedCategory.toLowerCase() &&
                  p.subcategory,
              )
              .map((p) => String(p.subcategory)),
          ]),
        ).sort((a, b) => a.localeCompare(b));

  // Cart operations
  const addToCart = (product: Product, stockLimit: number = 999) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= stockLimit) {
          alert(`Maximum stock available in ${storeCode} store is ${stockLimit} units.`);
          return prev;
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [...prev, { product, quantity: 1, unitPrice: product.price }];
    });
  };

  const updateQuantity = (productId: string, delta: number, stockLimit: number = 999) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id === productId) {
            const newQty = i.quantity + delta;
            if (newQty > stockLimit) {
              alert(`Only ${stockLimit} units available in ${storeCode} store.`);
              return i;
            }
            if (newQty <= 0) {
              setLineDiscounts((d) => {
                if (!(productId in d)) return d;
                const next = { ...d };
                delete next[productId];
                return next;
              });
              setActiveApprovalId(null);
              return null;
            }
            return { ...i, quantity: newQty };
          }
          return i;
        })
        .filter(Boolean) as CartItem[],
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
    setLineDiscounts((d) => {
      if (!(productId in d)) return d;
      const next = { ...d };
      delete next[productId];
      return next;
    });
    setActiveApprovalId(null);
  };

  const handleUpdateLineDiscount = (productId: string, pct: number) => {
    setLineDiscounts((prev) => ({ ...prev, [productId]: pct }));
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

  const clearCart = () => {
    setCart([]);
    setLineDiscounts({});
    setActiveApprovalId(null);
    setSubmittedApprovalId(null);
    setApprovalFeedback(null);
    setSalesChannel("WALK_IN");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setDiscountPercent(0);
    setNotes("");
  };

  // Calculations (same shared floor guard & profit logic as walk-in kiosk)
  const evaluatedCartLines = cart.map((item) => {
    const meta = productPricingMeta[item.product.id];
    const evalResult = evaluateLineDiscount({
      listPrice: item.unitPrice,
      discountPct: lineDiscounts[item.product.id] ?? 0,
      quantity: item.quantity,
      purchasePrice: meta?.purchasePrice ?? null,
      minSellingPrice: meta?.minSellingPrice ?? null,
    });
    return { item, eval: evalResult };
  });
  const belowFloorLines = evaluatedCartLines.filter((l) => l.eval.isBelowFloor);
  const totalNegotiatedDiscount = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineDiscountTotal, 0),
  );
  const totalEstimatedProfit = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineNetProfit, 0),
  );
  const rawSubtotal = roundMoney(
    evaluatedCartLines.reduce((s, l) => s + l.eval.lineSellingTotal, 0),
  );
  const discountAmount = 0;
  const gstAmount = Math.round(rawSubtotal * 0.18 / 1.18);
  const grandTotal = rawSubtotal; // Inclusive retail pricing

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

  // Complete Order
  const handleCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    if (belowFloorLines.length > 0 && !activeApprovalId) {
      const first = belowFloorLines[0];
      setCheckoutError(
        `Discounted price (₹${first.eval.discountedUnitPrice}) is below floor (₹${first.eval.floorPrice}) for "${first.item.product.name}". Reduce discount or request Super Admin approval.`,
      );
      return;
    }
    setCheckoutError("");
    setSubmitting(true);

    const orderData = {
      storeId: storeCode.toLowerCase(),
      salesChannel,
      discountApprovalRequestId: activeApprovalId || undefined,
      items: cart.map((i) => ({
        productId: i.product.id,
        sku: i.product.sku,
        quantity: i.quantity,
        discountPct: lineDiscounts[i.product.id] ?? 0,
      })),
      customerName: customerName.trim() || "Walk-in Customer",
      customerPhone: customerPhone.trim() || "0000000000",
      customerEmail: customerEmail.trim() || undefined,
      paymentMethod: paymentMode,
      splitBreakdown: paymentMode === "SPLIT" ? splitBreakdown : undefined,
      paymentReference: paymentReference.trim() || undefined,
      discountAmount,
      notes: notes.trim(),
      idempotencyKey: idempotencyKeyRef.current,
    };

    try {
      const res = await fetch("/api/store/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderData),
      });

      const data = await res.json();

      if (!res.ok || !data.success || !data.data) {
        setCheckoutError(
          data.error ||
          data.message ||
          "Checkout rejected by server. Please verify stock and payment details.",
        );
        return;
      }

      const serverOrder = data.data;
      setCompletedOrder({
        id: serverOrder.id,
        invoiceNo: serverOrder.invoiceNo || serverOrder.orderNumber,
        orderNumber: serverOrder.orderNumber,
        customerName: serverOrder.customerName,
        customerPhone: serverOrder.customerPhone,
        customerEmail: serverOrder.customerEmail,
        storeCode: serverOrder.storeCode || storeCode,
        storeName: serverOrder.storeLocation || storeName,
        paymentMethod: serverOrder.paymentMethod || paymentMode,
        splitBreakdown: serverOrder.splitBreakdown,
        totalAmount: serverOrder.totalAmount,
        rawSubtotal: serverOrder.subtotal,
        discountAmount: serverOrder.discount,
        gstAmount: serverOrder.gstAmount,
        grandTotal: serverOrder.totalAmount,
        createdAt: serverOrder.createdAt || new Date().toISOString(),
        cartItems: [...cart],
        items: serverOrder.items || cart,
      });

      idempotencyKeyRef.current = createPosIdempotencyKey();
      setPaymentReference("");
      setSplitBreakdown({ cash: 0, upi: 0, card: 0, bankTransfer: 0 });
      loadStoreData();
      clearCart();
    } catch {
      setCheckoutError("Network failure during checkout. No sale was recorded.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      {/* ── Top Header ── */}
      <div className="bg-white border border-slate-200/90 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center font-black">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                Store POS Billing Terminal
              </h1>
              <span className="bg-slate-100 text-slate-700 border border-slate-200/90 text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-wider">
                {storeCode}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Direct counter sales, instant barcode/SKU lookup, and A4 GST invoice printing.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadStoreData()}
            className="flex items-center gap-1.5 text-xs font-bold bg-slate-50 hover:bg-slate-100 text-slate-700 px-3 py-2 rounded-xl border border-slate-200 transition-all cursor-pointer shadow-2xs"
            title="Reload Stock"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Sync Stock</span>
          </button>
        </div>
      </div>

      {/* ── Main Split View: Left Catalog + Right Billing Cart ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product Selector (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
          {/* Search Bar & Store Stock Filter */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Scan barcode, SKU, or search components (e.g. PRG-ARD-001)..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 pl-10 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#2563EB] transition-all font-mono"
                />
              </div>

              <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80 shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setStockView("IN_STOCK");
                    setSelectedCategory("All");
                    setSelectedSubcategory("All");
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    stockView === "IN_STOCK"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  In Store ({inStockCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStockView("ALL");
                    setSelectedCategory("All");
                    setSelectedSubcategory("All");
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    stockView === "ALL"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  All Catalog ({inventoryList.length})
                </button>
              </div>
            </div>

            {/* Category & Subcategory Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {categories.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    setSelectedCategory(c);
                    setSelectedSubcategory("All");
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${selectedCategory === c
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                    }`}
                >
                  {c}
                </button>
              ))}
            </div>

            {subcategories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedSubcategory("All")}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer ${selectedSubcategory === "All"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                >
                  All {selectedCategory}
                </button>
                {subcategories.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() =>
                      setSelectedSubcategory(selectedSubcategory === sub ? "All" : sub)
                    }
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer ${selectedSubcategory === sub
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-700">
                {stockView === "IN_STOCK" && inStockCount === 0
                  ? `No in-stock products mapped to ${storeCode} yet`
                  : "No matching products found"}
              </p>
              <p className="text-xs text-slate-500">
                {stockView === "IN_STOCK"
                  ? "Transfer stock to this branch or switch to All Catalog to view unstocked SKUs."
                  : "Try a different SKU, product name, or category."}
              </p>
              {stockView === "IN_STOCK" && inventoryList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStockView("ALL")}
                  className="mt-1 inline-flex items-center px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  View All Catalog ({inventoryList.length})
                </button>
              )}
            </div>
          ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[560px] overflow-y-auto pr-1">
            {filteredProducts.map((p) => {
              const stock = getItemStock(p);
              const isOutOfStock = stock <= 0;
              const inCartItem = cart.find((i) => i.product.id === p.id);

              return (
                <div
                  key={p.id}
                  onClick={() => !isOutOfStock && addToCart(p, stock)}
                  className={`p-3 rounded-xl border transition-all flex flex-col justify-between select-none ${isOutOfStock
                    ? "border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed"
                    : "border-slate-200 hover:border-[#2563EB] hover:shadow-xs bg-white cursor-pointer active:scale-95"
                    }`}
                >
                  <div className="space-y-1.5">
                    <div className="relative h-24 w-full rounded-lg overflow-hidden bg-slate-50 border border-slate-100 flex items-center justify-center mb-1.5">
                      {p.image ? (
                        <Image
                          src={p.image}
                          alt={p.name}
                          fill
                          sizes="(max-width: 640px) 45vw, 200px"
                          className="object-contain p-1.5"
                        />
                      ) : (
                        <Package className="w-7 h-7 text-slate-300" />
                      )}
                    </div>

                    <div className="flex items-start justify-between gap-1">
                      <span className="font-mono text-[9px] font-bold text-slate-400">
                        {p.sku}
                      </span>
                      <span
                        className={`text-[9px] font-black px-1.5 py-0.5 rounded ${isOutOfStock
                          ? "bg-red-100 text-red-700"
                          : stock < 10
                            ? "bg-amber-100 text-amber-700"
                            : "bg-emerald-100 text-emerald-700"
                          }`}
                      >
                        {isOutOfStock ? "0 Stock" : `${stock} in stock`}
                      </span>
                    </div>

                    <h3 className="text-xs font-bold text-slate-900 line-clamp-2 leading-tight">
                      {p.name}
                    </h3>
                  </div>

                  <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="font-mono font-black text-xs text-slate-900">
                      ₹{p.price?.toLocaleString("en-IN")}
                    </span>

                    {inCartItem ? (
                      <span className="w-5 h-5 rounded-full bg-[#2563EB] text-white text-[10px] font-black flex items-center justify-center">
                        {inCartItem.quantity}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isOutOfStock}
                        className="w-6 h-6 rounded-lg bg-blue-50 text-[#2563EB] hover:bg-[#2563EB] hover:text-white flex items-center justify-center transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>

        {/* Right: Active POS Billing Register (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-black text-slate-900">
                Current Register Bill
              </h2>
              <span className="text-[10px] text-slate-400">
                {cart.length} unique items ({cart.reduce((a, b) => a + b.quantity, 0)} units)
              </span>
            </div>
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-[11px] font-bold text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            )}
          </div>

          {/* Cart Items List (same card layout & discount controls as walk-in kiosk) */}
          <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
            {cart.length === 0 ? (
              <div className="py-8 text-center text-slate-400 space-y-2">
                <Store className="w-8 h-8 mx-auto stroke-1" />
                <p className="text-xs">No items in bill. Click products to add.</p>
              </div>
            ) : (
              evaluatedCartLines.map(({ item, eval: ev }) => (
                <div
                  key={item.product.id}
                  className={`p-3 rounded-2xl border transition-all space-y-2.5 ${
                    ev.isBelowFloor
                      ? "bg-rose-50/70 border-rose-300"
                      : "bg-slate-50/40 border-slate-200/80"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-11 h-11 rounded-xl bg-white p-1 border border-slate-100 shrink-0 relative overflow-hidden flex items-center justify-center">
                      {item.product.image ? (
                        <Image
                          src={item.product.image}
                          alt={item.product.name}
                          fill
                          sizes="44px"
                          className="object-contain"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-slate-300" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {item.product.name}
                        </h4>
                        <button
                          onClick={() => removeFromCart(item.product.id)}
                          className="p-0.5 text-slate-300 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 mt-1 text-[10px] tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                          List ₹{ev.listPrice.toLocaleString("en-IN")}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                          Buy ₹{ev.purchasePrice.toLocaleString("en-IN")}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] font-semibold">
                          Floor ₹{ev.floorPrice.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Discount dropdown + Qty + Line Total & Profit */}
                  <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-200/60">
                    <div className="space-y-1">
                      <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">
                        Discount
                      </span>
                      <DiscountSyncInputs
                        listPrice={ev.listPrice}
                        floorPrice={ev.floorPrice}
                        discountPct={lineDiscounts[item.product.id] ?? 0}
                        discountAmountPerUnit={ev.discountAmountPerUnit}
                        maxAllowedDiscountPct={ev.maxAllowedDiscountPct}
                        isBelowFloor={ev.isBelowFloor}
                        focusBorderClass="focus-within:border-[#2563EB]"
                        onChangeDiscountPct={(pct) =>
                          handleUpdateLineDiscount(item.product.id, pct)
                        }
                      />
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="inline-flex items-center h-7 bg-white border border-slate-200 rounded-lg p-0.5">
                        <button
                          onClick={() => updateQuantity(item.product.id, -1)}
                          className="w-6 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 rounded cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold px-2 text-slate-900 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() =>
                            updateQuantity(
                              item.product.id,
                              1,
                              (item.product as Product & { localStock?: number }).localStock || 999,
                            )
                          }
                          className="w-6 h-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 rounded cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right leading-tight">
                        <div className="text-xs font-bold text-slate-900 tabular-nums">
                          ₹{ev.lineSellingTotal.toLocaleString("en-IN")}
                          {ev.discountPct > 0 && (
                            <span className="ml-1 text-[9.5px] font-medium text-slate-400">
                              @₹{ev.discountedUnitPrice.toLocaleString("en-IN")}
                            </span>
                          )}
                        </div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums ${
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
                    <div className="flex items-center justify-between gap-2 bg-rose-100/80 border border-rose-200 text-rose-800 rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold">
                      <span className="flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ₹{ev.discountedUnitPrice.toLocaleString("en-IN")} is below floor ₹{ev.floorPrice.toLocaleString("en-IN")}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateLineDiscount(
                            item.product.id,
                            ev.maxAllowedDiscountPct,
                          )
                        }
                        className="underline font-bold cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Customer Details Form */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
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
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                    salesChannel === id
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <User className="w-3 h-3 text-[#2563EB]" /> Walk-in Customer Info
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                placeholder="Customer Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:bg-white focus:outline-none focus:border-[#2563EB]"
              />
              <input
                type="tel"
                placeholder="10-digit Mobile"
                maxLength={10}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:bg-white focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Payment Method
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-xs">
              {[
                { id: "CASH", label: "Cash", icon: Banknote },
                { id: "UPI", label: "UPI", icon: QrCode },
                { id: "CARD", label: "Card", icon: CreditCard },
                { id: "BANK_TRANSFER", label: "Bank", icon: ShieldCheck },
                { id: "SPLIT", label: "Split", icon: FileText },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMode(m.id as "CASH" | "UPI" | "CARD" | "BANK_TRANSFER" | "SPLIT")}
                    className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${active
                      ? "border-[#2563EB] bg-blue-50 text-[#2563EB] font-black shadow-xs"
                      : "border-slate-200 hover:border-slate-300 bg-white text-slate-700 font-bold"
                      }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="text-[10px]">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMode === "SPLIT" ? (
              <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-[11px]">
                {(["cash", "upi", "card", "bankTransfer"] as const).map((field) => (
                  <div key={field}>
                    <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                      {field === "bankTransfer" ? "Bank Transfer" : field.toUpperCase()} (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={splitBreakdown[field]}
                      onChange={(e) =>
                        setSplitBreakdown((prev) => ({
                          ...prev,
                          [field]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            ) : paymentMode !== "CASH" ? (
              <input
                type="text"
                placeholder={`${paymentMode} Transaction Ref / UTR (optional)`}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:bg-white focus:outline-none focus:border-[#2563EB]"
              />
            ) : null}
          </div>

          {checkoutError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold p-2.5 rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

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
                    className="flex-1 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold py-1.5 rounded-lg text-[10px] cursor-pointer"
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

          {/* Billing Totals */}
          <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs tabular-nums">
            {totalNegotiatedDiscount > 0 && (
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>Additional Discount</span>
                <span className="font-mono">−₹{totalNegotiatedDiscount.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono font-semibold text-slate-900">
                ₹{rawSubtotal.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>GST (18% In-Store Included)</span>
              <span className="font-mono">₹{gstAmount.toLocaleString("en-IN")}</span>
            </div>
            {cart.length > 0 && (
              <div
                className={`flex justify-between items-center rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                  totalEstimatedProfit >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-600"
                }`}
              >
                <span>Est. Order Profit</span>
                <span className="font-mono">₹{totalEstimatedProfit.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-sm text-slate-900 pt-1.5 border-t border-slate-100">
              <span>Payable Amount</span>
              <span className="font-mono text-base text-[#2563EB]">
                ₹{grandTotal.toLocaleString("en-IN")}
              </span>
            </div>
          </div>

          {/* Complete & Print Button */}
          <button
            type="button"
            disabled={cart.length === 0 || submitting || (belowFloorLines.length > 0 && !activeApprovalId)}
            onClick={handleCheckout}
            className={`w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md active:scale-98 cursor-pointer ${cart.length === 0 || submitting || (belowFloorLines.length > 0 && !activeApprovalId)
              ? "bg-slate-200 text-slate-400 cursor-not-allowed"
              : "bg-[#2563EB] hover:bg-blue-700 text-white shadow-blue-500/20"
              }`}
          >
            {submitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>{submitting ? "Processing Sale..." : "Generate Invoice & Complete Bill"}</span>
          </button>
        </div>
      </div>

      {/* ── 5. Professional Tax Invoice Modal (A4 Modern + Thermal) ── */}
      {completedOrder && (
        <ProfessionalBillModal
          order={completedOrder}
          onClose={() => setCompletedOrder(null)}
          defaultFormat="modern"
          showThermalFormats={true}
        />
      )}

      {/* Below-Floor Super Admin Approval Modal */}
      {approvalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Request Super Admin Approval
                </h3>
                <p className="text-[11px] text-slate-500">
                  Below-floor discount needs one-time Super Admin approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
              {belowFloorLines.map(({ item, eval: ev }) => (
                <div key={item.product.id} className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-800 truncate">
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
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-[#2563EB]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApprovalModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingApproval}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
}

