"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Truck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Scale,
  Plane,
  Star,
  Search,
  Package,
} from "lucide-react";
import type { ShiprocketRateResult } from "@/lib/shiprocket";

interface ProductShippingOption {
  id: string;
  name: string;
  sku: string;
  weightGrams: number;
  dimensionsCm: { length: number; width: number; height: number };
  shippingTag: string;
}

function isBatteryTag(tag?: string, name?: string): boolean {
  const t = (tag || "").toLowerCase();
  const n = (name || "").toLowerCase();
  return (
    t.includes("battery") ||
    t.includes("hazardous") ||
    n.includes("battery") ||
    n.includes("lipo")
  );
}

export const ShiprocketRateCalculator: React.FC = () => {
  const [products, setProducts] = useState<ProductShippingOption[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [productQuery, setProductQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const [quantity, setQuantity] = useState(1);
  const [pincode, setPincode] = useState("560100");

  // Manual override mode (off by default — reads product weight/dims saved by admin)
  const [manualOverride, setManualOverride] = useState(false);
  const [weightGrams, setWeightGrams] = useState(500);
  const [lengthCm, setLengthCm] = useState(15);
  const [widthCm, setWidthCm] = useState(10);
  const [heightCm, setHeightCm] = useState(5);
  const [hasBattery, setHasBattery] = useState(false);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ShiprocketRateResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/products?limit=200")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        const raw = Array.isArray(json?.data?.items)
          ? json.data.items
          : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.products)
              ? json.products
              : [];
        const mapped: ProductShippingOption[] = raw
          .map(
            (p: {
              id?: string;
              name?: string;
              sku?: string;
              weightGrams?: number;
              weight?: number;
              dimensionsCm?: { length?: number; width?: number; height?: number };
              shippingTag?: string;
            }) => ({
              id: String(p.id || ""),
              name: String(p.name || "Product"),
              sku: String(p.sku || ""),
              weightGrams: Number(p.weightGrams ?? p.weight ?? 250) || 250,
              dimensionsCm: {
                length: Number(p.dimensionsCm?.length ?? 15) || 15,
                width: Number(p.dimensionsCm?.width ?? 10) || 10,
                height: Number(p.dimensionsCm?.height ?? 5) || 5,
              },
              shippingTag: String(p.shippingTag || "Standard Product"),
            }),
          )
          .filter((p: ProductShippingOption) => Boolean(p.id))
          .sort((a: ProductShippingOption, b: ProductShippingOption) =>
            a.name.localeCompare(b.name),
          );

        setProducts(mapped);
        if (mapped.length > 0) {
          const first = mapped[0];
          setSelectedProductId(first.id);
          setWeightGrams(first.weightGrams);
          setLengthCm(first.dimensionsCm.length);
          setWidthCm(first.dimensionsCm.width);
          setHeightCm(first.dimensionsCm.height);
          setHasBattery(isBatteryTag(first.shippingTag, first.name));
        }
      })
      .catch(() => {
        // Keep manual mode available if catalog fails to load
      })
      .finally(() => {
        if (active) setProductsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [products, productQuery]);

  const handleSelectProduct = (prod: ProductShippingOption) => {
    setSelectedProductId(prod.id);
    setWeightGrams(prod.weightGrams);
    setLengthCm(prod.dimensionsCm.length);
    setWidthCm(prod.dimensionsCm.width);
    setHeightCm(prod.dimensionsCm.height);
    setHasBattery(isBatteryTag(prod.shippingTag, prod.name));
    setManualOverride(false);
    setPickerOpen(false);
    setProductQuery("");
  };

  const fetchRates = useCallback(async () => {
    const cleanPin = pincode.replace(/\D/g, "");
    if (cleanPin.length !== 6) {
      setError("Enter a valid 6-digit delivery PIN code.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const payload =
        !manualOverride && selectedProduct
          ? {
              deliveryPostcode: cleanPin,
              items: [{ productId: selectedProduct.id, quantity: Math.max(1, quantity) }],
              isCod: false,
              subtotal: 0,
            }
          : {
              deliveryPostcode: cleanPin,
              weightGrams: Math.max(50, weightGrams * Math.max(1, quantity)),
              lengthCm,
              widthCm,
              heightCm: heightCm * Math.max(1, quantity),
              isCod: false,
              hasBatteryOrHazardous: hasBattery,
              subtotal: 0,
            };

      const res = await fetch("/api/shipping/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.notice || data?.error || "Failed to fetch Shiprocket rates.");
        return;
      }
      setResult(data as ShiprocketRateResult);
    } catch {
      setError("Network error while checking Shiprocket rates.");
    } finally {
      setLoading(false);
    }
  }, [
    pincode,
    manualOverride,
    selectedProduct,
    quantity,
    weightGrams,
    lengthCm,
    widthCm,
    heightCm,
    hasBattery,
  ]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (pincode.replace(/\D/g, "").length === 6 && (!productsLoading || manualOverride)) {
        void fetchRates();
      }
    }, 350);
    return () => clearTimeout(t);
  }, [fetchRates, pincode, productsLoading, manualOverride]);

  const effectiveWeightGm =
    !manualOverride && selectedProduct
      ? selectedProduct.weightGrams * Math.max(1, quantity)
      : weightGrams * Math.max(1, quantity);
  const effectiveL =
    !manualOverride && selectedProduct ? selectedProduct.dimensionsCm.length : lengthCm;
  const effectiveW =
    !manualOverride && selectedProduct ? selectedProduct.dimensionsCm.width : widthCm;
  const effectiveH =
    (!manualOverride && selectedProduct ? selectedProduct.dimensionsCm.height : heightCm) *
    Math.max(1, quantity);

  const deadKg = Math.max(0.05, effectiveWeightGm / 1000);
  const volKg =
    effectiveL > 0 && effectiveW > 0 && effectiveH > 0
      ? (effectiveL * effectiveW * effectiveH) / 5000
      : 0;
  const chargeableKg = Math.max(deadKg, volKg);
  const appliedBasis = volKg > deadKg ? "Volumetric" : "Dead Weight";

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#2563EB]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Shiprocket Shipping Rate Calculator
            </h2>
            <p className="text-[11px] text-slate-500">
              Auto-reads product weight &amp; dimensions entered in Products Catalog.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {result && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-semibold border ${
                result.source === "shiprocket"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {result.source === "shiprocket" ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              {result.source === "shiprocket"
                ? "Shiprocket Live API"
                : "Not Connected"}
            </span>
          )}
          <button
            type="button"
            onClick={() => fetchRates()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            <span>Check Rates</span>
          </button>
        </div>
      </div>

      {/* Unconfigured / API notice */}
      {result?.notice && (
        <div className="flex items-start gap-2 bg-amber-50/80 border border-amber-200/80 text-amber-900 rounded-xl px-3.5 py-2.5 text-[11px]">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{result.notice}</span>
        </div>
      )}

      {/* Primary Row: Select Product + Qty + Delivery PIN */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
        <div className="sm:col-span-8 relative">
          <label className="block font-medium text-slate-600 mb-1">
            Product (uses saved weight &amp; dimensions)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={
                pickerOpen
                  ? productQuery
                  : selectedProduct
                    ? `${selectedProduct.name} (${selectedProduct.sku})`
                    : productsLoading
                      ? "Loading products..."
                      : "Select a product..."
              }
              onFocus={() => {
                setPickerOpen(true);
                setProductQuery("");
              }}
              onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
              onChange={(e) => {
                setPickerOpen(true);
                setProductQuery(e.target.value);
              }}
              placeholder="Search product name or SKU..."
              className="w-full h-9 bg-slate-50 focus:bg-white border border-slate-200 pl-8 pr-3 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {pickerOpen && (
            <div className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <div className="px-3 py-4 text-center text-[11px] text-slate-400">
                  No matching products found.
                </div>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectProduct(p);
                    }}
                    className={`w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      p.id === selectedProductId ? "bg-blue-50/70" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {p.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {p.sku}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">
                      {p.weightGrams}g · {p.dimensionsCm.length}×{p.dimensionsCm.width}×{p.dimensionsCm.height}cm
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="sm:col-span-1">
          <label className="block font-medium text-slate-600 mb-1">Qty</label>
          <input
            type="number"
            min={1}
            max={100}
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
            className="w-full h-9 bg-slate-50 focus:bg-white border border-slate-200 px-2.5 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="block font-medium text-slate-600 mb-1">
            Delivery PIN
          </label>
          <input
            type="text"
            maxLength={6}
            value={pincode}
            onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
            className="w-full h-9 bg-slate-50 focus:bg-white border border-slate-200 px-3 rounded-lg font-mono font-semibold text-slate-900 focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Auto-filled Product Specs Strip (+ optional manual override) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Package className="w-3.5 h-3.5 text-[#2563EB]" />
            {effectiveWeightGm}g · {effectiveL}×{effectiveW}×{effectiveH} cm
          </span>
          <span>
            Dead: <strong className="font-mono text-slate-900">{deadKg.toFixed(3)} kg</strong>
          </span>
          <span>
            Volumetric: <strong className="font-mono text-slate-900">{volKg.toFixed(3)} kg</strong>
          </span>
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold border border-blue-200">
            Chargeable: <strong className="font-mono">{chargeableKg.toFixed(3)} kg</strong> ({appliedBasis})
          </span>
          {hasBattery && (
            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-semibold border border-amber-200">
              Surface Only (Battery)
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setManualOverride((v) => !v)}
          className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
        >
          {manualOverride ? "Use Product Values" : "Custom Override"}
        </button>
      </div>

      {/* Optional Manual Override Inputs */}
      {manualOverride && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs bg-blue-50/40 border border-blue-100 rounded-xl p-3">
          <div>
            <label className="block font-medium text-slate-600 mb-1">Weight (g)</label>
            <input
              type="number"
              min={50}
              value={weightGrams}
              onChange={(e) => setWeightGrams(Number(e.target.value) || 0)}
              className="w-full h-8 bg-white border border-slate-200 px-2.5 rounded-lg font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">Length (cm)</label>
            <input
              type="number"
              min={0}
              value={lengthCm}
              onChange={(e) => setLengthCm(Number(e.target.value) || 0)}
              className="w-full h-8 bg-white border border-slate-200 px-2.5 rounded-lg font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">Width (cm)</label>
            <input
              type="number"
              min={0}
              value={widthCm}
              onChange={(e) => setWidthCm(Number(e.target.value) || 0)}
              className="w-full h-8 bg-white border border-slate-200 px-2.5 rounded-lg font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">Height (cm)</label>
            <input
              type="number"
              min={0}
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value) || 0)}
              className="w-full h-8 bg-white border border-slate-200 px-2.5 rounded-lg font-semibold text-slate-900"
            />
          </div>
          <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer pt-5">
            <input
              type="checkbox"
              checked={hasBattery}
              onChange={(e) => setHasBattery(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-amber-600"
            />
            <span>Battery / Hazmat</span>
          </label>
        </div>
      )}

      {error && (
        <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
          {error}
        </div>
      )}

      {/* Courier Options Table (only real Shiprocket rates) */}
      {result && result.couriers.length > 0 ? (
        <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10.5px] uppercase font-semibold text-slate-400 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-3.5">Courier Partner</th>
                <th className="py-2.5 px-3.5">Mode</th>
                <th className="py-2.5 px-3.5">Est. Delivery</th>
                <th className="py-2.5 px-3.5">Rating</th>
                <th className="py-2.5 px-3.5 text-right">Shipping Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.couriers.slice(0, 8).map((c) => (
                <tr
                  key={String(c.courierId)}
                  className={c.isRecommended ? "bg-emerald-50/35" : "hover:bg-slate-50/70"}
                >
                  <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      <span>{c.courierName}</span>
                      {c.isRecommended && (
                        <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                          Best Rate
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium ${
                        c.isSurface
                          ? "bg-slate-100 text-slate-700"
                          : "bg-sky-50 text-sky-700"
                      }`}
                    >
                      {c.isSurface ? (
                        <Truck className="w-3 h-3" />
                      ) : (
                        <Plane className="w-3 h-3" />
                      )}
                      {c.isSurface ? "Surface" : "Air"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-slate-600">{c.etd}</td>
                  <td className="py-2.5 px-3.5">
                    <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                      {c.rating.toFixed(1)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-900 text-sm">
                    ₹{c.rate.toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : result && !loading && !error ? (
        <div className="border border-dashed border-slate-200 rounded-xl px-4 py-6 text-center text-xs text-slate-500 bg-slate-50/60">
          Live courier rates will appear here once <strong>Shiprocket</strong> credentials are configured.
        </div>
      ) : null}
    </div>
  );
};
