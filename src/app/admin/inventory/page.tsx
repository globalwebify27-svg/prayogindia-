"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  History,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Truck,
  X,
} from "lucide-react";
import {
  INITIAL_STOCK_ADJUSTMENTS,
  INITIAL_STOCK_TRANSFERS,
  InterStoreTransfer,
  StockAdjustmentEntry,
} from "@/data/inventoryTransfersData";
import { PRODUCTS } from "@/data/mockData";

export interface InventoryItemRow {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  stock: number;
  ranchiStock: number;
  patnaStock: number;
  delhiStock: number;
  mumbaiStock: number;
  reservedStock: number;
  inStock: boolean;
  shippingTag: string;
}

type InventoryTab = "stock" | "transfers" | "adjustments";
type StoreKey = "ALL" | "RANCHI" | "PATNA" | "DELHI" | "MUMBAI";
type StockStatusFilter = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

type TransferRow = InterStoreTransfer & {
  rawStatus?: string;
  items?: Array<{ name?: string; productName?: string; sku?: string; quantity: number }>;
};

interface ApiStoreStockEntry {
  stock?: number;
  allocated?: number;
}

interface ApiInventoryMatrixRow {
  productId?: string;
  id?: string;
  name: string;
  sku: string;
  category?: string;
  basePrice?: number;
  price?: number;
  totalNetworkStock?: number;
  stock?: number;
  storeStocks?: Record<string, ApiStoreStockEntry>;
  ranchiStock?: number;
  patnaStock?: number;
  delhiStock?: number;
  mumbaiStock?: number;
  centralStock?: number;
}

interface ApiTransactionRow {
  id: string;
  storeId?: string;
  productId: string;
  productName?: string;
  sku?: string;
  quantityBefore: number;
  quantityChange: number;
  quantityAfter: number;
  notes?: string;
  transactionType: string;
  userId?: string;
  createdAt: string;
}

const STORE_META: Array<{
  key: Exclude<StoreKey, "ALL">;
  id: "ranchi" | "patna" | "delhi" | "mumbai";
  label: string;
  sublabel: string;
}> = [
  { key: "RANCHI", id: "ranchi", label: "Ranchi", sublabel: "Main Hub" },
  { key: "PATNA", id: "patna", label: "Patna", sublabel: "Branch" },
  { key: "DELHI", id: "delhi", label: "Delhi", sublabel: "NCR Hub" },
  { key: "MUMBAI", id: "mumbai", label: "Mumbai", sublabel: "West Hub" },
];

const STORE_SHORT_LABEL: Record<string, string> = {
  ranchi: "Ranchi",
  patna: "Patna",
  delhi: "Delhi",
  mumbai: "Mumbai",
};

