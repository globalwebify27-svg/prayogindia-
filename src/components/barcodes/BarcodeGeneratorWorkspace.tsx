"use client";

import React, { useEffect, useMemo, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  ScanBarcode,
  Printer,
  Download,
  Search,
  RefreshCw,
  Check,
  AlertTriangle,
  ExternalLink,
  Package,
  Edit3,
} from "lucide-react";
import {
  buildCode128SvgString,
  encodeCode128B,
  sanitizeCode128B,
} from "@/lib/code128";

interface BarcodeProductRow {
  id: string;
  name: string;
  sku: string;
  brand?: string;
  category?: string | { name: string };
  categoryName?: string;
  price: number;
  mrp?: number;
  gstPercent?: number;
  stock?: number;
  description?: string;
  shortDescription?: string[];
  weightGrams?: number;
}

type LabelSizeId = "50x25" | "50x38" | "75x50" | "a4-24";

const LABEL_SIZES: Record<
  LabelSizeId,
  {
    label: string;
    subtitle: string;
    widthMm: number;
    heightMm: number;
    barcodeHeight: number;
    pageCss: string;
    isSheet?: boolean;
  }
> = {
  "50x25": {
    label: "50 × 25 mm",
    subtitle: "Compact Sticker",
    widthMm: 50,
    heightMm: 25,
    barcodeHeight: 34,
    pageCss: "@page { size: 50mm 25mm; margin: 0; }",
  },
  "50x38": {
    label: "50 × 38 mm",
    subtitle: "Standard Thermal",
    widthMm: 50,
    heightMm: 38,
    barcodeHeight: 44,
    pageCss: "@page { size: 50mm 38mm; margin: 0; }",
  },
  "75x50": {
    label: "75 × 50 mm",
    subtitle: "Detailed Warehouse",
    widthMm: 75,
    heightMm: 50,
    barcodeHeight: 54,
    pageCss: "@page { size: 75mm 50mm; margin: 0; }",
  },
  "a4-24": {
    label: "A4 Sheet (24)",
    subtitle: "3 × 8 Grid (Laser/Inkjet)",
    widthMm: 64,
    heightMm: 34,
    barcodeHeight: 38,
    pageCss: "@page { size: A4; margin: 8mm; }",
    isSheet: true,
  },
};

function getCategoryLabel(p: BarcodeProductRow): string {
  if (typeof p.category === "object" && p.category?.name) return p.category.name;
  if (typeof p.category === "string" && p.category) return p.category;
  return p.categoryName || "General";
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const InlineCode128: React.FC<{
  value: string;
  height?: number;
  showText?: boolean;
}> = ({ value, height = 44, showText = true }) => {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  const fontSize = 11;
  const totalHeight = showText ? height + fontSize + 5 : height;

  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} ${totalHeight}`}
      className="w-full h-auto block"
      style={{ maxHeight: `${totalHeight}px` }}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Barcode ${encoded.sanitizedValue}`}
    >
      <rect width={encoded.totalWidth} height={totalHeight} fill="#fff" />
      {encoded.bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.width}
          height={height}
          fill="#000"
        />
      ))}
      {showText && (
        <text
          x={encoded.totalWidth / 2}
          y={height + fontSize + 1}
          textAnchor="middle"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize={fontSize}
          fontWeight={700}
          fill="#000"
          letterSpacing="1"
        >
          {encoded.sanitizedValue}
        </text>
      )}
    </svg>
  );
};

interface ScannedProductDetail {
  id: string;
  name: string;
  sku: string;
  slug: string;
  brand?: string | null;
  description?: string | null;
  shortDescription: string[];
  price: number;
  mrp?: number | null;
  purchasePrice?: number | null;
  minSellingPrice?: number | null;
  maxDiscountPct?: number | null;
  gstRate: number;
  weight?: number | null;
  inStock: boolean;
  stockSummary: { physical: number; reserved: number; available: number };
  storeInventory: Array<{
    storeId: string;
    storeCode: string;
    storeName: string;
    city: string;
    physical: number;
    reserved: number;
    available: number;
    status: string;
  }>;
  categoryPath: string[];
  images: string[];
  hideFromStorefront: boolean;
  isPopular: boolean;
  shippingTag: string;
}

interface BarcodeGeneratorWorkspaceProps {
  productsApiUrl?: string;
  catalogHref?: string;
}

