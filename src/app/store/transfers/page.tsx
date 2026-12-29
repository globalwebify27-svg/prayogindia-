"use client";

import React, { useState, useEffect } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Plus,
  Search,
  Eye,
  Check,
  X,
  Building2,
  Minus,
  Trash2,
} from "lucide-react";

interface StoreTransferItem {
  name: string;
  sku?: string;
  quantity: number;
}

interface StoreTransferRecord {
  id: string;
  transferNumber?: string;
  sourceStoreId?: string;
  sourceStoreName?: string;
  destinationStoreId?: string;
  destinationStoreName?: string;
  status: string;
  createdAt: string;
  notes?: string;
  items?: StoreTransferItem[];
}

interface TransferStoreOption {
  id?: string;
  code: string;
  name: string;
}

interface TransferCatalogProduct {
  id: string;
  productId?: string;
  name: string;
  sku: string;
  quantity?: number;
}

export default function StoreTransfersPage() {
  const [transfers, setTransfers] = useState<StoreTransferRecord[]>([]);
  const [availableStores, setAvailableStores] = useState<TransferStoreOption[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<TransferCatalogProduct[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [storeCode, setStoreCode] = useState("PATNA");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"all" | "incoming" | "outgoing">("all");
  const [search, setSearch] = useState("");

  // Modals
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<StoreTransferRecord | null>(null);

  // New Request Form State
  const [targetSourceStore, setTargetSourceStore] = useState("RANCHI");
  const [requestItems, setRequestItems] = useState<{ productId: string; name: string; sku: string; quantity: number }[]>([]);
  const [productQueries, setProductQueries] = useState<Record<number, string>>({});
  const [openPickerIdx, setOpenPickerIdx] = useState<number | null>(null);
  const [requestNotes, setRequestNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState("");
  const [actionError, setActionError] = useState("");
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = (type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  const storeCodeRef = React.useRef(storeCode);
  useEffect(() => {
    storeCodeRef.current = storeCode;
  }, [storeCode]);

  const fetchCatalogPicker = React.useCallback(async (overrideStore?: string) => {
    setCatalogLoading(true);
    try {
      const active = (overrideStore || storeCodeRef.current || "PATNA").toLowerCase();
      const catRes = await fetch(`/api/pos/products?storeId=${active}&lite=1`);
      const catData = await catRes.json();
      const rawProducts = Array.isArray(catData?.products)
        ? catData.products
        : Array.isArray(catData?.data)
          ? catData.data
          : [];
      if (catData?.success && rawProducts.length > 0) {
        const mapped: TransferCatalogProduct[] = rawProducts
          .map((p: { id?: string; productId?: string; name?: string; sku?: string; stock?: number }) => ({
            id: String(p.id || p.productId || ""),
            productId: String(p.productId || p.id || ""),
            name: String(p.name || "Product"),
            sku: String(p.sku || ""),
            quantity: Number(p.stock ?? 0),
          }))
          .filter((p: TransferCatalogProduct) => Boolean(p.id))
          .sort((a: TransferCatalogProduct, b: TransferCatalogProduct) =>
            a.name.localeCompare(b.name),
          );
        setCatalogProducts(mapped);
        if (mapped.length > 0) {
          setRequestItems((prev) =>
            prev.length === 0
              ? [
                  {
                    productId: mapped[0].productId || mapped[0].id,
                    name: mapped[0].name,
                    sku: mapped[0].sku,
                    quantity: 10,
                  },
                ]
              : prev,
          );
        }
      }
    } catch {
      // Fallback
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const fetchTransfers = React.useCallback(async (overrideStore?: string) => {
    setLoading(true);
    const active = (overrideStore || storeCodeRef.current || "PATNA").toLowerCase();
    // Load lightweight picker catalog in parallel without blocking the transfers table
    void fetchCatalogPicker(active);
    try {
      const res = await fetch(`/api/store/transfers?storeId=${active}`, { cache: "no-store" });
      const data = await res.json();

      if (data.success) {
        setTransfers(data.data || []);
        if (Array.isArray(data.availableStores)) {
          setAvailableStores(data.availableStores);
          const currentUpper = (data.store || active).toUpperCase();
          const defaultSource =
            (data.availableStores as TransferStoreOption[]).find((s) => s.code !== currentUpper)?.code || "RANCHI";
          setTargetSourceStore(defaultSource);
        }
        if (data.store) {
          setStoreCode(data.store.toUpperCase());
        }
      }
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  }, [fetchCatalogPicker]);

  useEffect(() => {
    let active = true;
    fetch("/api/staff/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        let chosenStore = "PATNA";
        if (data.success && data.user) {
          if (data.user.role === "STORE_MANAGER") {
            chosenStore = (data.user.storeCode || "PATNA").toUpperCase();
          } else {
            const urlStore =
              typeof window !== "undefined"
                ? new URLSearchParams(window.location.search).get("storeId")
                : null;
            chosenStore = (
              urlStore ||
              data.user.storeCode ||
              "PATNA"
            ).toUpperCase();
          }
        }
        setStoreCode(chosenStore);
        void fetchTransfers(chosenStore);
      })
      .catch(() => {
        if (active) void fetchTransfers("PATNA");
      });
    return () => {
      active = false;
    };
  }, [fetchTransfers]);

  // Filter transfers strictly for current store
  const currentStoreLower = storeCode.toLowerCase();
  const filtered = transfers.filter((t) => {
    const isIncoming =
      (t.destinationStoreId || "").toLowerCase() === currentStoreLower;
    const isOutgoing =
      (t.sourceStoreId || "").toLowerCase() === currentStoreLower;

    if (activeTab === "incoming" && !isIncoming) return false;
    if (activeTab === "outgoing" && !isOutgoing) return false;

    const q = search.toLowerCase().trim();
    if (q) {
      const matchNum = t.transferNumber?.toLowerCase().includes(q);
      const matchNote = t.notes?.toLowerCase().includes(q);
      const matchItem = t.items?.some(
        (i) =>
          i.name?.toLowerCase().includes(q) ||
          i.sku?.toLowerCase().includes(q),
      );
      return matchNum || matchNote || matchItem;
    }
    return true;
  });

  // Handle Create Transfer Request
  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setActionError("");
    setActionSuccess("");

    try {
      const res = await fetch("/api/store/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceStoreId: targetSourceStore,
          destinationStoreId: storeCode,
          items: requestItems,
          notes: requestNotes,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setActionSuccess("Transfer request submitted to PostgreSQL transfer ledger.");
        setTimeout(() => {
          setShowRequestModal(false);
          setActionSuccess("");
          fetchTransfers();
        }, 1000);
      } else {
        setActionError(data.error || data.message || "Failed to create transfer request.");
      }
    } catch {
      setActionError("Network error creating transfer request.");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Store Manager confirming receipt
  const handleConfirmReceived = async (transferId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/store/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transferId,
          status: "RECEIVED",
          notes: "Physically verified and unpacked at store counter",
        }),
      });

      const data = await res.json();
      if (data.success) {
        showToast(
          "success",
          data.message || "Stock marked as RECEIVED. Inventory updated!",
        );
        fetchTransfers();
        setSelectedTransfer(null);
      } else {
        showToast("error", data.error || data.message || "Failed to confirm receipt.");
      }
    } catch {
      showToast("error", "Network error confirming stock receipt.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatStoreName = (name?: string, id?: string) => {
    if (!name && !id) return "Store";
    const raw = name || `${id?.toUpperCase()} Store`;
    return raw
      .replace("Prayog India ", "")
      .replace("Main Branch & ", "")
      .replace("Robotics & ", "")
      .trim();
  };

  const getStatusBadge = (st: string) => {
    const s = st?.toUpperCase() || "";
    if (
      s === "REQUESTED" ||
      s === "TRANSFER REQUESTED" ||
      s === "DRAFT / REQUESTED"
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          Transfer Requested
        </span>
      );
    }
    if (s === "APPROVED") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
          Approved
        </span>
      );
    }
    if (
      s === "DISPATCHED" ||
      s === "IN_TRANSIT" ||
      s === "DISPATCHED (IN TRANSIT)" ||
      s === "DISPATCHED & IN TRANSIT"
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
          Dispatched (In Transit)
        </span>
      );
    }
    if (
      s === "RECEIVED" ||
      s === "COMPLETED" ||
      s === "RECEIVED & STOCK UPDATED"
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Received
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-slate-100 text-slate-700 whitespace-nowrap">
        {st}
      </span>
    );
  };

  return (
    <div className="space-y-5 font-sans max-w-6xl mx-auto">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Stock Transfers
          </h1>
          <span className="text-[11px] font-semibold text-[#2563EB] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
            {storeCode}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchTransfers()}
            disabled={loading}
            title="Refresh transfers"
            aria-label="Refresh transfers"
            className="inline-flex items-center justify-center p-2 bg-white hover:bg-slate-50 text-slate-600 rounded-xl border border-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            onClick={() => setShowRequestModal(true)}
            className="inline-flex items-center gap-1.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-xl transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Request Stock</span>
          </button>
        </div>
      </div>

      {/* In-app Toast Notification */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold shadow-2xs ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{toast.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-current opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified Table Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
        {/* Clean Toolbar */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
            {[
              { id: "all", label: "All" },
              { id: "incoming", label: "Incoming" },
              { id: "outgoing", label: "Outgoing" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as "all" | "incoming" | "outgoing")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transfer # or product..."
              className="w-full bg-slate-50 focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 pl-9 text-xs focus:outline-none focus:border-[#2563EB] transition-colors"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-[10.5px] uppercase font-semibold text-slate-400 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">Transfer #</th>
                <th className="py-3 px-4 whitespace-nowrap">From</th>
                <th className="py-3 px-4 whitespace-nowrap">To</th>
                <th className="py-3 px-4 whitespace-nowrap">Items</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading stock transfers...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No transfers found for {storeCode} Store.
                  </td>
                </tr>
              ) : (
                filtered.map((tr) => {
                  const isIncoming =
                    (tr.destinationStoreId || "").toLowerCase() ===
                    currentStoreLower;
                  const st = (tr.status || "").toUpperCase();
                  const canConfirmReceipt =
                    isIncoming &&
                    (st === "DISPATCHED" ||
                      st === "IN_TRANSIT" ||
                      st === "APPROVED" ||
                      st.includes("DISPATCHED") ||
                      st.includes("TRANSIT"));

                  return (
                    <tr
                      key={tr.id}
                      className="hover:bg-slate-50/60 transition-colors"
                    >
                      <td className="py-3 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        <div>{tr.transferNumber || tr.id}</div>
                        <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                          {new Date(tr.createdAt).toLocaleDateString("en-IN")}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div
                          className="font-bold text-slate-900 truncate max-w-[150px]"
                          title={tr.sourceStoreName}
                        >
                          {formatStoreName(tr.sourceStoreName, tr.sourceStoreId)}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono uppercase">
                          {tr.sourceStoreId}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div
                          className="font-bold text-slate-900 truncate max-w-[150px]"
                          title={tr.destinationStoreName}
                        >
                          {formatStoreName(
                            tr.destinationStoreName,
                            tr.destinationStoreId,
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono uppercase">
                          {tr.destinationStoreId}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-slate-600 max-w-[200px]">
                        <span className="font-semibold text-slate-800">
                          {tr.items?.length || 1} item{(tr.items?.length || 1) === 1 ? "" : "s"}
                        </span>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {tr.items
                            ?.map((i) => {
                              const raw = i as unknown as {
                                name?: string;
                                productName?: string;
                                sku?: string;
                                quantity?: number;
                                product?: { name?: string };
                              };
                              const label =
                                raw.name ||
                                raw.productName ||
                                raw.product?.name ||
                                raw.sku ||
                                "Item";
                              return `${label} ×${raw.quantity ?? 1}`;
                            })
                            .join(", ")}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {getStatusBadge(tr.status)}
                      </td>

                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            onClick={() => setSelectedTransfer(tr)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-blue-50 transition-colors cursor-pointer border border-transparent hover:border-blue-100"
                            title="View Transfer Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canConfirmReceipt && (
                            <button
                              onClick={() => handleConfirmReceived(tr.id)}
                              disabled={submitting}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[10px] uppercase tracking-wider flex items-center gap-1 shadow-xs cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                              <span>Confirm</span>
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
      </div>

      {/* ── 4. Transfer Details Modal ── */}
      {selectedTransfer && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setSelectedTransfer(null)}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          />

          <div className="relative max-w-lg w-full bg-white rounded-3xl p-6 sm:p-7 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-[#2563EB]">
                  Transfer Inspection
                </span>
                <h3 className="text-base font-black text-slate-900">
                  {selectedTransfer.transferNumber || selectedTransfer.id}
                </h3>
              </div>
              <button
                onClick={() => setSelectedTransfer(null)}
                className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100 text-[11px]">
              <div>
                <span className="text-slate-400 font-bold uppercase text-[9px]">Source</span>
                <div className="font-black text-slate-900">{selectedTransfer.sourceStoreName}</div>
              </div>
              <div>
                <span className="text-slate-400 font-bold uppercase text-[9px]">Destination</span>
                <div className="font-black text-slate-900">{selectedTransfer.destinationStoreName}</div>
              </div>
            </div>

            {/* Items */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase text-slate-400">Transfer Manifest</span>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl p-2 bg-white">
                {selectedTransfer.items?.map((it, idx: number) => (
                  <div key={idx} className="py-1.5 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{it.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">SKU: {it.sku}</div>
                    </div>
                    <span className="font-mono font-black text-sm text-[#2563EB]">
                      ×{it.quantity}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {selectedTransfer.notes && (
              <div className="text-[11px] text-slate-600 bg-amber-50 border border-amber-200/60 p-2.5 rounded-xl">
                <span className="font-bold text-amber-800">Transfer Note:</span> {selectedTransfer.notes}
              </div>
            )}

            <div className="pt-2 flex items-center justify-between border-t border-slate-100">
              <div>{getStatusBadge(selectedTransfer.status)}</div>
              {(selectedTransfer.status === "DISPATCHED" || selectedTransfer.status === "IN_TRANSIT" || selectedTransfer.status === "APPROVED") &&
                (selectedTransfer.destinationStoreId || "").toLowerCase() === currentStoreLower && (
                  <button
                    onClick={() => handleConfirmReceived(selectedTransfer.id)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Confirm Stock Received</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ── 5. New Request Stock Modal ── */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setShowRequestModal(false)}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          />

          <div className="relative max-w-2xl w-full bg-white rounded-3xl p-6 shadow-2xl z-10 space-y-4 text-xs animate-in zoom-in-95 overflow-visible">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#2563EB]">
                    Stock Replenishment Request
                  </span>
                  <h3 className="text-base font-black text-slate-900">
                    Request Inventory from Central Hub
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRequest} className="space-y-4">
              {/* Transfer Route Card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Source Warehouse / Hub
                  </label>
                  <select
                    value={targetSourceStore}
                    onChange={(e) => setTargetSourceStore(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#2563EB] shadow-2xs"
                  >
                    {(availableStores.length > 0
                      ? availableStores.filter((s) => s.code !== storeCode)
                      : [
                          { code: "RANCHI", name: "Ranchi Main Branch & Central Hub" },
                          { code: "PATNA", name: "Patna STEM Branch" },
                          { code: "DELHI", name: "Delhi NCR Center" },
                        ].filter((s) => s.code !== storeCode)
                    ).map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Destination Branch
                  </label>
                  <div className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#2563EB] flex items-center gap-1.5 shadow-2xs">
                    <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>{storeCode} Branch (My Store)</span>
                  </div>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Components &amp; Quantities Needed
                  </label>
                  <span className="text-[11px] font-medium text-slate-400">
                    {requestItems.length} {requestItems.length === 1 ? "SKU" : "SKUs"} selected ·{" "}
                    {catalogLoading ? "Loading products..." : `${catalogProducts.length} products`}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {requestItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50/70 hover:bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3 transition-colors"
                    >
                      {/* Searchable Product Picker (all catalog SKUs) */}
                      <div className="flex-1 min-w-0 relative">
                        <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                          Product
                        </div>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={
                              openPickerIdx === idx
                                ? (productQueries[idx] ?? "")
                                : `${item.name}${item.sku ? ` (${item.sku})` : ""}`
                            }
                            onFocus={() => {
                              setOpenPickerIdx(idx);
                              setProductQueries((p) => ({ ...p, [idx]: "" }));
                            }}
                            onBlur={() => {
                              setTimeout(() => {
                                setOpenPickerIdx((curr) => (curr === idx ? null : curr));
                              }, 150);
                            }}
                            onChange={(e) => {
                              setOpenPickerIdx(idx);
                              setProductQueries((p) => ({
                                ...p,
                                [idx]: e.target.value,
                              }));
                            }}
                            placeholder="Type product name or SKU..."
                            className="w-full h-9 bg-white border border-slate-200 rounded-xl pl-8 pr-3 text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 transition-all"
                          />
                        </div>

                        {openPickerIdx === idx && (() => {
                          const q = (productQueries[idx] || "").toLowerCase().trim();
                          const matches = catalogProducts
                            .filter((p) =>
                              !q
                                ? true
                                : p.name.toLowerCase().includes(q) ||
                                  p.sku.toLowerCase().includes(q),
                            )
                            .slice(0, 50);

                          return (
                            <div className="absolute z-50 left-0 right-0 mt-1.5 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-2xl divide-y divide-slate-100">
                              {catalogLoading && catalogProducts.length === 0 ? (
                                <div className="px-3 py-4 text-center text-[11px] text-slate-500 flex items-center justify-center gap-2">
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                                  <span>Loading products...</span>
                                </div>
                              ) : matches.length === 0 ? (
                                <div className="px-3 py-4 text-center text-[11px] text-slate-400">
                                  No products match &ldquo;{productQueries[idx]}&rdquo;
                                </div>
                              ) : (
                                matches.map((p) => {
                                  const pid = p.productId || p.id;
                                  const isSelected = pid === item.productId;
                                  const stock = p.quantity ?? 0;
                                  return (
                                    <button
                                      key={pid}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        const updated = [...requestItems];
                                        updated[idx] = {
                                          productId: pid,
                                          name: p.name,
                                          sku: p.sku,
                                          quantity: item.quantity,
                                        };
                                        setRequestItems(updated);
                                        setOpenPickerIdx(null);
                                        setProductQueries((prev) => ({ ...prev, [idx]: "" }));
                                      }}
                                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-3 hover:bg-blue-50 transition-colors cursor-pointer ${
                                        isSelected ? "bg-blue-50/80" : ""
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
                                      <span
                                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 tabular-nums ${
                                          stock > 0
                                            ? "bg-emerald-50 text-emerald-700"
                                            : "bg-slate-100 text-slate-500"
                                        }`}
                                      >
                                        {stock > 0 ? `${stock} in stock` : "0 stock"}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {/* Quantity Stepper Control */}
                      <div className="shrink-0 flex items-center gap-2">
                        <div>
                          <div className="text-[10px] font-mono text-slate-400 uppercase mb-0.5">
                            Quantity
                          </div>
                          <div className="flex items-center bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...requestItems];
                                updated[idx].quantity = Math.max(1, item.quantity - 1);
                                setRequestItems(updated);
                              }}
                              className="w-8 h-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                              title="Decrease"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={item.quantity}
                              onChange={(e) => {
                                const updated = [...requestItems];
                                updated[idx].quantity = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setRequestItems(updated);
                              }}
                              className="w-14 text-center text-xs font-mono font-black text-slate-900 focus:outline-none border-x border-slate-200 py-1.5"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...requestItems];
                                updated[idx].quantity = item.quantity + 1;
                                setRequestItems(updated);
                              }}
                              className="w-8 h-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                              title="Increase"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Delete item button */}
                        {requestItems.length > 1 && (
                          <div className="pt-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                setRequestItems(requestItems.filter((_, i) => i !== idx))
                              }
                              className="w-8 h-8 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition-colors cursor-pointer border border-red-200"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {actionError && (
                  <div className="bg-red-50 border border-red-200 p-2.5 rounded-xl text-red-700 text-xs font-bold">
                    {actionError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={catalogProducts.length === 0}
                  onClick={() => {
                    const p = catalogProducts[1] || catalogProducts[0];
                    if (!p) return;
                    setRequestItems([
                      ...requestItems,
                      {
                        productId: p.productId || p.id,
                        name: p.name,
                        sku: p.sku,
                        quantity: 10,
                      },
                    ]);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] hover:text-blue-700 bg-blue-50/60 hover:bg-blue-50 px-3.5 py-1.5 rounded-xl border border-blue-200 transition-all cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Another Component SKU</span>
                </button>
              </div>

              {/* Reason / Purpose */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Reason / Purpose (e.g. Student workshop demand)
                </label>
                <input
                  type="text"
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="e.g. Depleted shelf stock for upcoming weekend robotics workshop"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-[#2563EB] shadow-2xs transition-all"
                />
              </div>

              {actionSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{actionSuccess}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-500/10 active:scale-98 transition-all"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Submitting Requisition...</span>
                    </>
                  ) : (
                    <>
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>Submit Transfer Request</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