function stockBadgeClass(qty: number): string {
  if (qty <= 0) return "bg-slate-100 text-slate-400 border-slate-200/70";
  if (qty <= 5) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

function normalizeTransferStatus(
  status?: string,
  rawStatus?: string,
): { label: string; tone: "amber" | "blue" | "emerald" | "rose"; step: string } {
  const raw = (rawStatus || "").toUpperCase();
  if (status === "Received & Stock Updated" || raw === "RECEIVED" || raw === "COMPLETED") {
    return { label: "Received", tone: "emerald", step: "RECEIVED" };
  }
  if (
    status === "Dispatched & In Transit" ||
    raw === "DISPATCHED" ||
    raw === "IN_TRANSIT"
  ) {
    return { label: "In Transit", tone: "blue", step: "IN_TRANSIT" };
  }
  if (status === "Cancelled" || raw === "CANCELLED" || raw === "REJECTED") {
    return { label: "Cancelled", tone: "rose", step: "CANCELLED" };
  }
  return { label: "Requested", tone: "amber", step: "REQUESTED" };
}

function paginateRows<T>(rows: T[], requestedPage: number, pageSize: number) {
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  return {
    slice: rows.slice(startIndex, endIndex),
    currentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
  };
}

function getPageNumbers(currentPage: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

function TablePagination({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  if (totalItems === 0) return null;

  const pageNumbers = getPageNumbers(currentPage, totalPages);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
      <div className="flex items-center gap-3 text-slate-500 font-medium">
        <span>
          Showing <span className="font-bold text-slate-800">{startIndex + 1}</span>–
          <span className="font-bold text-slate-800">{endIndex}</span> of{" "}
          <span className="font-bold text-slate-800">{totalItems}</span>
        </span>
        <label className="inline-flex items-center gap-1.5">
          <span>Rows:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
          >
            {[10, 15, 25, 50].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {pageNumbers.map((entry, idx) =>
          entry === "ellipsis" ? (
            <span key={`ellipsis-${idx}`} className="px-2 text-slate-400 select-none">
              ...
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              className={`min-w-[1.85rem] h-7 px-2 rounded-lg font-semibold transition-colors cursor-pointer ${
                entry === currentPage
                  ? "bg-[#2563EB] text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {entry}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          aria-label="Next page"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function AdminInventoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [items, setItems] = useState<InventoryItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState<StoreKey>("ALL");
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [pageSize, setPageSize] = useState<number>(15);
  const [stockPage, setStockPage] = useState<number>(1);
  const [transfersPage, setTransfersPage] = useState<number>(1);
  const [historyPage, setHistoryPage] = useState<number>(1);

  const urlTab = searchParams.get("tab");
  const activeTab: InventoryTab =
    urlTab === "transfers" || urlTab === "adjustments" ? urlTab : "stock";

  const switchTab = (tab: InventoryTab) => {
    const target = tab === "stock" ? "/admin/inventory" : `/admin/inventory?tab=${tab}`;
    router.replace(target, { scroll: false });
  };

  // Transfers & Audit History State
  const [transfers, setTransfers] = useState<TransferRow[]>(INITIAL_STOCK_TRANSFERS);
  const [adjustments, setAdjustments] = useState<StockAdjustmentEntry[]>(INITIAL_STOCK_ADJUSTMENTS);
  const [selectedInspectTransfer, setSelectedInspectTransfer] = useState<TransferRow | null>(
    null,
  );

  // Toast Notification State
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(
    null,
  );

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Modal States
  const [showAddStockModal, setShowAddStockModal] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [addStockStore, setAddStockStore] = useState<"ranchi" | "patna" | "delhi" | "mumbai">(
    "ranchi",
  );
  const [addStockQuantity, setAddStockQuantity] = useState<number>(25);
  const [addStockNotes, setAddStockNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferSource, setTransferSource] = useState<string>("ranchi");
  const [transferDest, setTransferDest] = useState<string>("patna");
  const [transferProductId, setTransferProductId] = useState<string>("");
  const [transferQty, setTransferQty] = useState<number>(5);
  const [transferNotes, setTransferNotes] = useState<string>("");

  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustStore, setAdjustStore] = useState<string>("ranchi");
  const [adjustProductId, setAdjustProductId] = useState<string>("");
  const [adjustQuantity, setAdjustQuantity] = useState<number>(-1);
  const [adjustReason, setAdjustReason] =
    useState<StockAdjustmentEntry["reason"]>("Physical count correction");
  const [adjustNotes, setAdjustNotes] = useState<string>("");

  const fetchInventory = useCallback(() => {
    return fetch("/api/admin/inventory")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          const mapped: InventoryItemRow[] = data.data.map((item: ApiInventoryMatrixRow) => {
            const ranchi =
              item.storeStocks?.ranchi?.stock ?? item.ranchiStock ?? item.centralStock ?? 0;
            const patna = item.storeStocks?.patna?.stock ?? item.patnaStock ?? 0;
            const delhi = item.storeStocks?.delhi?.stock ?? item.delhiStock ?? 0;
            const mumbai = item.storeStocks?.mumbai?.stock ?? item.mumbaiStock ?? 0;
            const reserved =
              (item.storeStocks?.ranchi?.allocated ?? 0) +
              (item.storeStocks?.patna?.allocated ?? 0) +
              (item.storeStocks?.delhi?.allocated ?? 0) +
              (item.storeStocks?.mumbai?.allocated ?? 0);
            const total = item.totalNetworkStock ?? item.stock ?? ranchi + patna + delhi + mumbai;

            return {
              id: item.productId || item.id || item.sku,
              name: item.name,
              sku: item.sku,
              category: item.category || "Components",
              price: item.basePrice || item.price || 0,
              stock: total,
              ranchiStock: ranchi,
              patnaStock: patna,
              delhiStock: delhi,
              mumbaiStock: mumbai,
              reservedStock: reserved,
              inStock: total > 0,
              shippingTag: "Standard",
            };
          });
          setItems(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const fetchTransactions = useCallback(() => {
    return fetch("/api/admin/inventory?mode=transactions&limit=250")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          setAdjustments(
            data.data.map((t: ApiTransactionRow) => {
              const isUuid = (str?: string) =>
                Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(str));
              const shortRef = isUuid(t.id) ? `ADJ-${t.id.slice(0, 6).toUpperCase()}` : t.id;

              let userLabel = t.userId || "Admin";
              if (isUuid(userLabel)) {
                const n = (t.notes || "").toLowerCase();
                if (n.includes("website") || n.includes("online")) userLabel = "Online Order";
                else if (n.includes("pos")) userLabel = "POS Counter";
                else userLabel = "Admin";
              }

              let cleanReason = t.transactionType || "Adjustment";
              const noteLower = (t.notes || "").toLowerCase();
              if (
                noteLower.includes("website") ||
                noteLower.includes("online") ||
                t.transactionType === "SALE" ||
                t.transactionType === "ONLINE_FULFILLMENT"
              ) {
                cleanReason = "Order Sale";
              } else if (
                noteLower.includes("restock") ||
                noteLower.includes("inward") ||
                t.transactionType === "RESTOCK"
              ) {
                cleanReason = "Stock Added";
              } else if (
                noteLower.includes("transfer") ||
                t.transactionType?.includes("TRANSFER")
              ) {
                cleanReason = "Store Transfer";
              } else if (noteLower.includes("damaged")) {
                cleanReason = "Damaged";
              } else if (noteLower.includes("lost")) {
                cleanReason = "Lost";
              } else if (noteLower.includes("return") || t.transactionType === "RETURN") {
                cleanReason = "Return";
              } else if (t.transactionType === "ADJUSTMENT") {
                cleanReason = "Manual Count";
              }

              const storeKey = (t.storeId || "ranchi").toLowerCase();
              return {
                id: t.id,
                adjustmentNumber: shortRef,
                storeCode: storeKey.toUpperCase(),
                storeName: STORE_SHORT_LABEL[storeKey] || storeKey.toUpperCase(),
                productId: t.productId,
                productName: t.productName || t.productId,
                sku: t.sku || "",
                previousStock: t.quantityBefore,
                adjustmentQuantity: t.quantityChange,
                newStock: t.quantityAfter,
                reason: cleanReason as StockAdjustmentEntry["reason"],
                adjustedBy: userLabel,
                timestamp: t.createdAt.replace("T", " ").slice(0, 16),
                notes: t.notes || "",
              };
            }),
          );
        }
      })
      .catch(() => {});
  }, []);

  const fetchTransfers = useCallback(() => {
    return fetch("/api/admin/transfers")
      .then((res) => res.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          setTransfers(json.data);
        }
      })
      .catch(() => {});
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchInventory(), fetchTransactions(), fetchTransfers()]);
    setLoading(false);
  }, [fetchInventory, fetchTransactions, fetchTransfers]);

  useEffect(() => {
    Promise.all([fetchInventory(), fetchTransactions(), fetchTransfers()]).finally(() => {
      setLoading(false);
    });
  }, [fetchInventory, fetchTransactions, fetchTransfers]);

  // Product options for modals (live DB products with fallback to mockData)
  const productOptions = useMemo(() => {
    if (items.length > 0) {
      return items.map((i) => ({ id: i.id, name: i.name, sku: i.sku }));
    }
    return PRODUCTS.map((p) => ({ id: p.id, name: p.name, sku: p.sku }));
  }, [items]);

  const effectiveSelectedProductId = selectedProductId || productOptions[0]?.id || "";
  const effectiveTransferProductId = transferProductId || productOptions[0]?.id || "";
  const effectiveAdjustProductId = adjustProductId || productOptions[0]?.id || "";

  const handleOpenAddStock = (item?: InventoryItemRow) => {
    const targetId = item?.id || productOptions[0]?.id || "";
    setSelectedProductId(targetId);
    setAddStockStore(
      storeFilter !== "ALL"
        ? (storeFilter.toLowerCase() as "ranchi" | "patna" | "delhi" | "mumbai")
        : "ranchi",
    );
    setAddStockQuantity(25);
    setAddStockNotes("");
    setShowAddStockModal(true);
  };

  const handleOpenAdjustModal = (item?: InventoryItemRow) => {
    const targetId = item?.id || productOptions[0]?.id || "";
    setAdjustProductId(targetId);
    setAdjustStore(storeFilter !== "ALL" ? storeFilter.toLowerCase() : "ranchi");
    setAdjustQuantity(-1);
    setAdjustReason("Physical count correction");
    setAdjustNotes("");
    setShowAdjustModal(true);
  };

  const handleSubmitAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSelectedProductId || addStockQuantity <= 0) {
      showToast("error", "Select a product and enter a quantity greater than 0.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: addStockStore,
          productId: effectiveSelectedProductId,
          quantityChange: Number(addStockQuantity),
          transactionType: "RESTOCK",
          reason: addStockNotes.trim() || `Restock inward to ${addStockStore}`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowAddStockModal(false);
        await Promise.all([fetchInventory(), fetchTransactions()]);
        showToast(
          "success",
          `Added +${addStockQuantity} units to ${STORE_SHORT_LABEL[addStockStore] || addStockStore}.`,
        );
      } else {
        showToast("error", data.message || "Failed to add stock.");
      }
    } catch {
      showToast("error", "Failed to add stock.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferSource === transferDest) {
      showToast("error", "From and To stores must be different.");
      return;
    }
    if (!effectiveTransferProductId || transferQty <= 0) {
      showToast("error", "Select a product and enter a valid quantity.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/admin/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceStoreId: transferSource,
          destinationStoreId: transferDest,
          items: [{ productId: effectiveTransferProductId, quantity: Number(transferQty) }],
          notes: transferNotes.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowTransferModal(false);
        setTransferNotes("");
        switchTab("transfers");
        await Promise.all([fetchInventory(), fetchTransactions(), fetchTransfers()]);
        showToast("success", data.message || "Transfer created.");
      } else {
        showToast("error", data.message || "Transfer failed.");
      }
    } catch {
      showToast("error", "Transfer request failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAdjustProductId || adjustQuantity === 0) {
      showToast("error", "Select a product and enter a non-zero quantity.");
      return;
    }

    setIsSubmitting(true);
    try {
      const reasonText = adjustNotes.trim()
        ? `${adjustReason}: ${adjustNotes.trim()}`
        : adjustReason;
      const res = await fetch("/api/admin/inventory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: adjustStore,
          productId: effectiveAdjustProductId,
          quantityChange: Number(adjustQuantity),
          transactionType: "ADJUSTMENT",
          reason: reasonText,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowAdjustModal(false);
        setAdjustNotes("");
        await Promise.all([fetchInventory(), fetchTransactions()]);
        showToast("success", "Stock adjustment saved.");
      } else {
        showToast("error", data.message || "Adjustment failed.");
      }
    } catch {
      showToast("error", "Adjustment request failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateTransferStatus = async (
    transferId: string,
    newStatus: "APPROVED" | "IN_TRANSIT" | "RECEIVED" | "CANCELLED",
  ) => {
    try {
      const res = await fetch("/api/admin/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transferId, status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setTransfers((prev) =>
          prev.map((t) => {
            if (t.id !== transferId) return t;
            const statusLabel =
              newStatus === "RECEIVED"
                ? "Received & Stock Updated"
                : newStatus === "IN_TRANSIT"
                  ? "Dispatched & In Transit"
                  : newStatus === "APPROVED"
                    ? "Approved"
                    : "Cancelled";
            return {
              ...t,
              status: statusLabel,
              receivedAt:
                newStatus === "RECEIVED"
                  ? new Date().toISOString().replace("T", " ").slice(0, 16)
                  : t.receivedAt,
            };
          }),
        );
        await Promise.all([fetchInventory(), fetchTransactions()]);
        showToast("success", data.message || `Transfer updated.`);
      } else {
        showToast("error", data.message || "Failed to update transfer.");
      }
    } catch {
      showToast("error", "Failed to update transfer.");
    }
  };

  // Summary Metrics
  const summary = useMemo(() => {
    const totals = {
      ALL: items.reduce((s, i) => s + i.stock, 0),
      RANCHI: items.reduce((s, i) => s + i.ranchiStock, 0),
      PATNA: items.reduce((s, i) => s + i.patnaStock, 0),
      DELHI: items.reduce((s, i) => s + i.delhiStock, 0),
      MUMBAI: items.reduce((s, i) => s + i.mumbaiStock, 0),
    };
    const counts = {
      ALL: items.length,
      RANCHI: items.filter((i) => i.ranchiStock > 0).length,
      PATNA: items.filter((i) => i.patnaStock > 0).length,
      DELHI: items.filter((i) => i.delhiStock > 0).length,
      MUMBAI: items.filter((i) => i.mumbaiStock > 0).length,
    };
    const lowOrOutCount = items.filter((i) => i.stock <= 5).length;
    return { totals, counts, lowOrOutCount };
  }, [items]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    items.forEach((i) => {
      if (i.category) cats.add(i.category);
    });
    return Array.from(cats).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return items.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);

      const matchesCategory =
        categoryFilter === "ALL" ||
        item.category.toLowerCase() === categoryFilter.toLowerCase();

      const activeStoreQty =
        storeFilter === "RANCHI"
          ? item.ranchiStock
          : storeFilter === "PATNA"
            ? item.patnaStock
            : storeFilter === "DELHI"
              ? item.delhiStock
              : storeFilter === "MUMBAI"
                ? item.mumbaiStock
                : item.stock;

      const matchesStore = storeFilter === "ALL" || activeStoreQty > 0;

      let matchesStatus = true;
      if (statusFilter === "IN_STOCK") matchesStatus = activeStoreQty > 5;
      else if (statusFilter === "LOW_STOCK")
        matchesStatus = activeStoreQty > 0 && activeStoreQty <= 5;
      else if (statusFilter === "OUT_OF_STOCK") matchesStatus = activeStoreQty === 0;

      return matchesSearch && matchesCategory && matchesStore && matchesStatus;
    });
  }, [items, searchQuery, categoryFilter, storeFilter, statusFilter]);

  const stockPagination = useMemo(
    () => paginateRows(filteredItems, stockPage, pageSize),
    [filteredItems, stockPage, pageSize],
  );
  const transfersPagination = useMemo(
    () => paginateRows(transfers, transfersPage, pageSize),
    [transfers, transfersPage, pageSize],
  );
  const historyPagination = useMemo(
    () => paginateRows(adjustments, historyPage, pageSize),
    [adjustments, historyPage, pageSize],
  );

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setStockPage(1);
    setTransfersPage(1);
    setHistoryPage(1);
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Feedback Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold animate-in fade-in slide-in-from-bottom-2 ${
            toast.type === "success"
              ? "bg-emerald-950 text-white border-emerald-800"
              : "bg-rose-950 text-white border-rose-800"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Compact Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Inventory
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {items.length} products • {summary.totals.ALL.toLocaleString("en-IN")} units total
              {summary.lowOrOutCount > 0 ? ` • ${summary.lowOrOutCount} low or out` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={refreshAll}
            disabled={loading}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={() => handleOpenAdjustModal()}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>Adjust</span>
          </button>

          <button
            onClick={() => setShowTransferModal(true)}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
            <span>Transfer</span>
          </button>

          <button
            onClick={() => handleOpenAddStock()}
            className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Stock</span>
          </button>
        </div>
      </div>

      {/* Store Filter Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => {
            setStoreFilter("ALL");
            setStockPage(1);
            if (activeTab !== "stock") switchTab("stock");
          }}
          className={`bg-white p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
            storeFilter === "ALL" && activeTab === "stock"
              ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-xs"
              : "border-slate-200/80 hover:border-slate-300 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              All Stores
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              {summary.counts.ALL} SKUs
            </span>
          </div>
          <div className="text-lg font-black text-slate-900">
            {summary.totals.ALL.toLocaleString("en-IN")} units
          </div>
          <div className="text-[11px] text-slate-400 font-medium">Network total</div>
        </button>

        {STORE_META.map((store) => {
          const isSelected = storeFilter === store.key && activeTab === "stock";
          return (
            <button
              key={store.key}
              type="button"
              onClick={() => {
                setStoreFilter(storeFilter === store.key ? "ALL" : store.key);
                setStockPage(1);
                if (activeTab !== "stock") switchTab("stock");
              }}
              className={`bg-white p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                isSelected
                  ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-xs"
                  : "border-slate-200/80 hover:border-slate-300 shadow-2xs"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  {store.label}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {summary.counts[store.key]} in stock
                </span>
              </div>
              <div className="text-lg font-black text-slate-900">
                {summary.totals[store.key].toLocaleString("en-IN")} units
              </div>
              <div className="text-[11px] text-slate-400 font-medium">{store.sublabel}</div>
            </button>
          );
        })}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80 w-fit max-w-full overflow-x-auto scrollbar-none">
        <button
          onClick={() => switchTab("stock")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
            activeTab === "stock"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <Boxes className={`w-3.5 h-3.5 ${activeTab === "stock" ? "text-blue-600" : "text-slate-400"}`} />
          <span>Stock Levels</span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              activeTab === "stock" ? "bg-blue-50 text-blue-700" : "bg-slate-200/80 text-slate-600"
            }`}
          >
            {filteredItems.length}
          </span>
        </button>

        <button
          onClick={() => switchTab("transfers")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
            activeTab === "transfers"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <Truck
            className={`w-3.5 h-3.5 ${activeTab === "transfers" ? "text-blue-600" : "text-slate-400"}`}
          />
          <span>Transfers</span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              activeTab === "transfers"
                ? "bg-blue-50 text-blue-700"
                : "bg-slate-200/80 text-slate-600"
            }`}
          >
            {transfers.length}
          </span>
        </button>

        <button
          onClick={() => switchTab("adjustments")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
            activeTab === "adjustments"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
          }`}
        >
          <History
            className={`w-3.5 h-3.5 ${activeTab === "adjustments" ? "text-blue-600" : "text-slate-400"}`}
          />
          <span>History</span>
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              activeTab === "adjustments"
                ? "bg-blue-50 text-blue-700"
                : "bg-slate-200/80 text-slate-600"
            }`}
          >
            {adjustments.length}
          </span>
        </button>
      </div>

      {/* TAB 1: STOCK LEVELS */}
      {activeTab === "stock" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setStockPage(1);
                }}
                placeholder="Search product or SKU..."
                className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-2 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {availableCategories.length > 1 && (
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setStockPage(1);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                {(
                  [
                    { key: "ALL", label: "All" },
                    { key: "IN_STOCK", label: "In Stock" },
                    { key: "LOW_STOCK", label: "Low (1–5)" },
                    { key: "OUT_OF_STOCK", label: "Out (0)" },
                  ] as Array<{ key: StockStatusFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.key);
                      setStockPage(1);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      statusFilter === opt.key
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Stock Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-2.5 pr-4">Product</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap text-blue-700">Ranchi</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Patna</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Delhi</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Mumbai</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Total</th>
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 font-medium">
                      Loading inventory...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 font-medium">
                      No matching products found.
                    </td>
                  </tr>
                ) : (
                  stockPagination.slice.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4 max-w-xs">
                        <div className="font-bold text-slate-900 truncate" title={item.name}>
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">{item.sku}</div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block min-w-[2.25rem] px-2 py-0.5 rounded-lg border font-bold text-[11px] ${
                            item.ranchiStock > 0
                              ? "bg-blue-50 text-blue-800 border-blue-200"
                              : "bg-slate-100 text-slate-400 border-slate-200/70"
                          }`}
                        >
                          {item.ranchiStock}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block min-w-[2.25rem] px-2 py-0.5 rounded-lg border font-bold text-[11px] ${
                            item.patnaStock > 0
                              ? "bg-slate-100 text-slate-800 border-slate-200"
                              : "bg-slate-50 text-slate-400 border-slate-200/70"
                          }`}
                        >
                          {item.patnaStock}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block min-w-[2.25rem] px-2 py-0.5 rounded-lg border font-bold text-[11px] ${
                            item.delhiStock > 0
                              ? "bg-slate-100 text-slate-800 border-slate-200"
                              : "bg-slate-50 text-slate-400 border-slate-200/70"
                          }`}
                        >
                          {item.delhiStock}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block min-w-[2.25rem] px-2 py-0.5 rounded-lg border font-bold text-[11px] ${
                            item.mumbaiStock > 0
                              ? "bg-slate-100 text-slate-800 border-slate-200"
                              : "bg-slate-50 text-slate-400 border-slate-200/70"
                          }`}
                        >
                          {item.mumbaiStock}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block min-w-[2.5rem] px-2.5 py-0.5 rounded-lg border font-mono font-extrabold text-[11px] ${stockBadgeClass(
                            item.stock,
                          )}`}
                        >
                          {item.stock}
                        </span>
                        {item.reservedStock > 0 && (
                          <div className="text-[10px] text-amber-600 font-semibold mt-0.5">
                            {item.reservedStock} reserved
                          </div>
                        )}
                      </td>

                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleOpenAddStock(item)}
                            className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[11px] rounded-lg border border-emerald-200 transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add</span>
                          </button>

                          <button
                            onClick={() => handleOpenAdjustModal(item)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] rounded-lg border border-slate-200/70 transition-colors cursor-pointer"
                          >
                            Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            {...stockPagination}
            pageSize={pageSize}
            onPageChange={setStockPage}
            onPageSizeChange={handlePageSizeChange}
          />
        </div>
      )}

      {/* TAB 2: TRANSFERS */}
      {activeTab === "transfers" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Store Transfers</h2>
            <button
              onClick={() => setShowTransferModal(true)}
              className="px-3.5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Transfer</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <th className="pb-2.5 pr-4">Transfer</th>
                  <th className="pb-2.5 pr-4">Product</th>
                  <th className="pb-2.5 pr-4">Route</th>
                  <th className="pb-2.5 px-3 text-center">Qty</th>
                  <th className="pb-2.5 pr-4">Status</th>
                  <th className="pb-2.5 pl-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 font-medium">
                      No transfers found.
                    </td>
                  </tr>
                ) : (
                  transfersPagination.slice.map((trf) => {
                    const statusInfo = normalizeTransferStatus(
                      trf.status,
                      (trf as InterStoreTransfer & { rawStatus?: string }).rawStatus,
                    );
                    const toneClasses = {
                      emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
                      blue: "bg-blue-50 text-blue-700 border-blue-200",
                      rose: "bg-rose-50 text-rose-700 border-rose-200",
                      amber: "bg-amber-50 text-amber-700 border-amber-200",
                    }[statusInfo.tone];

                    return (
                      <tr key={trf.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">
                            {trf.transferNumber}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {trf.dispatchedAt || "—"}
                          </div>
                        </td>

                        <td className="py-3 pr-4 max-w-xs">
                          <div className="font-bold text-slate-900 truncate" title={trf.productName}>
                            {trf.productName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">{trf.sku}</div>
                        </td>

                        <td className="py-3 pr-4 font-semibold text-slate-700 whitespace-nowrap">
                          <span>{trf.sourceStoreName}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span>{trf.destinationStoreName}</span>
                        </td>

                        <td className="py-3 px-3 text-center whitespace-nowrap font-bold text-slate-900">
                          {trf.quantity}
                        </td>

                        <td className="py-3 pr-4 whitespace-nowrap">
                          <span
                            className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${toneClasses}`}
                          >
                            {statusInfo.label}
                          </span>
                        </td>

                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setSelectedInspectTransfer(trf)}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="View details"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {statusInfo.step === "REQUESTED" && (
                              <>
                                <button
                                  onClick={() => handleUpdateTransferStatus(trf.id, "IN_TRANSIT")}
                                  className="px-2.5 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg font-semibold text-[11px] cursor-pointer"
                                >
                                  Dispatch
                                </button>
                                <button
                                  onClick={() => handleUpdateTransferStatus(trf.id, "CANCELLED")}
                                  className="px-2 py-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg font-semibold text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            )}

                            {statusInfo.step === "IN_TRANSIT" && (
                              <button
                                onClick={() => handleUpdateTransferStatus(trf.id, "RECEIVED")}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-[11px] cursor-pointer"
                              >
                                Mark Received
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            {...transfersPagination}
            pageSize={pageSize}
            onPageChange={setTransfersPage}
            onPageSizeChange={handlePageSizeChange}
          />
        </div>
      )}

      {/* TAB 3: HISTORY / AUDIT LOG */}
      {activeTab === "adjustments" && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Stock History</h2>
            <button
              onClick={() => handleOpenAdjustModal()}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adjust Stock</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <th className="pb-2.5 pr-4">Ref & Date</th>
                  <th className="pb-2.5 pr-4">Store</th>
                  <th className="pb-2.5 pr-4">Product</th>
                  <th className="pb-2.5 pr-4">Reason</th>
                  <th className="pb-2.5 px-3 text-center">Change</th>
                  <th className="pb-2.5 pr-4">By</th>
                  <th className="pb-2.5 pl-2 text-right">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adjustments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 font-medium">
                      No stock history recorded yet.
                    </td>
                  </tr>
                ) : (
                  historyPagination.slice.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          {adj.adjustmentNumber}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{adj.timestamp}</div>
                      </td>

                      <td className="py-3 pr-4 font-semibold text-slate-700 whitespace-nowrap">
                        {adj.storeName}
                      </td>

                      <td className="py-3 pr-4 max-w-xs">
                        <div className="font-bold text-slate-900 truncate" title={adj.productName}>
                          {adj.productName}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">{adj.sku}</div>
                      </td>

                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            adj.adjustmentQuantity < 0 &&
                            (adj.reason?.includes("Damaged") || adj.reason?.includes("Lost"))
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : adj.adjustmentQuantity > 0
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {adj.reason}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs bg-slate-50 border border-slate-200/70 px-2.5 py-0.5 rounded-lg">
                          <span className="text-slate-400">{adj.previousStock}</span>
                          <span className="text-slate-300">→</span>
                          <span className="font-bold text-slate-900">{adj.newStock}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 rounded ${
                              adj.adjustmentQuantity < 0
                                ? "bg-rose-100 text-rose-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {adj.adjustmentQuantity > 0
                              ? `+${adj.adjustmentQuantity}`
                              : adj.adjustmentQuantity}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 pr-4 font-medium text-slate-700 whitespace-nowrap">
                        {adj.adjustedBy}
                      </td>

                      <td
                        className="py-3 pl-2 text-right text-slate-500 max-w-xs truncate"
                        title={adj.notes}
                      >
                        {adj.notes || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            {...historyPagination}
            pageSize={pageSize}
            onPageChange={setHistoryPage}
            onPageSizeChange={handlePageSizeChange}
          />
        </div>
      )}

      {/* MODAL: ADD STOCK */}
      {showAddStockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isSubmitting && setShowAddStockModal(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-md w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Add Stock</h3>
              <button
                onClick={() => !isSubmitting && setShowAddStockModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAddStock} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product</label>
                <select
                  value={effectiveSelectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                >
                  {productOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Store</label>
                  <select
                    value={addStockStore}
                    onChange={(e) =>
                      setAddStockStore(e.target.value as "ranchi" | "patna" | "delhi" | "mumbai")
                    }
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  >
                    <option value="ranchi">Ranchi (Main Hub)</option>
                    <option value="patna">Patna Branch</option>
                    <option value="delhi">Delhi NCR</option>
                    <option value="mumbai">Mumbai Hub</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={addStockQuantity}
                    onChange={(e) => setAddStockQuantity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notes <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={addStockNotes}
                  onChange={(e) => setAddStockNotes(e.target.value)}
                  placeholder="PO number, supplier, or batch ref"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowAddStockModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Save Stock"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TRANSFER STOCK */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isSubmitting && setShowTransferModal(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-md w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Transfer Stock</h3>
              <button
                onClick={() => !isSubmitting && setShowTransferModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTransfer} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">From</label>
                  <select
                    value={transferSource}
                    onChange={(e) => setTransferSource(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  >
                    <option value="ranchi">Ranchi</option>
                    <option value="patna">Patna</option>
                    <option value="delhi">Delhi</option>
                    <option value="mumbai">Mumbai</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">To</label>
                  <select
                    value={transferDest}
                    onChange={(e) => setTransferDest(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  >
                    <option value="patna">Patna</option>
                    <option value="delhi">Delhi</option>
                    <option value="mumbai">Mumbai</option>
                    <option value="ranchi">Ranchi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product</label>
                <select
                  value={effectiveTransferProductId}
                  onChange={(e) => setTransferProductId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                >
                  {productOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notes <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Reason for transfer"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Creating..." : "Create Transfer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADJUST STOCK */}
      {showAdjustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isSubmitting && setShowAdjustModal(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-md w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Adjust Stock</h3>
              <button
                onClick={() => !isSubmitting && setShowAdjustModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAdjustment} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product</label>
                <select
                  value={effectiveAdjustProductId}
                  onChange={(e) => setAdjustProductId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                >
                  {productOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Store</label>
                  <select
                    value={adjustStore}
                    onChange={(e) => setAdjustStore(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                  >
                    <option value="ranchi">Ranchi</option>
                    <option value="patna">Patna</option>
                    <option value="delhi">Delhi</option>
                    <option value="mumbai">Mumbai</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Change (+ or -)
                  </label>
                  <input
                    type="number"
                    required
                    value={adjustQuantity}
                    onChange={(e) => setAdjustQuantity(Number(e.target.value))}
                    placeholder="-1 or +5"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason</label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value as StockAdjustmentEntry["reason"])}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-900"
                >
                  <option value="Physical count correction">Count correction</option>
                  <option value="Damaged goods">Damaged</option>
                  <option value="Lost goods">Lost</option>
                  <option value="Returns">Return</option>
                  <option value="Internal consumption">Internal use</option>
                  <option value="Manual correction">Other</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notes <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="Short note"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowAdjustModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Save Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TRANSFER DETAILS */}
      {selectedInspectTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setSelectedInspectTransfer(null)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />
          <div className="relative max-w-md w-full bg-white rounded-2xl p-6 shadow-2xl z-10 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-400">Transfer Details</div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedInspectTransfer.transferNumber || selectedInspectTransfer.id}
                </h3>
              </div>
              <button
                onClick={() => setSelectedInspectTransfer(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">From</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {selectedInspectTransfer.sourceStoreName}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">To</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {selectedInspectTransfer.destinationStoreName}
                </div>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl p-2.5 bg-white">
              {selectedInspectTransfer.items && selectedInspectTransfer.items.length > 0 ? (
                selectedInspectTransfer.items.map(
                  (
                    it: { name?: string; productName?: string; sku?: string; quantity: number },
                    idx: number,
                  ) => (
                    <div key={idx} className="py-1.5 flex justify-between items-center">
                      <div>
                        <div className="font-bold text-slate-900">{it.name || it.productName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{it.sku}</div>
                      </div>
                      <span className="font-mono font-bold text-sm text-[#2563EB]">
                        ×{it.quantity}
                      </span>
                    </div>
                  ),
                )
              ) : (
                <div className="py-1.5 flex justify-between items-center">
                  <div>
                    <div className="font-bold text-slate-900">
                      {selectedInspectTransfer.productName}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {selectedInspectTransfer.sku}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-sm text-[#2563EB]">
                    ×{selectedInspectTransfer.quantity}
                  </span>
                </div>
              )}
            </div>

            {selectedInspectTransfer.notes && (
              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/70 p-2.5 rounded-xl">
                <span className="font-semibold text-slate-800">Note: </span>
                {selectedInspectTransfer.notes}
              </div>
            )}

            <div className="pt-2 flex items-center justify-between border-t border-slate-100">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {selectedInspectTransfer.status}
              </span>
              {(selectedInspectTransfer.status === "Draft / Requested" ||
                selectedInspectTransfer.rawStatus === "REQUESTED") && (
                <button
                  onClick={() => {
                    handleUpdateTransferStatus(selectedInspectTransfer.id, "IN_TRANSIT");
                    setSelectedInspectTransfer(null);
                  }}
                  className="px-3.5 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl font-semibold text-xs cursor-pointer"
                >
                  Dispatch Transfer
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminInventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-slate-400 font-medium">Loading inventory...</div>
      }
    >
      <AdminInventoryContent />
    </Suspense>
  );
}