function BarcodeGeneratorContent({
  productsApiUrl = "/api/admin/products?limit=50",
  catalogHref = "/admin/products",
}: BarcodeGeneratorWorkspaceProps) {
  const searchParams = useSearchParams();
  const initialSkuParam = searchParams?.get("sku")?.trim().toLowerCase() || "";

  const [activeMode, setActiveMode] = useState<"generate" | "scan">(
    searchParams?.get("tab") === "scan" ? "scan" : "generate",
  );
  const [scanInput, setScanInput] = useState("");
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scannedProduct, setScannedProduct] =
    useState<ScannedProductDetail | null>(null);

  const handleScanLookup = async (rawCode?: string) => {
    const code = (rawCode ?? scanInput).trim();
    if (!code) return;
    setScanLoading(true);
    setScanError(null);
    setScannedProduct(null);
    try {
      const res = await fetch(
        `/api/admin/barcodes/lookup?code=${encodeURIComponent(code)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok || !json?.success || !json.data) {
        setScanError(json?.message || `No product found for "${code}".`);
        return;
      }
      setScannedProduct(json.data);
    } catch {
      setScanError("Network error while looking up scanned product.");
    } finally {
      setScanLoading(false);
    }
  };

  const [products, setProducts] = useState<BarcodeProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiesByProduct, setCopiesByProduct] = useState<Record<string, number>>(
    {},
  );
  const [customBarcode, setCustomBarcode] = useState("");
  const [sizeId, setSizeId] = useState<LabelSizeId>("50x38");

  // Toggleable fields printed on each label
  const [showBrandHeader, setShowBrandHeader] = useState(true);
  const [showName, setShowName] = useState(true);
  const [showSku, setShowSku] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showCategory, setShowCategory] = useState(false);
  const [showGst, setShowGst] = useState(true);
  const [showBarcodeText, setShowBarcodeText] = useState(true);
  const [showStock, setShowStock] = useState(false);
  const [showDescription, setShowDescription] = useState(false);
  const [showBrandName, setShowBrandName] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [showWeight, setShowWeight] = useState(false);
  const [showWebsite, setShowWebsite] = useState(false);
  const [showPackedDate, setShowPackedDate] = useState(false);
  const [barcodeOnlyMode, setBarcodeOnlyMode] = useState(true);

  const getProductDescriptionSnippet = (p: BarcodeProductRow): string => {
    const shortLine = Array.isArray(p.shortDescription)
      ? p.shortDescription.find((s) => s && s.trim())
      : "";
    const raw = (shortLine || p.description || "").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    const maxLen = sizeId === "75x50" ? 110 : sizeId === "50x25" ? 45 : 75;
    return raw.length > maxLen ? `${raw.slice(0, maxLen - 1).trim()}…` : raw;
  };

  const loadProducts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(productsApiUrl, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !Array.isArray(json.data?.items)) {
        setError(json?.message || "Failed to load products.");
        return;
      }
      const items: BarcodeProductRow[] = (
        json.data.items as Array<
          BarcodeProductRow & { localStock?: number; quantity?: number }
        >
      ).map((item) => ({
        ...item,
        stock: item.localStock ?? item.quantity ?? item.stock ?? 0,
      }));
      setProducts(items);
      if (initialSkuParam) {
        const match = items.find(
          (p) =>
            p.sku?.toLowerCase() === initialSkuParam ||
            p.id.toLowerCase() === initialSkuParam,
        );
        if (match) {
          setSelectedIds([match.id]);
          return;
        }
      }
      if (items.length > 0 && selectedIds.length === 0) {
        setSelectedIds([items[0].id]);
      }
    } catch {
      setError("Network error while loading products.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        getCategoryLabel(p).toLowerCase().includes(q) ||
        (p.brand || "").toLowerCase().includes(q),
    );
  }, [products, search]);

  const selectedProducts = useMemo(
    () => products.filter((p) => selectedIds.includes(p.id)),
    [products, selectedIds],
  );

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAllFiltered = () => {
    if (
      filteredProducts.length > 0 &&
      filteredProducts.every((p) => selectedIds.includes(p.id))
    ) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredProducts.map((p) => p.id));
    }
  };

  const buildEncodedPayload = (p: BarcodeProductRow): string => {
    if (selectedProducts.length === 1 && customBarcode.trim()) {
      return sanitizeCode128B(customBarcode);
    }
    // Always encode the clean, short SKU into 1D Code-128B bars so bars stay thick,
    // high-contrast, and instantly scannable by every handheld scanner & phone camera.
    // All full product details are fetched live when scanned in Scan & Product Details.
    return sanitizeCode128B(p.sku || p.id.slice(0, 12).toUpperCase());
  };

  const getBarcodeValue = (p: BarcodeProductRow) => buildEncodedPayload(p);

  const activeSize = LABEL_SIZES[sizeId];
  const totalLabelsToPrint = selectedProducts.reduce(
    (sum, p) => sum + Math.max(1, copiesByProduct[p.id] || 1),
    0,
  );

  const handlePrintLabels = () => {
    if (selectedProducts.length === 0 || typeof window === "undefined") return;
    const printWin = window.open("", "_blank", "width=900,height=700");
    if (!printWin) {
      window.print();
      return;
    }

    const labelCardsHtml: string[] = [];
    for (const p of selectedProducts) {
      const copies = Math.max(1, Math.min(200, copiesByProduct[p.id] || 1));
      const codeValue = getBarcodeValue(p);
      const barcodeSvg = buildCode128SvgString(codeValue, {
        height: barcodeOnlyMode ? 72 : activeSize.barcodeHeight,
        showText: showBarcodeText,
        fontSize: sizeId === "50x25" ? 9 : 11,
      });
      const mrp = Number(p.mrp || 0);
      const price = Number(p.price || 0);
      const gst = Number(p.gstPercent ?? 18);
      const category = getCategoryLabel(p);
      const descSnippet = showDescription ? getProductDescriptionSnippet(p) : "";
      const discountPct =
        mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;
      const packedDate = new Date().toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

      const cardMarkup = barcodeOnlyMode
        ? `<div class="label-card pure-barcode">
            <div class="barcode-wrap pure">${barcodeSvg}</div>
          </div>`
        : `
        <div class="label-card">
          ${
            showBrandHeader
              ? `<div class="brand-row">
                  <span class="brand">PRAYOG INDIA</span>
                  ${showGst ? `<span class="gst">Incl. ${gst}% GST</span>` : ""}
                </div>`
              : ""
          }
          ${showName ? `<div class="prod-name">${escapeHtml(p.name)}</div>` : ""}
          ${
            showDescription && descSnippet
              ? `<div class="prod-desc">${escapeHtml(descSnippet)}</div>`
              : ""
          }
          ${
            showCategory || showStock || showBrandName || showWeight
              ? `<div class="meta-row">
                  <span>${escapeHtml(
                    [
                      showBrandName && p.brand ? p.brand : "",
                      showCategory ? category : "",
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  )}</span>
                  <span>${escapeHtml(
                    [
                      showWeight && p.weightGrams ? `${p.weightGrams}g` : "",
                      showStock ? `Qty: ${Number(p.stock ?? 0)}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  )}</span>
                </div>`
              : ""
          }
          <div class="barcode-wrap">${barcodeSvg}</div>
          <div class="bottom-row">
            ${showSku ? `<span class="sku">SKU: ${escapeHtml(p.sku || codeValue)}</span>` : "<span></span>"}
            ${
              showPrice
                ? `<span class="price-group">
                    ${showMrp && mrp > price ? `<span class="mrp">₹${mrp.toLocaleString("en-IN")}</span>` : ""}
                    <span class="price">₹${price.toLocaleString("en-IN")}</span>
                    ${showDiscount && discountPct > 0 ? `<span class="disc">${discountPct}% OFF</span>` : ""}
                  </span>`
                : ""
            }
          </div>
          ${
            showPackedDate || showWebsite
              ? `<div class="foot-row">
                  <span>${showPackedDate ? `PKD: ${escapeHtml(packedDate)}` : ""}</span>
                  <span>${showWebsite ? "prayogindia.in" : ""}</span>
                </div>`
              : ""
          }
        </div>
      `;
      for (let i = 0; i < copies; i++) {
        labelCardsHtml.push(cardMarkup);
      }
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Prayog India — Barcode Labels (${totalLabelsToPrint})</title>
          <style>
            ${activeSize.pageCss}
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            }
            body {
              background: #fff;
              color: #000;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            ${
              activeSize.isSheet
                ? `.sheet {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 3mm;
                  }
                  .label-card {
                    border: 0.4pt solid #bbb;
                    border-radius: 1.5mm;
                    padding: 2mm 2.5mm;
                    height: 34mm;
                    display: flex;
                    flex-direction: column;
                    gap: 0.8mm;
                    overflow: hidden;
                    page-break-inside: avoid;
                  }`
                : `.label-card {
                    width: ${activeSize.widthMm}mm;
                    height: ${activeSize.heightMm}mm;
                    padding: ${sizeId === "50x25" ? "1.6mm 2.2mm" : "2.4mm 3mm"};
                    display: flex;
                    flex-direction: column;
                    gap: ${sizeId === "50x25" ? "0.6mm" : "1mm"};
                    page-break-after: always;
                    overflow: hidden;
                  }
                  .label-card:last-child { page-break-after: auto; }`
            }
            .label-card.pure-barcode {
              justify-content: center;
              align-items: center;
              padding: ${sizeId === "50x25" ? "2.5mm 3mm" : "4mm 4mm"};
            }
            .barcode-wrap.pure {
              flex: 1 1 auto;
              width: 100%;
              height: 100%;
              min-height: 0;
              padding: 0;
            }
            .brand-row {
              flex: 0 0 auto;
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 0.5pt solid #d4d4d4;
              padding-bottom: ${sizeId === "50x25" ? "0.5mm" : "0.8mm"};
            }
            .brand {
              font-size: ${sizeId === "50x25" ? "5.8pt" : sizeId === "75x50" ? "8pt" : "7pt"};
              font-weight: 900;
              letter-spacing: 0.5px;
              line-height: 1.1;
            }
            .gst {
              font-size: ${sizeId === "50x25" ? "4.8pt" : "5.8pt"};
              font-weight: 700;
              color: #333;
              line-height: 1.1;
            }
            .prod-name {
              flex: 0 0 auto;
              font-size: ${sizeId === "50x25" ? "6pt" : sizeId === "75x50" ? "8.5pt" : "7.2pt"};
              font-weight: 800;
              line-height: 1.2;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .prod-desc {
              flex: 0 0 auto;
              font-size: ${sizeId === "50x25" ? "4.6pt" : "5.6pt"};
              color: #444;
              line-height: 1.2;
              white-space: ${sizeId === "50x25" ? "nowrap" : "normal"};
              overflow: hidden;
              text-overflow: ellipsis;
              ${
                sizeId === "50x25"
                  ? ""
                  : "display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;"
              }
            }
            .meta-row {
              flex: 0 0 auto;
              display: flex;
              justify-content: space-between;
              font-size: ${sizeId === "50x25" ? "4.6pt" : "5.6pt"};
              color: #555;
              font-weight: 600;
              line-height: 1.15;
              gap: 2mm;
              white-space: nowrap;
              overflow: hidden;
            }
            .barcode-wrap {
              flex: 1 1 0;
              min-height: ${sizeId === "50x25" ? "7mm" : "11mm"};
              width: 100%;
              display: flex;
              align-items: center;
              justify-content: center;
              overflow: hidden;
              padding: 0.4mm 0;
            }
            .barcode-wrap svg {
              width: auto;
              max-width: 100%;
              height: 100%;
              max-height: 100%;
              display: block;
            }
            .bottom-row {
              flex: 0 0 auto;
              display: flex;
              justify-content: space-between;
              align-items: baseline;
              gap: 2mm;
              border-top: 0.5pt solid #d4d4d4;
              padding-top: ${sizeId === "50x25" ? "0.5mm" : "0.8mm"};
            }
            .sku {
              font-family: ui-monospace, Menlo, monospace;
              font-size: ${sizeId === "50x25" ? "5pt" : "6pt"};
              font-weight: 700;
              color: #222;
              white-space: nowrap;
            }
            .price-group {
              display: inline-flex;
              align-items: baseline;
              gap: 1.2mm;
              white-space: nowrap;
            }
            .mrp {
              font-size: ${sizeId === "50x25" ? "5pt" : "6pt"};
              color: #666;
              text-decoration: line-through;
            }
            .price {
              font-size: ${sizeId === "50x25" ? "6.8pt" : sizeId === "75x50" ? "10pt" : "8.2pt"};
              font-weight: 900;
            }
            .disc {
              font-size: ${sizeId === "50x25" ? "4.6pt" : "5.2pt"};
              font-weight: 800;
              border: 0.5pt solid #000;
              padding: 0.1mm 0.8mm;
              border-radius: 0.6mm;
            }
            .foot-row {
              flex: 0 0 auto;
              display: flex;
              justify-content: space-between;
              font-size: ${sizeId === "50x25" ? "4.4pt" : "5pt"};
              color: #555;
              font-weight: 600;
              line-height: 1.1;
            }
          </style>
        </head>
        <body>
          ${
            activeSize.isSheet
              ? `<div class="sheet">${labelCardsHtml.join("")}</div>`
              : labelCardsHtml.join("")
          }
          <script>
            window.onload = function() {
              setTimeout(function() { window.print(); }, 120);
            };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const handleDownloadSingleSvg = () => {
    const target = selectedProducts[0];
    if (!target) return;
    const codeValue = getBarcodeValue(target);
    const svg = buildCode128SvgString(codeValue, {
      height: activeSize.barcodeHeight + 16,
      showText: showBarcodeText,
      fontSize: 12,
    });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `barcode-${codeValue.replace(/[^a-zA-Z0-9_-]/g, "_")}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const previewProduct = selectedProducts[0] || products[0] || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <ScanBarcode className="w-6 h-6 text-[#2563EB]" />
            <span>Barcode Generator</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Generate real, scanner-ready Code-128B barcode stickers with full product details for thermal printers or A4 sheets.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeMode === "generate" && selectedProducts.length === 1 && (
            <button
              type="button"
              onClick={handleDownloadSingleSvg}
              className="h-9 px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download SVG</span>
            </button>
          )}
          {activeMode === "generate" && (
            <button
              type="button"
              disabled={selectedProducts.length === 0}
              onClick={handlePrintLabels}
              className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Labels ({totalLabelsToPrint})</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => setActiveMode("generate")}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeMode === "generate"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Generate Labels
        </button>
        <button
          type="button"
          onClick={() => setActiveMode("scan")}
          className={`px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeMode === "scan"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <ScanBarcode className="w-3.5 h-3.5" />
          Scan &amp; Product Details
        </button>
      </div>

      {activeMode === "scan" && (
        <div className="space-y-5">
          {/* Scanner Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleScanLookup();
            }}
            className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
          >
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-[#2563EB] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan barcode with USB/Bluetooth scanner or type SKU (e.g. PRG-ARD-006)..."
                className="w-full h-11 pl-10 pr-4 text-sm font-mono font-semibold bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 rounded-xl focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={scanLoading || !scanInput.trim()}
              className="h-11 px-6 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
            >
              {scanLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>{scanLoading ? "Looking up..." : "Lookup Product"}</span>
            </button>
          </form>

          {scanError && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          {scannedProduct && (
            <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs text-xs">
              {/* Top Product Header */}
              <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-start gap-5">
                <div className="w-28 h-28 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                  {scannedProduct.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={scannedProduct.images[0]}
                      alt={scannedProduct.name}
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Package className="w-8 h-8 text-slate-300" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                      SKU: {scannedProduct.sku}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                        scannedProduct.inStock
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {scannedProduct.inStock ? "In Stock" : "Out of Stock"}
                    </span>
                    {scannedProduct.hideFromStorefront && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                        B2B Only
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                      {scannedProduct.shippingTag}
                    </span>
                  </div>

                  <h2 className="text-lg font-bold text-slate-900">
                    {scannedProduct.name}
                  </h2>

                  {scannedProduct.categoryPath.length > 0 && (
                    <div className="text-[11px] text-slate-500 font-medium">
                      {scannedProduct.categoryPath.join(" › ")}
                      {scannedProduct.brand ? ` · ${scannedProduct.brand}` : ""}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={catalogHref}
                      className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-black text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Open in Catalog
                    </a>
                    {!scannedProduct.hideFromStorefront && (
                      <a
                        href={`/products/${scannedProduct.slug || scannedProduct.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        View Storefront
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds([scannedProduct.id]);
                        setCustomBarcode(scannedProduct.sku);
                        setActiveMode("generate");
                      }}
                      className="h-8 px-3 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-[#2563EB] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Labels
                    </button>
                  </div>
                </div>

                {/* Scanned Barcode Graphic */}
                <div className="w-full md:w-52 shrink-0 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <InlineCode128 value={scannedProduct.sku} height={38} showText />
                </div>
              </div>

              {/* Pricing & Stock KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100">
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Selling Price
                  </div>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                    ₹{scannedProduct.price.toLocaleString("en-IN")}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    MRP
                  </div>
                  <div className="text-base font-bold text-slate-600 mt-0.5 tabular-nums">
                    ₹{Number(scannedProduct.mrp || 0).toLocaleString("en-IN")}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Purchase Price
                  </div>
                  <div className="text-base font-bold text-slate-700 mt-0.5 tabular-nums">
                    {scannedProduct.purchasePrice != null
                      ? `₹${scannedProduct.purchasePrice.toLocaleString("en-IN")}`
                      : "—"}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    GST Rate
                  </div>
                  <div className="text-base font-bold text-slate-800 mt-0.5 tabular-nums">
                    {scannedProduct.gstRate}%
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Reserved (B2B)
                  </div>
                  <div className="text-base font-bold text-amber-700 mt-0.5 tabular-nums">
                    {scannedProduct.stockSummary.reserved}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Available / Physical
                  </div>
                  <div className="text-base font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                    {scannedProduct.stockSummary.available}{" "}
                    <span className="text-xs font-semibold text-slate-400">
                      / {scannedProduct.stockSummary.physical}
                    </span>
                  </div>
                </div>
              </div>

              {/* Store-wise Stock Breakdown */}
              {scannedProduct.storeInventory.length > 0 && (
                <div className="p-5 border-b border-slate-100 space-y-2.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Store-Wise Inventory Breakdown
                  </h3>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Branch</th>
                          <th className="py-2 px-3 text-center">Physical</th>
                          <th className="py-2 px-3 text-center">Reserved</th>
                          <th className="py-2 px-3 text-center">Available</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {scannedProduct.storeInventory.map((inv) => (
                          <tr key={inv.storeId}>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">
                              {inv.storeName}{" "}
                              <span className="font-mono text-[10.5px] text-slate-400">
                                ({inv.storeCode})
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono">
                              {inv.physical}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-amber-700 font-semibold">
                              {inv.reserved}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-emerald-700 font-bold">
                              {inv.available}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Description & Highlights */}
              {(scannedProduct.shortDescription.length > 0 ||
                scannedProduct.description) && (
                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                  {scannedProduct.shortDescription.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Key Highlights
                      </h3>
                      <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
                        {scannedProduct.shortDescription.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {scannedProduct.description && (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Description
                      </h3>
                      <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                        {scannedProduct.description}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeMode === "generate" && error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeMode === "generate" && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Product Selector Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-2xs">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by name, SKU, or category..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllFiltered}
                className="h-9 px-3 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer whitespace-nowrap"
              >
                {filteredProducts.length > 0 &&
                filteredProducts.every((p) => selectedIds.includes(p.id))
                  ? "Clear All"
                  : "Select All"}
              </button>
              <button
                type="button"
                onClick={loadProducts}
                className="h-9 w-9 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                title="Refresh catalog"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="max-h-[560px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-4 w-10"></th>
                  <th className="py-2.5 px-3">Product / SKU</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-4 text-center w-24">Copies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3 px-4"><div className="w-4 h-4 bg-slate-100 rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-48 bg-slate-100 rounded" /></td>
                      <td className="py-3 px-3"><div className="h-4 w-14 bg-slate-100 rounded ml-auto" /></td>
                      <td className="py-3 px-4"><div className="h-7 w-14 bg-slate-100 rounded mx-auto" /></td>
                    </tr>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400">
                      No products matched your search.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const checked = selectedIds.includes(p.id);
                    const copies = copiesByProduct[p.id] ?? 1;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => toggleProduct(p.id)}
                        className={`cursor-pointer transition-colors ${
                          checked ? "bg-blue-50/40" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="py-3 px-4">
                          <span
                            className={`w-4 h-4 rounded border inline-flex items-center justify-center transition-colors ${
                              checked
                                ? "bg-[#2563EB] border-[#2563EB] text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="font-mono font-semibold text-slate-600">
                              {p.sku || "NO-SKU"}
                            </span>
                            <span>·</span>
                            <span className="truncate max-w-[180px]">
                              {getCategoryLabel(p)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          ₹{Number(p.price || 0).toLocaleString("en-IN")}
                        </td>
                        <td
                          className="py-3 px-4 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="number"
                            min={1}
                            max={200}
                            disabled={!checked}
                            value={copies}
                            onChange={(e) =>
                              setCopiesByProduct((prev) => ({
                                ...prev,
                                [p.id]: Math.max(
                                  1,
                                  Math.min(200, parseInt(e.target.value, 10) || 1),
                                ),
                              }))
                            }
                            className="w-16 h-7 px-2 text-center font-mono font-bold rounded-lg border border-slate-200 bg-white disabled:opacity-40 focus:outline-none focus:border-[#2563EB]"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Label Preview & Controls */}
        <div className="lg:col-span-5 space-y-4">
          {/* Live Sticker Preview */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Live Label Preview
                </h2>
                <p className="text-[11px] text-slate-500">
                  {activeSize.label} · {activeSize.subtitle} · Code-128B
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Scanner Ready
              </span>
            </div>

            <div className="bg-slate-100/80 rounded-xl p-5 flex items-center justify-center min-h-[190px]">
              {previewProduct ? (
                barcodeOnlyMode ? (
                  <div className="bg-white border border-slate-300 rounded-md px-6 py-5 text-black shadow-md w-full max-w-[300px] flex flex-col items-center justify-center">
                    <InlineCode128
                      value={getBarcodeValue(previewProduct)}
                      height={72}
                      showText={showBarcodeText}
                    />
                  </div>
                ) : (
                <div
                  className="bg-white border-2 border-slate-900 rounded-md p-3.5 text-black shadow-md w-full flex flex-col justify-between gap-2"
                  style={{
                    maxWidth: sizeId === "75x50" ? "320px" : "260px",
                  }}
                >
                  {showBrandHeader && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black tracking-wider">
                        PRAYOG INDIA
                      </span>
                      {showGst && (
                        <span className="text-[9.5px] font-semibold text-neutral-600">
                          Incl. {Number(previewProduct.gstPercent ?? 18)}% GST
                        </span>
                      )}
                    </div>
                  )}

                  {showName && (
                    <div className="text-xs font-bold leading-snug truncate">
                      {previewProduct.name}
                    </div>
                  )}

                  {showDescription && getProductDescriptionSnippet(previewProduct) && (
                    <div className="text-[9.5px] text-neutral-600 leading-snug line-clamp-2">
                      {getProductDescriptionSnippet(previewProduct)}
                    </div>
                  )}

                  {(showCategory || showStock || showBrandName || showWeight) && (
                    <div className="flex items-center justify-between gap-2 text-[9.5px] font-semibold text-neutral-500">
                      <span className="truncate">
                        {[
                          showBrandName && previewProduct.brand
                            ? previewProduct.brand
                            : "",
                          showCategory ? getCategoryLabel(previewProduct) : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="whitespace-nowrap">
                        {[
                          showWeight && previewProduct.weightGrams
                            ? `${previewProduct.weightGrams}g`
                            : "",
                          showStock
                            ? `Qty: ${Number(previewProduct.stock ?? 0)}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  )}

                  <div className="py-1">
                    <InlineCode128
                      value={getBarcodeValue(previewProduct)}
                      height={activeSize.barcodeHeight}
                      showText={showBarcodeText}
                    />
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    {showSku ? (
                      <span className="font-mono text-[9.5px] font-bold text-neutral-700">
                        SKU: {previewProduct.sku || getBarcodeValue(previewProduct)}
                      </span>
                    ) : (
                      <span />
                    )}
                    {showPrice && (
                      <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
                        {showMrp &&
                          Number(previewProduct.mrp || 0) >
                            Number(previewProduct.price || 0) && (
                            <span className="text-[9.5px] text-neutral-500 line-through">
                              ₹{Number(previewProduct.mrp).toLocaleString("en-IN")}
                            </span>
                          )}
                        <span className="text-sm font-black">
                          ₹{Number(previewProduct.price || 0).toLocaleString("en-IN")}
                        </span>
                        {showDiscount &&
                          Number(previewProduct.mrp || 0) >
                            Number(previewProduct.price || 0) && (
                            <span className="text-[8.5px] font-black border border-slate-900 px-1 rounded">
                              {Math.round(
                                ((Number(previewProduct.mrp) -
                                  Number(previewProduct.price)) /
                                  Number(previewProduct.mrp)) *
                                  100,
                              )}
                              % OFF
                            </span>
                          )}
                      </span>
                    )}
                  </div>

                  {(showPackedDate || showWebsite) && (
                    <div className="flex items-center justify-between text-[8.5px] font-semibold text-neutral-500 border-t border-dashed border-neutral-300 pt-1 mt-0.5">
                      <span>
                        {showPackedDate
                          ? `PKD: ${new Date().toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}`
                          : ""}
                      </span>
                      <span>{showWebsite ? "prayogindia.in" : ""}</span>
                    </div>
                  )}
                </div>
                )
              ) : (
                <div className="text-xs text-slate-400">
                  Select a product to preview its barcode sticker.
                </div>
              )}
            </div>

            {selectedProducts.length === 1 && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Custom Barcode Value{" "}
                  <span className="font-normal text-slate-400">
                    (Optional — defaults to SKU)
                  </span>
                </label>
                <input
                  type="text"
                  value={customBarcode}
                  onChange={(e) => setCustomBarcode(e.target.value)}
                  placeholder={selectedProducts[0].sku || "PRG-0001"}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-mono text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-[#2563EB]"
                />
              </div>
            )}
          </div>

          {/* Size Presets & Field Toggles */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-4 text-xs">
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Label Size Preset
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(LABEL_SIZES) as LabelSizeId[]).map((id) => {
                  const cfg = LABEL_SIZES[id];
                  const active = sizeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSizeId(id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-blue-50/70 border-[#2563EB] text-slate-900"
                          : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <div className="font-bold">{cfg.label}</div>
                      <div className="text-[10.5px] text-slate-500">
                        {cfg.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900">
                    Clean Barcode Only (Scanner Optimized)
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Prints thick, wide, high-contrast Code-128B bars encoding
                    only the short SKU so every laser scanner &amp; phone app
                    reads it instantly.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={barcodeOnlyMode}
                  onChange={(e) => setBarcodeOnlyMode(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#2563EB] cursor-pointer shrink-0"
                />
              </label>

              {barcodeOnlyMode && previewProduct && (
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[10.5px] text-slate-600 leading-relaxed">
                  Encoded value:{" "}
                  <strong className="font-mono text-slate-900">
                    {getBarcodeValue(previewProduct)}
                  </strong>{" "}
                  — scan in <strong>Scan &amp; Product Details</strong> to view
                  all live product details.
                </div>
              )}

              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 pt-1">
                {barcodeOnlyMode
                  ? "Label Options"
                  : "Details Shown on Label"}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "Brand Header", checked: showBrandHeader, set: setShowBrandHeader },
                  { label: "Product Name", checked: showName, set: setShowName },
                  { label: "SKU Code", checked: showSku, set: setShowSku },
                  { label: "Selling Price", checked: showPrice, set: setShowPrice },
                  { label: "MRP (Strike)", checked: showMrp, set: setShowMrp },
                  { label: "GST % Note", checked: showGst, set: setShowGst },
                  { label: "Barcode Text", checked: showBarcodeText, set: setShowBarcodeText },
                  { label: "Category", checked: showCategory, set: setShowCategory },
                  { label: "Stock Qty", checked: showStock, set: setShowStock },
                  { label: "Description", checked: showDescription, set: setShowDescription },
                  { label: "Brand Name", checked: showBrandName, set: setShowBrandName },
                  { label: "Discount %", checked: showDiscount, set: setShowDiscount },
                  { label: "Weight (g)", checked: showWeight, set: setShowWeight },
                  { label: "Packed Date", checked: showPackedDate, set: setShowPackedDate },
                  { label: "Website URL", checked: showWebsite, set: setShowWebsite },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-[#2563EB] cursor-pointer"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

export const BarcodeGeneratorWorkspace: React.FC<
  BarcodeGeneratorWorkspaceProps
> = (props) => {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-xs text-slate-500">Loading Barcode Generator...</div>
      }
    >
      <BarcodeGeneratorContent {...props} />
    </Suspense>
  );
};
