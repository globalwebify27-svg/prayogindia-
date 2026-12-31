"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Plus, Trash2, Search, X, AlertTriangle, Lock } from "lucide-react";
import { PRODUCTS, Product } from "@/data/mockData";
import {
  RequestStockFreezeModal,
  type StockFreezeQuotationInput,
} from "@/components/b2b/RequestStockFreezeModal";

export interface B2BQueryLineItem {
  productId?: string;
  productName: string;
  productSku: string;
  description?: string;
  unitPrice: number;
  quantity: number;
  discountPct: number;
}

const DEFAULT_TERMS =
  "1. 100% Advance payment against Proforma Invoice.\n2. Delivery within 3-5 days via Surface / Air Express.\n3. Standard 1-Year OEM warranty with dedicated engineer support.";

function encodeItemDescsMeta(
  cleanNotes: string,
  itemsList: B2BQueryLineItem[],
  include: boolean,
): string {
  const base = cleanNotes.replace(/\n?<!--ITEM_DESCS:[\s\S]*?-->/g, "").trim();
  if (!include) return base;
  const map: Record<string, string> = {};
  for (const it of itemsList) {
    const d = (it.description || "").trim();
    if (!d) continue;
    const key = (it.productSku && it.productSku !== "PRG-CUSTOM"
      ? it.productSku
      : it.productName
    )
      .trim()
      .toLowerCase();
    if (key) map[key] = d;
  }
  if (Object.keys(map).length === 0) return base;
  const tag = `<!--ITEM_DESCS:${JSON.stringify(map)}-->`;
  return base ? `${base}\n${tag}` : tag;
}

interface B2BQueryFormProps {
  storeId?: string;
  storeName?: string;
  onSuccess: () => void;
  onCancel?: () => void;
  compact?: boolean;
  submitLabel?: string;
}

