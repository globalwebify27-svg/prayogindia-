"use client";

import React, { useState, useEffect, useRef } from "react";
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
} from "lucide-react";
import { PRODUCTS, Product } from "@/data/mockData";
import { STORES, StoreId } from "@/data/storeConfig";
import { ProfessionalBillModal } from "@/components/invoice/ProfessionalBillModal";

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
      const res = await fetch("/api/store/inventory");
      const data = await res.json();
      if (data.success) {
        const resolvedStore = overrideStore || data.store || "PATNA";
        setStoreCode(resolvedStore.toUpperCase());
        setInventoryList(data.data.items || []);
        const sMeta = STORES[((resolvedStore).toLowerCase() as StoreId)] || STORES.patna || STORES.ranchi;
        setStoreName(sMeta.name);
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
        if (d.success && d.user?.storeCode) {
          const assigned = d.user.storeCode.toUpperCase();
          setStoreCode(assigned);
          const sMeta = STORES[(assigned.toLowerCase() as StoreId)] || STORES.ranchi;
          setStoreName(sMeta.name);
        }
      })
      .catch(() => { })
      .finally(() => loadStoreData());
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
      new Set(baseStockList.map((p) => p.category).filter((c): c is string => Boolean(c))),
    ).sort((a, b) => a.localeCompare(b)),
  ];

  const subcategories =
    selectedCategory === "All"
      ? []
      : Array.from(
        new Set(
          inventoryList
            .filter(
              (p) =>
                p.category?.toLowerCase() === selectedCategory.toLowerCase() &&
                p.subcategory,
            )
            .map((p) => String(p.subcategory)),
        ),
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
            return newQty > 0 ? { ...i, quantity: newQty } : null;
          }
          return i;
        })
        .filter(Boolean) as CartItem[],
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setDiscountPercent(0);
    setNotes("");
  };

  // Calculations
  const rawSubtotal = cart.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const discountAmount = Math.round((rawSubtotal * Math.min(25, discountPercent)) / 100);
  const discountedSubtotal = Math.max(0, rawSubtotal - discountAmount);
  const gstAmount = Math.round(discountedSubtotal * 0.18);
  const grandTotal = discountedSubtotal; // Inclusive retail pricing

  // Complete Order
  const handleCheckout = async () => {
    if (cart.length === 0 || submitting) return;
    setCheckoutError("");
    setSubmitting(true);

    const orderData = {
      storeId: storeCode.toLowerCase(),
      items: cart.map((i) => ({
        productId: i.product.id,
        sku: i.product.sku,
        quantity: i.quantity,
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

          {/* Cart Items List */}
          <div className="max-h-56 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-100">
            {cart.length === 0 ? (
              <div className="py-8 text-center text-slate-400 space-y-2">
                <Store className="w-8 h-8 mx-auto stroke-1" />
                <p className="text-xs">No items in bill. Click products to add.</p>
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.product.id} className="pt-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-900 truncate">
                      {item.product.name}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      ₹{item.unitPrice.toLocaleString("en-IN")} each
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => updateQuantity(item.product.id, -1)}
                      className="w-6 h-6 rounded bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono font-bold w-6 text-center text-xs">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.product.id, 1, (item.product as Product & { localStock?: number }).localStock || 999)}
                      className="w-6 h-6 rounded bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => removeFromCart(item.product.id)}
                      className="w-6 h-6 rounded text-red-500 hover:bg-red-50 flex items-center justify-center ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Customer Details Form */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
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

          {/* Manager Authorized Discount */}
          <div className="flex items-center justify-between gap-3 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-700 flex items-center gap-1">
              <Percent className="w-3.5 h-3.5 text-amber-600" /> Authorized Discount
            </span>
            <div className="flex items-center gap-1.5">
              {[0, 5, 10, 15].map((d) => (
                <button
                  key={d}
                  onClick={() => setDiscountPercent(d)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${discountPercent === d
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                >
                  {d}%
                </button>
              ))}
            </div>
          </div>

          {/* Billing Totals */}
          <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono">₹{rawSubtotal.toLocaleString("en-IN")}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600 font-bold">
                <span>Authorized Discount ({discountPercent}%)</span>
                <span className="font-mono">-₹{discountAmount.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>GST (18% In-Store Included)</span>
              <span className="font-mono">₹{gstAmount.toLocaleString("en-IN")}</span>
            </div>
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
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className={`w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md active:scale-98 cursor-pointer ${cart.length === 0 || submitting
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
    </div>
  );
}