export const B2BQueryForm: React.FC<B2BQueryFormProps> = ({
  storeId,
  storeName,
  onSuccess,
  onCancel,
  compact = false,
  submitLabel = "Save Quotation",
}) => {
  const [institutionType, setInstitutionType] = useState("Corporate");
  const [companyName, setCompanyName] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [gstin, setGstin] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [gstRate, setGstRate] = useState(18);
  const [shippingFee, setShippingFee] = useState(0);

  const [items, setItems] = useState<B2BQueryLineItem[]>([]);
  const [includeDescriptions, setIncludeDescriptions] = useState<boolean | null>(null);
  const [descPermissionProduct, setDescPermissionProduct] = useState<Product | null>(null);
  const [stockMap, setStockMap] = useState<
    Record<string, { physicalStock: number; reservedStock: number; availableStock: number }>
  >({});
  const [freezeTargetQuote, setFreezeTargetQuote] =
    useState<StockFreezeQuotationInput | null>(null);
  const [savingForFreeze, setSavingForFreeze] = useState(false);

  const itemProductIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          items
            .map((it) => it.productId)
            .filter((id): id is string => Boolean(id && id.trim() !== "")),
        ),
      )
        .sort()
        .join(","),
    [items],
  );

  useEffect(() => {
    if (!itemProductIdsKey) return;
    let ignore = false;
    const effectiveStore = storeId || "ranchi";
    fetch(
      `/api/stock-freeze/availability?storeId=${encodeURIComponent(
        effectiveStore,
      )}&productIds=${encodeURIComponent(itemProductIdsKey)}`,
      { cache: "no-store" },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ignore && json?.success && json.data) {
          setStockMap(json.data);
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [itemProductIdsKey, storeId]);

  const getItemStockInfo = (item: B2BQueryLineItem) => {
    if (item.productId && stockMap[item.productId]) {
      return stockMap[item.productId];
    }
    const matched = PRODUCTS.find(
      (p) =>
        (item.productId && p.id === item.productId) ||
        (item.productSku &&
          item.productSku !== "PRG-CUSTOM" &&
          p.sku?.toLowerCase() === item.productSku.toLowerCase()),
    );
    if (matched && typeof matched.stock === "number") {
      return {
        physicalStock: matched.stock,
        reservedStock: 0,
        availableStock: matched.stock,
      };
    }
    return null;
  };

  const handleSaveAndFreeze = async () => {
    setFormError(null);
    if (!companyName.trim() || !customerPhone.trim() || !customerEmail.trim()) {
      setFormError(
        "Enter Company / Organization, Mobile, and Email first to raise a Stock Freeze Request.",
      );
      return;
    }
    if (items.length === 0) {
      setFormError("Please add at least one product first.");
      return;
    }
    setSavingForFreeze(true);
    try {
      const res = await fetch("/api/admin/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          institutionType,
          companyName: companyName.trim(),
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          gstin: gstin.trim() || undefined,
          billingAddress: billingAddress.trim() || undefined,
          shippingAddress: shippingAddress.trim() || undefined,
          taxRate: gstRate,
          shippingCharge: shippingFee,
          notes: encodeItemDescsMeta(notes, items, includeDescriptions === true),
          terms,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.data) {
        setFormError(data?.message || "Failed to save quotation before stock freeze.");
        return;
      }
      const saved = data.data;
      setFreezeTargetQuote({
        id: saved.id,
        quoteNumber: saved.quoteNumber,
        companyName: saved.companyName,
        storeId: saved.storeId || storeId || "ranchi",
        items: (saved.items || items).map(
          (it: {
            id?: string;
            productId?: string | null;
            productName: string;
            productSku: string;
            quantity: number;
          }) => ({
            id: it.id,
            productId: it.productId,
            productName: it.productName,
            productSku: it.productSku,
            quantity: it.quantity,
          }),
        ),
      });
    } catch {
      setFormError("Network error while saving quotation.");
    } finally {
      setSavingForFreeze(false);
    }
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    index: number;
    productName: string;
  } | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PRODUCTS.slice(0, 12);
    return PRODUCTS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q),
    ).slice(0, 15);
  }, [searchQuery]);

  const resolveProductDescription = (product: {
    id?: string;
    sku?: string;
    name?: string;
    description?: string;
  }) => {
    if (product.description && product.description.trim()) {
      return product.description.trim();
    }
    const matched = PRODUCTS.find(
      (p) =>
        (product.id && p.id === product.id) ||
        (product.sku && p.sku && p.sku.toLowerCase() === product.sku.toLowerCase()) ||
        (product.name && p.name.toLowerCase() === product.name.toLowerCase()),
    );
    return matched?.description?.trim() || "";
  };

  const findExistingIndex = (product: { id?: string; sku?: string; name?: string }) => {
    const skuNorm = (product.sku || "").trim().toLowerCase();
    const nameNorm = (product.name || "").trim().toLowerCase();
    return items.findIndex((it) => {
      if (product.id && it.productId && it.productId === product.id) return true;
      if (
        skuNorm &&
        skuNorm !== "prg-custom" &&
        (it.productSku || "").trim().toLowerCase() === skuNorm
      ) {
        return true;
      }
      if (nameNorm && (it.productName || "").trim().toLowerCase() === nameNorm) return true;
      return false;
    });
  };

  const focusRow = (index: number) => {
    setHighlightedIdx(index);
    setTimeout(() => setHighlightedIdx((cur) => (cur === index ? null : cur)), 3000);
    requestAnimationFrame(() => {
      const row = document.getElementById(`b2b-form-row-${index}`);
      if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const commitAddItem = (p: Product, withDesc: boolean) => {
    setDuplicateInfo(null);
    setItems((prev) => [
      ...prev,
      {
        productId: p.id,
        productName: p.name,
        productSku: p.sku,
        description: withDesc ? resolveProductDescription(p) : "",
        unitPrice: p.price,
        quantity: 1,
        discountPct: 0,
      },
    ]);
    setSearchQuery("");
    setSearchOpen(false);
  };

  const handleSelectProduct = (p: Product) => {
    const existingIdx = findExistingIndex(p);
    if (existingIdx !== -1) {
      setDuplicateInfo({ index: existingIdx, productName: p.name });
      focusRow(existingIdx);
      setSearchOpen(false);
      return;
    }
    if (includeDescriptions === null) {
      setDescPermissionProduct(p);
      setSearchOpen(false);
      return;
    }
    commitAddItem(p, includeDescriptions);
  };

  const handleAddCustomItem = () => {
    setItems((prev) => [
      ...prev,
      {
        productName: searchQuery.trim() || "Custom Item",
        productSku: "PRG-CUSTOM",
        description: "",
        unitPrice: 0,
        quantity: 1,
        discountPct: 0,
      },
    ]);
    setSearchQuery("");
    setSearchOpen(false);
  };

  const updateItem = (
    idx: number,
    field: keyof B2BQueryLineItem,
    value: string | number,
  ) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const subtotal = items.reduce((sum, it) => {
    const discounted = it.unitPrice * (1 - (it.discountPct || 0) / 100);
    return sum + discounted * it.quantity;
  }, 0);
  const taxAmount = Math.round(subtotal * (gstRate / 100) * 100) / 100;
  const grandTotal = Math.round((subtotal + taxAmount + shippingFee) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!companyName.trim() || !customerPhone.trim() || !customerEmail.trim()) {
      setFormError("Company / Organization, Mobile, and Email are required.");
      return;
    }
    if (items.length === 0) {
      setFormError("Please add at least one product or custom item.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          institutionType,
          companyName: companyName.trim(),
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          gstin: gstin.trim() || undefined,
          billingAddress: billingAddress.trim() || undefined,
          shippingAddress: shippingAddress.trim() || undefined,
          taxRate: gstRate,
          shippingCharge: shippingFee,
          notes: encodeItemDescsMeta(notes, items, includeDescriptions === true),
          terms,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFormError(data?.message || "Failed to save quotation.");
        return;
      }
      onSuccess();
    } catch {
      setFormError("Network error while saving quotation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 text-xs">
      {formError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-3.5 py-2.5 font-medium">
          {formError}
        </div>
      )}

      {/* Section 1: Client & Store Details */}
      <div className="space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Client &amp; Store Details
        </h3>

        <div className={`grid grid-cols-1 ${compact ? "gap-3" : "sm:grid-cols-3 gap-4"}`}>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Organization Type
            </label>
            <select
              value={institutionType}
              onChange={(e) => setInstitutionType(e.target.value)}
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium text-slate-900 focus:outline-none"
            >
              <option>Corporate</option>
              <option>School</option>
              <option>College</option>
              <option>University</option>
              <option>STEM Lab</option>
              <option>Industrial</option>
              <option>Government / Tender</option>
            </select>
          </div>

          {!compact && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Servicing Store
              </label>
              <div className="w-full h-9 bg-slate-50 border border-slate-200 px-3 rounded-lg text-xs font-medium text-slate-700 flex items-center truncate">
                {storeName || (storeId ? `${storeId.toUpperCase()} Branch` : "Assigned Branch")}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Company / Organization <span className="text-rose-500">*</span>
            </label>
            <input
              required
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. IIT Delhi Robotics Lab"
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
          </div>
        </div>

        <div className={`grid grid-cols-1 ${compact ? "gap-3" : "sm:grid-cols-2 lg:grid-cols-4 gap-4"}`}>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Contact Name <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Full name"
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Mobile (+91) <span className="text-rose-500">*</span>
            </label>
            <input
              required
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Email <span className="text-rose-500">*</span>
            </label>
            <input
              required
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="name@organization.com"
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              GSTIN <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              placeholder="07AAAAI0000A1Z5"
              className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 rounded-lg text-xs font-medium uppercase text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
          </div>
        </div>

        <div className={`grid grid-cols-1 ${compact ? "gap-3" : "sm:grid-cols-2 gap-4"}`}>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Billing Address
            </label>
            <textarea
              rows={2}
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Street, building, city, state, PIN"
              className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Shipping Address
            </label>
            <textarea
              rows={2}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Lab / delivery location, city, state, PIN"
              className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-slate-100" />

      {/* Section 2: Line Items */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Line Items
          </h3>
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDescriptions === true}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIncludeDescriptions(checked);
                  if (checked) {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.description
                          ? it
                          : {
                              ...it,
                              description: resolveProductDescription({
                                id: it.productId,
                                sku: it.productSku,
                                name: it.productName,
                              }),
                            },
                      ),
                    );
                  }
                }}
                className="w-3.5 h-3.5 rounded border-slate-300 text-[#003E7E] cursor-pointer"
              />
              <span>Include descriptions</span>
            </label>
            <span className="text-[11px] font-medium text-slate-400 tabular-nums">
              {items.length} {items.length === 1 ? "item" : "items"}
            </span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-x-auto">
          <table className={`w-full text-left text-xs ${compact ? "" : "min-w-[700px]"}`}>
            <thead className="bg-slate-50/80 border-b border-slate-200 text-[10.5px] uppercase tracking-wider font-semibold text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 w-28">SKU</th>
                <th className="py-2.5 px-3 w-28">Unit Price (₹)</th>
                <th className="py-2.5 px-3 w-20 text-center">Qty</th>
                <th className="py-2.5 px-3 w-20 text-center">Disc %</th>
                <th className="py-2.5 px-3 w-28 text-right">Total</th>
                <th className="py-2.5 px-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr className="bg-white">
                  <td colSpan={7} className="py-6 px-3 text-center text-xs text-slate-400">
                    No line items added yet. Search and add a product below.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const lineTot =
                    Math.round(
                      item.unitPrice * (1 - (item.discountPct || 0) / 100) * item.quantity * 100,
                    ) / 100;
                  const stockInfo = getItemStockInfo(item);
                  const exceedsStock =
                    Boolean(stockInfo) &&
                    item.productSku !== "PRG-CUSTOM" &&
                    item.quantity > (stockInfo?.availableStock ?? Infinity);
                  return (
                    <tr
                      id={`b2b-form-row-${idx}`}
                      key={idx}
                      className={`transition-colors duration-300 ${
                        highlightedIdx === idx
                          ? "bg-amber-50/90 ring-2 ring-inset ring-amber-400/70"
                          : exceedsStock
                            ? "bg-amber-50/30"
                            : "bg-white"
                      }`}
                    >
                      <td className="py-2 px-3 align-top">
                        <input
                          type="text"
                          value={item.productName}
                          onChange={(e) => updateItem(idx, "productName", e.target.value)}
                          className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs font-medium text-slate-900 focus:outline-none"
                        />
                        {includeDescriptions && (
                          <textarea
                            rows={2}
                            value={item.description || ""}
                            onChange={(e) => updateItem(idx, "description", e.target.value)}
                            placeholder="Optional product description..."
                            className="w-full mt-1.5 bg-white border border-slate-200/80 focus:border-[#003E7E] px-2.5 py-1.5 rounded-md text-[11px] leading-relaxed text-slate-600 placeholder:text-slate-400 focus:outline-none resize-y"
                          />
                        )}
                        {stockInfo && item.productSku !== "PRG-CUSTOM" && (
                          exceedsStock ? (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                              <span className="inline-flex items-center gap-1.5 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                Only <strong>{stockInfo.availableStock}</strong> available
                                {stockInfo.reservedStock > 0
                                  ? ` (${stockInfo.physicalStock} physical · ${stockInfo.reservedStock} reserved)`
                                  : ` (${stockInfo.physicalStock} in stock)`}
                                {" "}— {item.quantity} requested.
                              </span>
                              <button
                                type="button"
                                disabled={savingForFreeze}
                                onClick={handleSaveAndFreeze}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[#2563EB] hover:bg-blue-50 font-semibold text-[10.5px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                              >
                                <Lock className="w-3 h-3" />
                                <span>{savingForFreeze ? "Saving..." : "Request Stock Freeze"}</span>
                              </button>
                            </div>
                          ) : (
                            <div className="mt-1 flex items-center gap-1.5 text-[10.5px] font-medium text-slate-500">
                              <span className={`w-1.5 h-1.5 rounded-full ${stockInfo.availableStock > 5 ? "bg-emerald-500" : stockInfo.availableStock > 0 ? "bg-amber-500" : "bg-rose-500"}`} />
                              <span>
                                Available: <strong className="text-slate-700 tabular-nums">{stockInfo.availableStock}</strong>
                                {stockInfo.reservedStock > 0
                                  ? ` · ${stockInfo.reservedStock} reserved`
                                  : ` of ${stockInfo.physicalStock}`}
                              </span>
                            </div>
                          )
                        )}
                      </td>
                      <td className="py-2 px-3 align-top">
                        <input
                          type="text"
                          value={item.productSku}
                          onChange={(e) => updateItem(idx, "productSku", e.target.value)}
                          className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs font-mono text-slate-600 focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3 align-top">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={item.unitPrice}
                          onChange={(e) =>
                            updateItem(idx, "unitPrice", Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs font-semibold text-slate-900 tabular-nums focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3 align-top">
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(
                              idx,
                              "quantity",
                              Math.max(1, parseInt(e.target.value, 10) || 1),
                            )
                          }
                          className={`w-full h-8 px-2 text-center rounded-lg text-xs font-semibold tabular-nums focus:outline-none border ${
                            exceedsStock
                              ? "bg-amber-50 border-amber-400 text-amber-900 focus:border-amber-500"
                              : "bg-slate-50/70 focus:bg-white border-slate-200 focus:border-[#003E7E] text-slate-900"
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 align-top">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={item.discountPct}
                          onChange={(e) =>
                            updateItem(
                              idx,
                              "discountPct",
                              Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            )
                          }
                          className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2 text-center rounded-lg text-xs font-semibold text-slate-900 tabular-nums focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top pt-3.5">
                        ₹{lineTot.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-2 text-center align-top pt-2.5">
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Quiet Duplicate Product Notice */}
        {duplicateInfo && items[duplicateInfo.index] && (() => {
          const existingItem = items[duplicateInfo.index];
          const currentQty = existingItem.quantity || 1;
          return (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
            >
              <p className="min-w-0 truncate">
                <span className="font-medium text-slate-900">
                  {duplicateInfo.productName}
                </span>{" "}
                is already on line {duplicateInfo.index + 1} (qty {currentQty}).
              </p>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => focusRow(duplicateInfo.index)}
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  Show line {duplicateInfo.index + 1}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateItem(duplicateInfo.index, "quantity", currentQty + 1);
                    focusRow(duplicateInfo.index);
                    setDuplicateInfo(null);
                  }}
                  className="font-semibold text-[#003E7E] hover:text-[#002B57] hover:underline cursor-pointer"
                >
                  Increase qty to {currentQty + 1}
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicateInfo(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })()}

        {/* Add Item Toolbar — Bottom of Line Items */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-slate-50/70 border border-dashed border-slate-300/90 rounded-xl p-2.5 sm:px-3">
          <div className="relative flex-1 max-w-full sm:max-w-md">
            <div className="flex items-center gap-2 h-9 bg-white border border-slate-200 focus-within:border-[#003E7E] focus-within:ring-2 focus-within:ring-blue-500/10 rounded-lg px-3 transition-all shadow-2xs">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search product by name or SKU to add..."
                className="w-full bg-transparent text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSearchQuery("");
                  }}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {searchOpen && (
              <div className="absolute left-0 bottom-full mb-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden">
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const alreadyAdded = findExistingIndex(p) !== -1;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectProduct(p);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                          alreadyAdded ? "bg-amber-50/40" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {p.name}
                            </span>
                            {alreadyAdded && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                                Added
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] font-mono text-slate-400">
                            {p.sku}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                          ₹{p.price.toLocaleString("en-IN")}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleAddCustomItem();
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-[#003E7E] bg-slate-50 hover:bg-slate-100 border-t border-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    Add custom item{searchQuery.trim() ? `: "${searchQuery.trim()}"` : ""}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <select
              onChange={(e) => {
                const found = PRODUCTS.find((p) => p.id === e.target.value);
                if (found) handleSelectProduct(found);
                e.target.value = "";
              }}
              defaultValue=""
              className="h-9 flex-1 sm:flex-none bg-white hover:bg-slate-50 border border-slate-200 text-xs font-medium px-3 rounded-lg text-slate-700 focus:outline-none focus:border-[#003E7E] cursor-pointer sm:w-[210px] shadow-2xs"
            >
              <option value="" disabled>
                + Select from catalog...
              </option>
              {PRODUCTS.map((p) => {
                const alreadyAdded = findExistingIndex(p) !== -1;
                return (
                  <option key={p.id} value={p.id}>
                    {alreadyAdded ? `✓ ${p.name} (Already added)` : `${p.name} (₹${p.price})`}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={handleAddCustomItem}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#003E7E] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs transition-colors shrink-0"
              title="Add a product not in inventory"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom Item</span>
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: Notes, Terms & Totals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 bg-slate-50/70 p-4 sm:p-5 rounded-xl border border-slate-200/80">
        <div className="lg:col-span-7 space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Notes / Scope
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional project scope or delivery instructions"
              className="w-full bg-white border border-slate-200 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Commercial Terms
            </label>
            <textarea
              rows={3}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className="w-full bg-white border border-slate-200 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-700 leading-relaxed focus:outline-none resize-none"
            />
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-4 space-y-2.5 text-xs text-slate-600 self-end">
          <div className="flex justify-between items-center">
            <span>Subtotal</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              ₹{subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span>GST Rate (%)</span>
            <input
              type="number"
              min={0}
              max={28}
              value={gstRate}
              onChange={(e) => setGstRate(Math.min(28, Math.max(0, Number(e.target.value) || 0)))}
              className="w-24 h-8 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 text-right rounded-lg font-semibold text-slate-900 tabular-nums focus:outline-none"
            />
          </div>
          <div className="flex justify-between items-center">
            <span>GST Amount</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              ₹{taxAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span>Freight / Shipping (₹)</span>
            <input
              type="number"
              min={0}
              value={shippingFee}
              onChange={(e) => setShippingFee(Math.max(0, Number(e.target.value) || 0))}
              className="w-24 h-8 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 text-right rounded-lg font-semibold text-slate-900 tabular-nums focus:outline-none"
            />
          </div>
          <div className="border-t border-slate-100 pt-2.5 flex justify-between items-center text-sm">
            <span className="font-bold text-slate-900">Grand Total</span>
            <span className="font-black text-[#003E7E] tabular-nums">
              ₹{grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
        <div className="text-xs font-medium text-rose-600 min-w-0">
          {formError || ""}
        </div>
        <div className="flex items-center gap-2.5 ml-auto">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={savingForFreeze || items.filter((i) => i.productId).length === 0}
            onClick={handleSaveAndFreeze}
            className="h-9 px-4 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-[#2563EB] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            title="Save this quotation and send one stock freeze request for all selected products"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>
              {savingForFreeze
                ? "Saving..."
                : `Request Stock Freeze (${items.filter((i) => i.productId).length})`}
            </span>
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 px-5 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors shadow-2xs"
          >
            {submitting ? "Saving..." : submitLabel}
          </button>
        </div>
      </div>

      {/* Once-per-quotation description permission modal */}
      {descPermissionProduct && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h4 className="text-sm font-semibold text-slate-900">
                Include product descriptions?
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Show product descriptions under each line item in this quotation? You can toggle this anytime from the Line Items header.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = descPermissionProduct;
                  setIncludeDescriptions(false);
                  setDescPermissionProduct(null);
                  if (target) commitAddItem(target, false);
                }}
                className="h-8 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Names only
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = descPermissionProduct;
                  setIncludeDescriptions(true);
                  setDescPermissionProduct(null);
                  if (target) commitAddItem(target, true);
                }}
                className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-xs font-medium text-white cursor-pointer"
              >
                Include descriptions
              </button>
            </div>
          </div>
        </div>
      )}

      {freezeTargetQuote && (
        <RequestStockFreezeModal
          quotation={freezeTargetQuote}
          onClose={() => {
            setFreezeTargetQuote(null);
            onSuccess();
          }}
        />
      )}
    </form>
  );
};
