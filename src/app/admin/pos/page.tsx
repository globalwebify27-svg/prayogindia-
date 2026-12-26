"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import {
  Tablet,
  Search,
  X,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  Printer,
  Share2,
  Mail,
  MapPin,
  User,
  ShoppingBag,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  LogOut,
  Check,
  BadgePercent,
  Gift,
  Bell,
  Clock,
  CheckCircle,
  XCircle,
  Phone,
  Store,
  ExternalLink,
  RefreshCw,
  QrCode as QrCodeIcon,
  Wallet,
  Calendar,
  AlertTriangle,
} from "lucide-react";
import { PRODUCTS, Product } from "@/data/mockData";
import { evaluateLineDiscount, roundMoney } from "@/lib/discountGuard";
import { DiscountSyncInputs } from "@/components/pos/DiscountSyncInputs";
import { StoreAccessManager } from "@/components/admin/pos/StoreAccessManager";

function formatDateOrNow(value?: string | number | Date): string {
  return new Date(value ?? Date.now()).toLocaleString("en-IN");
}

function createAdminPosIdempotencyKey(storeId: string): string {
  return `ADMINPOS-${storeId}-${Date.now()}`;
}

function postPosSessionBroadcast(channelName: string, payload: unknown): void {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage(payload);
    channel.close();
  } catch {}
}

function groupSessionsByDate<T extends { createdAt: string }>(sessions: T[]) {
  const sorted = [...sessions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const grouped: Record<string, T[]> = {};
  const todayStr = new Date().toDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toDateString();

  sorted.forEach((s) => {
    const dateObj = new Date(s.createdAt);
    let dateKey = dateObj.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    if (dateObj.toDateString() === todayStr) {
      dateKey = "Today";
    } else if (dateObj.toDateString() === yesterdayStr) {
      dateKey = "Yesterday";
    }
    if (!grouped[dateKey]) grouped[dateKey] = [];
    grouped[dateKey].push(s);
  });
  return { sortedSessions: sorted, groupedByDate: grouped };
}
import {
  resolveCanonicalCategoryPair,
  type CategoryTreeItem,
} from "@/lib/categoryResolver";
// NOTE: inventoryEngine functions (getProductStockForStore, deductStoreInventory)
// are now server-only (DB-backed via Prisma). Stock is retrieved via /api/pos/products API.
// Deduction happens server-side via /api/store/orders.
import {
  WalkInSession,
  SessionStatus,
  getAllSessions,
  saveSession,
  generateInvoiceNo,
  POS_BROADCAST_CHANNEL,
} from "@/data/storeConfig";
import {
  CustomerType,
  CUSTOMER_TYPE_RULES,
  calculateCustomerPrice,
  calculateEarnedRewards,
  getCustomerTypeCode,
} from "@/data/customerTypes";

interface POSCartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  discountPct?: number;
}

type PosSalesChannel = "WALK_IN" | "B2B" | "PHONE_CALL";

interface PosPricingMeta {
  purchasePrice: number | null;
  minSellingPrice: number | null;
  maxDiscountPct: number | null;
}

export type StoreId = "RANCHI" | "PATNA" | "DELHI";

// ─── Live Walk-in Session Card (for manager POS live orders tab) ─────────────
function LiveSessionCard({
  session,
  onAccept,
  onMarkPaid,
  onCancel,
  onPrint,
}: {
  session: WalkInSession;
  onAccept: () => void;
  onMarkPaid: () => void;
  onCancel: () => void;
  onPrint: () => void;
}) {
  const statusTheme: Record<
    SessionStatus,
    { badge: string; border: string; bg: string }
  > = {
    PENDING: {
      badge:
        "bg-amber-500/10 text-amber-600 border-amber-300 dark:border-amber-500/30",
      border: "border-amber-400/80 shadow-amber-500/5",
      bg: "bg-white",
    },
    ACCEPTED: {
      badge:
        "bg-blue-500/10 text-blue-600 border-blue-300 dark:border-blue-500/30",
      border: "border-blue-400/80 shadow-blue-500/5",
      bg: "bg-white",
    },
    PROCESSING: {
      badge:
        "bg-purple-500/10 text-purple-600 border-purple-300 dark:border-purple-500/30",
      border: "border-purple-400/80 shadow-purple-500/5",
      bg: "bg-white",
    },
    PAID: {
      badge:
        "bg-emerald-500/10 text-emerald-600 border-emerald-300 dark:border-emerald-500/30",
      border: "border-emerald-400/80 shadow-emerald-500/5",
      bg: "bg-white",
    },
    CANCELLED: {
      badge: "bg-slate-500/10 text-slate-500 border-slate-200",
      border: "border-slate-200 opacity-60",
      bg: "bg-slate-50",
    },
  };

  const statusLabel: Record<SessionStatus, string> = {
    PENDING: "New Order",
    ACCEPTED: "Accepted",
    PROCESSING: "Processing",
    PAID: "Paid & Completed",
    CANCELLED: "Cancelled",
  };

  const [nowTs, setNowTs] = useState<number>(() =>
    new Date(session.createdAt).getTime(),
  );
  useEffect(() => {
    const update = () => setNowTs(Date.now());
    update();
    const t = setInterval(update, 30000);
    return () => clearInterval(t);
  }, []);

  const elapsed = Math.max(
    0,
    Math.floor((nowTs - new Date(session.createdAt).getTime()) / 1000),
  );
  const elapsedLabel =
    elapsed < 60
      ? `${elapsed}s ago`
      : elapsed < 3600
        ? `${Math.floor(elapsed / 60)}m ago`
        : `${Math.floor(elapsed / 3600)}h ago`;
  const formattedTime = new Date(session.createdAt).toLocaleTimeString(
    "en-IN",
    { hour: "2-digit", minute: "2-digit" },
  );
  const theme = statusTheme[session.status] || statusTheme.PENDING;

  return (
    <div
      className={`rounded-3xl border ${theme.border} ${theme.bg} shadow-md p-5 flex flex-col justify-between space-y-4 transition-all duration-200 hover:shadow-lg`}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 pr-1">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span
              className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${theme.badge}`}
            >
              {statusLabel[session.status]}
            </span>
            <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md flex items-center gap-1 font-semibold">
              <Clock className="w-3 h-3 text-slate-400" />
              {formattedTime} · {elapsedLabel}
            </span>
          </div>
          <div className="text-base font-black text-slate-900 tracking-tight truncate">
            {session.customerName}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mt-0.5 flex-wrap">
            <span className="flex items-center gap-1 font-mono text-[11px]">
              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
              {session.customerPhone}
            </span>
            {session.customerEmail && (
              <span
                className="text-slate-400 truncate text-[11px] max-w-[120px]"
                title={session.customerEmail}
              >
                {session.customerEmail}
              </span>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-lg sm:text-xl font-black text-slate-900 font-mono tracking-tight">
            ₹{session.total.toLocaleString("en-IN")}
          </div>
          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 mt-1 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200/60">
            {session.paymentMethod === "CASH" ? (
              <Banknote className="w-3 h-3 text-emerald-600 shrink-0" />
            ) : (
              <QrCodeIcon className="w-3 h-3 text-blue-600 shrink-0" />
            )}
            <span className="whitespace-nowrap">
              {session.paymentMethod === "CASH" ? "Cash Desk" : "UPI / QR"}
            </span>
          </div>
        </div>
      </div>

      {/* Items List */}
      <div className="bg-slate-50/80 border border-slate-100 rounded-2xl p-3 space-y-2">
        <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-200/60">
          <span>Items ({session.items.length})</span>
          <span>Qty & Rate</span>
        </div>
        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
          {session.items.map((item, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <div className="relative w-7 h-7 rounded-lg overflow-hidden bg-white border border-slate-200 shrink-0 flex items-center justify-center">
                  <Image
                    src={item.image}
                    alt={item.name}
                    fill
                    className="object-contain p-0.5"
                  />
                </div>
                <span className="text-slate-700 font-semibold truncate text-[11px]">
                  {item.name}
                </span>
              </div>
              <div className="text-right shrink-0 font-mono text-[11px]">
                <span className="text-slate-500 font-medium">
                  {item.quantity}×
                </span>{" "}
                <span className="font-bold text-slate-900">
                  ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="pt-2 border-t border-slate-200/80 space-y-1 text-xs">
          <div className="flex justify-between text-slate-500 font-medium text-[11px]">
            <span>Taxable Subtotal:</span>
            <span className="font-mono text-slate-700">
              ₹{session.subtotal.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="flex justify-between text-slate-500 font-medium text-[11px]">
            <span>GST (18%):</span>
            <span className="font-mono text-slate-700">
              ₹{session.gstAmount.toLocaleString("en-IN")}
            </span>
          </div>
        </div>
      </div>

      {session.notes && (
        <div className="bg-amber-50/80 border border-amber-200/60 rounded-xl p-2.5 text-xs text-amber-900 font-medium flex items-center gap-1.5">
          
          <span>{session.notes}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="pt-1">
        {session.status === "PENDING" && (
          <div className="flex items-center gap-2">
            <button
              onClick={onAccept}
              className="flex-1 py-2.5 rounded-xl font-black text-xs text-white bg-[#00AEEF] hover:bg-[#0096D6] flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md shadow-[#00AEEF]/20 cursor-pointer"
            >
              <CheckCircle className="w-4 h-4" /> Accept Order
            </button>
            <button
              onClick={onCancel}
              title="Decline Order"
              className="px-3.5 py-2.5 rounded-xl font-bold text-xs text-red-600 bg-red-50 border border-red-200 hover:bg-red-100 active:scale-95 transition-all cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}
        {(session.status === "ACCEPTED" || session.status === "PROCESSING") && (
          <div className="flex items-center gap-2">
            <button
              onClick={onMarkPaid}
              className="flex-1 py-2.5 rounded-xl font-black text-xs text-white bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              <Wallet className="w-4 h-4" /> Mark as Paid & Invoice
            </button>
            <button
              onClick={onPrint}
              title="Print Order Slip"
              className="px-3.5 py-2.5 rounded-xl font-bold text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 active:scale-95 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        )}
        {session.status === "PAID" && (
          <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200/80 rounded-xl px-3.5 py-2 text-xs">
            <span className="font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Completed &
              Billed
            </span>
            <button
              onClick={onPrint}
              className="text-[#00AEEF] font-black hover:underline flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WalkInPOSPage() {
  // ── Active Tab ────────────────────────────────────
  const [activeTab, setActiveTab] = useState<"live" | "manual" | "stores">("live");
  const [openCreateStoreMode, setOpenCreateStoreMode] = useState(false);

  // ── Live Sessions State ───────────────────────────
  const [liveSessions, setLiveSessions] = useState<WalkInSession[]>([]);
  const [newOrderAlert, setNewOrderAlert] = useState(false);
  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Active Store for Live Orders ──────────────────
  const [liveStoreFilter, setLiveStoreFilter] = useState<string>("all");

  // Load live sessions from memory / server
  const refreshSessions = useCallback(() => {
    const all = getAllSessions();
    setLiveSessions(all);
  }, []);

  // Also poll server API for cross-device sessions
  const pollServerSessions = useCallback(async () => {
    const storeIds =
      liveStoreFilter === "all"
        ? ["ranchi", "patna", "delhi"]
        : [liveStoreFilter];
    for (const sid of storeIds) {
      try {
        const res = await fetch(`/api/pos/sessions?storeId=${sid}`);
        if (!res.ok) continue;
        const { sessions } = await res.json();
        if (Array.isArray(sessions)) {
          sessions.forEach((s: WalkInSession) => saveSession(s));
        }
      } catch {
        /* network failure, ignore */
      }
    }
    refreshSessions();
  }, [liveStoreFilter, refreshSessions]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void refreshSessions();
    });

    // BroadcastChannel for real-time same-browser sync
    if (typeof window !== "undefined") {
      broadcastRef.current = new BroadcastChannel(POS_BROADCAST_CHANNEL);
      broadcastRef.current.onmessage = (event) => {
        if (
          event.data?.type === "NEW_SESSION" ||
          event.data?.type === "SESSION_UPDATED"
        ) {
          const session: WalkInSession = event.data.session;
          saveSession(session);
          refreshSessions();
          if (event.data?.type === "NEW_SESSION") {
            setNewOrderAlert(true);
            setActiveTab("live");
            setTimeout(() => setNewOrderAlert(false), 5000);
          }
        }
      };
    }

    // Poll server every 20 seconds for cross-device sync
    const pollRafId = requestAnimationFrame(() => {
      void pollServerSessions();
    });
    pollRef.current = setInterval(pollServerSessions, 20000);

  // Also keep cancel rafId cleanup at return:
    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(pollRafId);
      broadcastRef.current?.close();
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [refreshSessions, pollServerSessions]);

  const handleAcceptSession = (session: WalkInSession) => {
    const updated: WalkInSession = {
      ...session,
      status: "ACCEPTED",
      updatedAt: new Date().toISOString(),
    };
    saveSession(updated);
    postPosSessionBroadcast(POS_BROADCAST_CHANNEL, {
      type: "SESSION_UPDATED",
      session: updated,
    });
    fetch("/api/pos/sessions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: session.storeId,
        sessionId: session.id,
        updates: { status: "ACCEPTED" },
      }),
    }).catch(() => {});
    refreshSessions();
  };

  const handleMarkPaid = (session: WalkInSession) => {
    const invoiceNo = generateInvoiceNo(session.storeId);
    const updated: WalkInSession = {
      ...session,
      status: "PAID",
      invoiceNo,
      updatedAt: new Date().toISOString(),
    };
    saveSession(updated);
    postPosSessionBroadcast(POS_BROADCAST_CHANNEL, {
      type: "SESSION_UPDATED",
      session: updated,
    });
    fetch("/api/pos/sessions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: session.storeId,
        sessionId: session.id,
        updates: { status: "PAID", invoiceNo },
      }),
    }).catch(() => {});
    refreshSessions();
  };

  const handlePrintLiveSession = (session: WalkInSession) => {
    const storeNames: Record<string, string> = {
      ranchi: "Ranchi Main Hub (Central Stock)",
      patna: "Patna Physical Branch",
      delhi: "Delhi Physical Branch",
    };
    const storeIdUpper = session.storeId.toUpperCase() as StoreId;
    const invNo = session.invoiceNo || generateInvoiceNo(session.storeId);

    setCompletedTransaction({
      invoiceNo: invNo,
      orderSource: "WALK-IN",
      storeId: storeIdUpper,
      deviceId: `KIOSK-${storeIdUpper}-01`,
      customerType: "Walk-in Customer",
      invoiceTypeLabel: "Standard Retail Walk-in Invoice",
      rewardsEarned: Math.floor(session.total * 0.05),
      total: session.total,
      cash: session.paymentMethod === "CASH" ? session.total : 0,
      upi: session.paymentMethod === "UPI" ? session.total : 0,
      card: 0,
      date: formatDateOrNow(session.createdAt),
      store: storeNames[session.storeId] || `${storeIdUpper} Store Branch`,
      customerName: session.customerName || "Walk-in Customer",
      customerPhone: session.customerPhone || "9876543210",
      customerEmail: session.customerEmail || "customer@prayogindia.in",
      isB2B: false,
      companyName: "",
      gstin: "",
      companyAddress: "",
      communityOptIn: true,
      items: session.items.map((it) => ({
        product: {
          id: it.productId || `prod-${Date.now()}`,
          name: it.name,
          sku: it.sku || `SKU-${it.productId}`,
          price: it.price,
          category: "Mechatronics",
          image: it.image || "/images/products/arduino-uno.png",
          description: it.name,
          rating: 4.8,
          reviews: 0,
          inStock: true,
        } as Product,
        quantity: it.quantity,
        unitPrice: it.price,
      })),
    });
    setActiveTab("manual");
  };

  const handleCancelSession = (session: WalkInSession) => {
    const updated: WalkInSession = {
      ...session,
      status: "CANCELLED",
      updatedAt: new Date().toISOString(),
    };
    saveSession(updated);
    postPosSessionBroadcast(POS_BROADCAST_CHANNEL, {
      type: "SESSION_UPDATED",
      session: updated,
    });
    refreshSessions();
  };

  const filteredSessions = liveSessions.filter(
    (s) => liveStoreFilter === "all" || s.storeId === liveStoreFilter,
  );
  const { sortedSessions: liveSortedSessions, groupedByDate: liveGroupedByDate } =
    groupSessionsByDate(filteredSessions);
  const pendingCount = filteredSessions.filter(
    (s) => s.status === "PENDING",
  ).length;

  // 6.1 Authorized Tablet Security Mode State
  const [isDeviceAuthorized, setIsDeviceAuthorized] = useState<boolean>(false);
  const [isCheckingDeviceAuth, setIsCheckingDeviceAuth] = useState<boolean>(true);
  const [deviceId, setDeviceId] = useState<string>("TAB-RNC-01");
  const [authError, setAuthError] = useState<string | null>(null);
  const [activationKey, setActivationKey] = useState<string>("");

  // Store Selection State
  const [selectedStore, setSelectedStore] = useState<
    "ranchi" | "patna" | "delhi"
  >("ranchi");

  // 6.2 Customer Information & 2.2 Customer Types State
  const [salesChannel, setSalesChannel] = useState<PosSalesChannel>("WALK_IN");
  const [customerType, setCustomerType] =
    useState<CustomerType>("Walk-in Customer");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [isB2B, setIsB2B] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [gstin, setGstin] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [communityOptIn, setCommunityOptIn] = useState(true);

  // API-fetched canonical catalog products & real DB store-scoped stock data
  const [apiProducts, setApiProducts] = useState<
    Record<string, { availableQuantity: number }>
  >({});
  const [productPricingMeta, setProductPricingMeta] = useState<
    Record<string, PosPricingMeta>
  >({});
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<string[]>([]);
  const [catalogCategoryTree, setCatalogCategoryTree] = useState<CategoryTreeItem[]>([]);

  // Below-floor Super Admin Approval workflow state
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [submittingApproval, setSubmittingApproval] = useState(false);
  const [activeApprovalId, setActiveApprovalId] = useState<string | null>(null);
  const [approvalFeedback, setApprovalFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Helper: get live stock for a product from API-fetched data
  const getLocalStock = (productId: string): number => {
    return apiProducts[productId]?.availableQuantity ?? 0;
  };

  // Search & Cart State
  const [searchQuery, setSearchQuery] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("All");
  const [posCart, setPosCart] = useState<POSCartItem[]>([]);

  // Recalculate cart prices when customerType changes
  const [prevCustomerType, setPrevCustomerType] = useState(customerType);
  if (customerType !== prevCustomerType) {
    setPrevCustomerType(customerType);
    setPosCart((prev) =>
      prev.map((item) => {
        const { unitPrice } = calculateCustomerPrice(
          item.product.price,
          customerType,
          item.quantity,
        );
        return { ...item, unitPrice };
      }),
    );
    if (customerType === "B2B Customer") {
      setIsB2B(true);
    } else if (!companyName && !gstin) {
      setIsB2B(false);
    }
  }

  // 6.2 Split Payment State
  const [cashAmount, setCashAmount] = useState<number>(1000);
  const [upiAmount, setUpiAmount] = useState<number>(500);
  const [cardAmount, setCardAmount] = useState<number>(0);

  // Email invoice modal / confirmation
  const [emailSentAlert, setEmailSentAlert] = useState(false);

  // Success Receipt State with 6.1 Walk-in & 2.2 Customer Type Metadata Tags
  const [dynamicStores, setDynamicStores] = useState<
    Array<{ code: string; name: string; city: string; status: string }>
  >([
    { code: "RANCHI", name: "Ranchi Main Branch (Central Stock)", city: "Ranchi", status: "Operational" },
    { code: "PATNA", name: "Patna Branch Store", city: "Patna", status: "Operational" },
    { code: "DELHI", name: "Delhi Branch Store", city: "New Delhi", status: "Operational" },
  ]);

  const [completedTransaction, setCompletedTransaction] = useState<{
    invoiceNo: string;
    orderSource: "WALK-IN";
    storeId: StoreId;
    deviceId: string;
    customerType: CustomerType;
    invoiceTypeLabel: string;
    rewardsEarned: number;
    total: number;
    cash: number;
    upi: number;
    card: number;
    date: string;
    store: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    isB2B: boolean;
    companyName: string;
    gstin: string;
    companyAddress: string;
    communityOptIn: boolean;
    items: POSCartItem[];
  } | null>(null);

  // Check server staff session for POS device authorization on mount
  useEffect(() => {
    async function checkStaffAuth() {
      try {
        const res = await fetch("/api/staff/auth/me");
        const data = await res.json();
        if (data?.success && data?.user) {
          setIsDeviceAuthorized(true);
          const resolvedCode = data.user.storeCode || data.user.storeId;
          if (resolvedCode) {
            setSelectedStore(
              String(resolvedCode).toLowerCase() as "ranchi" | "patna" | "delhi",
            );
          }
        }
      } catch {
        // Continue in unauthorized state until activation key entered
      } finally {
        setIsCheckingDeviceAuth(false);
      }
    }
    async function loadStores() {
      try {
        const res = await fetch("/api/admin/stores");
        const data = await res.json();
        if (data?.success && Array.isArray(data.data) && data.data.length > 0) {
          setDynamicStores(
            (data.data as Array<{ code: string; name: string; city?: string; status?: string }>).map((s) => ({
              code: String(s.code).toUpperCase(),
              name: s.name,
              city: s.city || s.code,
              status: s.status || "Operational",
            })),
          );
        }
      } catch {}
    }
    checkStaffAuth();
    loadStores();
  }, []);

  // Fetch live synchronized catalog & store-specific stock from API whenever store changes
  useEffect(() => {
    async function fetchStoreStock() {
      try {
        const res = await fetch(
          `/api/pos/products?storeId=${encodeURIComponent(selectedStore)}`,
        );
        const data = await res.json();
        const items = Array.isArray(data.products) ? data.products : Array.isArray(data.data) ? data.data : [];
        if (data?.success && items.length > 0) {
          const stockMap: Record<string, { availableQuantity: number }> = {};
          const pricingMap: Record<string, PosPricingMeta> = {};
          interface PosApiItem {
            id: string;
            slug?: string;
            name: string;
            sku?: string;
            brand?: string;
            category?: { name?: string } | string | null;
            categoryName?: string;
            subcategory?: string;
            price?: number;
            mrp?: number;
            purchasePrice?: number | null;
            minSellingPrice?: number | null;
            maxDiscountPct?: number | null;
            description?: string;
            features?: string[];
            applications?: string[];
            specifications?: Record<string, string>;
            specs?: Record<string, string>;
            rating?: number;
            reviewCount?: number;
            reviews?: number;
            stock?: number;
            availableQuantity?: number;
            localStock?: number;
            image?: string;
            images?: Array<string | { url?: string; imageUrl?: string }>;
          }
          const syncedProducts: Product[] = (items as PosApiItem[]).map((item) => {
            const avail = Number(item.stock ?? item.availableQuantity ?? item.localStock ?? 0);
            stockMap[item.id] = { availableQuantity: avail };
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
              rawPrimary && typeof rawPrimary === "string"
                ? rawPrimary
                : "/images/placeholder-product.png";
            const allImages = Array.isArray(item.images)
              ? item.images
                  .map((im) =>
                    typeof im === "string" ? im : im.url || im.imageUrl,
                  )
                  .filter(
                    (url): url is string =>
                      typeof url === "string" && url.trim().length > 0,
                  )
              : [primaryImg];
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
            const specs =
              item.specifications &&
              typeof item.specifications === "object" &&
              !Array.isArray(item.specifications)
                ? (item.specifications as Record<string, string>)
                : item.specs && typeof item.specs === "object"
                  ? (item.specs as Record<string, string>)
                  : {};
            const resolvedCat = resolveCanonicalCategoryPair(
              rawCategoryName,
              item.subcategory || (specs as Record<string, string>)._subcategory || "",
            );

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
              inStock: avail > 0,
              stock: avail,
              image: primaryImg,
              images: allImages.length > 0 ? allImages : [primaryImg],
              description: item.description || "",
              features: Array.isArray(item.features) ? item.features : [],
              applications: Array.isArray(item.applications) ? item.applications : [],
              whatsIncluded: [],
              specs,
              documents: [],
            };
          });
          setApiProducts(stockMap);
          setProductPricingMeta(pricingMap);
          setCatalogProducts(syncedProducts);
          const apiCats = Array.isArray(data.categories)
            ? data.categories.filter((c: unknown): c is string => typeof c === "string" && c.trim().length > 0)
            : Array.from(new Set(syncedProducts.map((p) => p.category).filter(Boolean))).sort();
          setCatalogCategories(apiCats);
          if (Array.isArray(data.categoryTree)) {
            setCatalogCategoryTree(data.categoryTree);
          }
        }
      } catch {
        // Fallback: stock remains at 0 until connected
      }
    }
    fetchStoreStock();
  }, [selectedStore]);

  // Handle Terminal Key Activation
  const handleAuthorizeDevice = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const validKeys: Record<string, { storeId: StoreId; deviceId: string }> = {
      "PRG-RANCHI-POS-2026": { storeId: "RANCHI", deviceId: "TAB-RNC-01" },
      "PRG-PATNA-POS-2026": { storeId: "PATNA", deviceId: "TAB-PAT-01" },
      "PRG-DELHI-POS-2026": { storeId: "DELHI", deviceId: "TAB-DL-01" },
      "PRAYOG-DEMO-POS": { storeId: "RANCHI", deviceId: "TAB-DEMO-99" },
    };

    const trimmed = activationKey.trim().toUpperCase();
    const config = validKeys[trimmed];

    if (config) {
      setSelectedStore(config.storeId.toLowerCase() as "ranchi" | "patna" | "delhi");
      setDeviceId(config.deviceId);
      setIsDeviceAuthorized(true);
    } else {
      setAuthError(
        "Invalid Terminal Activation Key. Contact Ranchi Central HQ or use Demo Key: PRAYOG-DEMO-POS",
      );
    }
  };

  // Revoke device authorization
  const handleDeauthorizeDevice = () => {
    if (
      confirm(
        "De-authorize this physical store tablet? POS will be locked until re-authenticated.",
      )
    ) {
      setIsDeviceAuthorized(false);
    }
  };

  // Calculations with per-product negotiated discount & floor price guard
  const evaluatedCartLines = posCart.map((item) => {
    const meta = productPricingMeta[item.product.id];
    const evalResult = evaluateLineDiscount({
      listPrice: item.unitPrice,
      discountPct: item.discountPct ?? 0,
      quantity: item.quantity,
      purchasePrice: meta?.purchasePrice ?? null,
      minSellingPrice: meta?.minSellingPrice ?? null,
    });
    return { item, eval: evalResult };
  });

  const belowFloorLines = evaluatedCartLines.filter((l) => l.eval.isBelowFloor);
  const totalDiscountAmount = roundMoney(
    evaluatedCartLines.reduce((sum, l) => sum + l.eval.lineDiscountTotal, 0),
  );
  const totalEstimatedProfit = roundMoney(
    evaluatedCartLines.reduce((sum, l) => sum + l.eval.lineNetProfit, 0),
  );
  const subtotal = roundMoney(
    evaluatedCartLines.reduce((sum, l) => sum + l.eval.lineSellingTotal, 0),
  );
  const gstAmount = Math.round(subtotal * 0.18);
  const grandTotal = subtotal + gstAmount;

  // Set card amount to balance if defaults don't match
  const [prevGrandTotal, setPrevGrandTotal] = useState(grandTotal);
  if (grandTotal !== prevGrandTotal) {
    setPrevGrandTotal(grandTotal);
    const paidSoFar = (Number(cashAmount) || 0) + (Number(upiAmount) || 0);
    const diff = grandTotal - paidSoFar;
    if (diff > 0 && cardAmount === 0) {
      setCardAmount(diff);
    }
  }

  const totalPaid =
    (Number(cashAmount) || 0) +
    (Number(upiAmount) || 0) +
    (Number(cardAmount) || 0);
  const remainingBalance = grandTotal - totalPaid;

  const activeCatalog = catalogProducts.length > 0 ? catalogProducts : PRODUCTS;
  const activeParentSubcategories =
    selectedCategory === "All"
      ? []
      : catalogCategoryTree.find(
          (c) => c.name.toLowerCase() === selectedCategory.toLowerCase(),
        )?.subcategories || [];

  const filteredProducts = activeCatalog.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.subcategory || "").toLowerCase().includes(q);
    const matchesCategory =
      selectedCategory === "All" ||
      p.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSubcategory =
      selectedSubcategory === "All" ||
      (p.subcategory || "").toLowerCase() === selectedSubcategory.toLowerCase();
    const matchesStock = !inStockOnly || getLocalStock(p.id) > 0;
    return matchesSearch && matchesCategory && matchesSubcategory && matchesStock;
  });

  const handleAddToCart = (product: Product) => {
    const storeStock = getLocalStock(product.id);
    if (storeStock <= 0) {
      alert(
        `Cannot add "${product.name}" to cart: Out of stock at ${selectedStore.toUpperCase()} store (Available: 0). Central product catalogue is available but this branch has 0 inventory.`,
      );
      return;
    }

    setPosCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        const newQty = existing.quantity + 1;
        if (newQty > storeStock) {
          alert(
            `Cannot exceed available store inventory! Maximum available at ${selectedStore.toUpperCase()}: ${storeStock} units.`,
          );
          return prev;
        }
        const { unitPrice: newPrice } = calculateCustomerPrice(
          product.price,
          customerType,
          newQty,
        );
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: newQty, unitPrice: newPrice }
            : item,
        );
      }
      const { unitPrice: initialPrice } = calculateCustomerPrice(
        product.price,
        customerType,
        1,
      );
      return [...prev, { product, quantity: 1, unitPrice: initialPrice }];
    });
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    const storeStock = getLocalStock(productId);

    setPosCart(
      (prev) =>
        prev
          .map((item) => {
            if (item.product.id === productId) {
              const newQty = item.quantity + delta;
              if (newQty <= 0) return null;
              if (newQty > storeStock) {
                alert(
                  `Cannot exceed available store stock (${storeStock} units at ${selectedStore.toUpperCase()}).`,
                );
                return item;
              }
              const { unitPrice: newPrice } = calculateCustomerPrice(
                item.product.price,
                customerType,
                newQty,
              );
              return { ...item, quantity: newQty, unitPrice: newPrice };
            }
            return item;
          })
          .filter(Boolean) as POSCartItem[],
    );
  };

  const handleRemoveItem = (productId: string) => {
    setPosCart((prev) => prev.filter((item) => item.product.id !== productId));
    setActiveApprovalId(null);
  };

  const handleUpdateDiscount = (productId: string, rawPct: string) => {
    const parsed = rawPct === "" ? 0 : Number(rawPct);
    const clamped = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, parsed))
      : 0;
    setPosCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, discountPct: clamped }
          : item,
      ),
    );
    setActiveApprovalId(null);
    setApprovalFeedback(null);
  };

  const handleResetLineToFloor = (productId: string, maxAllowedPct: number) => {
    setPosCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, discountPct: maxAllowedPct }
          : item,
      ),
    );
    setActiveApprovalId(null);
  };

  const handleResetAllToFloor = () => {
    setPosCart((prev) =>
      prev.map((item) => {
        const meta = productPricingMeta[item.product.id];
        const evaluated = evaluateLineDiscount({
          listPrice: item.unitPrice,
          discountPct: item.discountPct ?? 0,
          quantity: item.quantity,
          purchasePrice: meta?.purchasePrice ?? null,
          minSellingPrice: meta?.minSellingPrice ?? null,
        });
        return evaluated.isBelowFloor
          ? { ...item, discountPct: evaluated.maxAllowedDiscountPct }
          : item;
      }),
    );
    setActiveApprovalId(null);
    setApprovalFeedback(null);
  };

  const handleSubmitDiscountApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (belowFloorLines.length === 0) return;
    if (!approvalReason.trim()) {
      setApprovalFeedback({
        type: "error",
        message: "Please provide a reason for the Super Admin approval request.",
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
          customerName: customerName || `${customerType}`,
          customerPhone: customerPhone || undefined,
          reason: approvalReason.trim(),
          items: posCart.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            discountPct: i.discountPct ?? 0,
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
      setApprovalFeedback({
        type: "success",
        message: `Approval request submitted! Super Admin will review it in Discount Approvals. (Ref: ${String(data.data?.id || "").slice(-6).toUpperCase()})`,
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

  const handleCompleteSale = async () => {
    if (belowFloorLines.length > 0 && !activeApprovalId) {
      const first = belowFloorLines[0];
      alert(
        `Discounted price (₹${first.eval.discountedUnitPrice}) is below the allowed minimum price (₹${first.eval.floorPrice}) for "${first.item.product.name}". Reduce the discount to floor or request Super Admin approval.`,
      );
      return;
    }

    if (remainingBalance > 0) {
      alert(
        `Cannot complete checkout. Remaining balance unpaid: ₹${remainingBalance.toLocaleString()}`,
      );
      return;
    }

    if (posCart.length === 0) return;

    const currentStoreId = selectedStore.toUpperCase() as StoreId;
    const cashVal = Number(cashAmount) || 0;
    const upiVal = Number(upiAmount) || 0;
    const cardVal = Number(cardAmount) || 0;

    const nonZeroModes = [
      cashVal > 0 ? "CASH" : null,
      upiVal > 0 ? "UPI" : null,
      cardVal > 0 ? "CARD" : null,
    ].filter(Boolean);

    const paymentMethod =
      nonZeroModes.length > 1 ? "SPLIT" : (nonZeroModes[0] || "CASH");

    try {
      const res = await fetch("/api/store/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: currentStoreId,
          salesChannel,
          discountApprovalRequestId: activeApprovalId || undefined,
          items: posCart.map((i) => ({
            productId: i.product.id,
            sku: i.product.sku,
            quantity: i.quantity,
            discountPct: i.discountPct ?? 0,
          })),
          customerName: customerName || `${customerType}`,
          customerPhone: customerPhone || "0000000000",
          customerEmail: customerEmail || undefined,
          customerGstin: gstin || undefined,
          companyName: companyName || undefined,
          paymentMethod,
          splitBreakdown:
            paymentMethod === "SPLIT"
              ? { cash: cashVal, upi: upiVal, card: cardVal, bankTransfer: 0 }
              : undefined,
          idempotencyKey: createAdminPosIdempotencyKey(currentStoreId),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        alert(data.error || data.message || "POS sale failed backend validation.");
        return;
      }

      const srv = data.data;
      const ruleCode = getCustomerTypeCode(customerType);
      const typeRule = CUSTOMER_TYPE_RULES[ruleCode];
      const { coinsEarned } = calculateEarnedRewards(grandTotal, customerType);

      setCompletedTransaction({
        invoiceNo: srv.invoiceNo || srv.orderNumber,
        orderSource: "WALK-IN",
        storeId: currentStoreId,
        deviceId: deviceId,
        customerType,
        invoiceTypeLabel: typeRule.invoice.label,
        rewardsEarned: coinsEarned,
        total: srv.totalAmount,
        cash: cashVal,
        upi: upiVal,
        card: cardVal,
        date: formatDateOrNow(srv.createdAt),
        store: srv.storeLocation || `${currentStoreId} Branch`,
        customerName: srv.customerName,
        customerPhone: srv.customerPhone,
        customerEmail: srv.customerEmail || "",
        isB2B: isB2B || customerType === "B2B Customer",
        companyName,
        gstin,
        companyAddress,
        communityOptIn,
        items: [...posCart],
      });
    } catch {
      alert("Network error recording POS sale. No transaction saved.");
    }
  };

  const handleSendEmailInvoice = () => {
    const email =
      customerEmail ||
      prompt(
        "Enter customer email to dispatch Tax Invoice PDF:",
        "customer@gmail.com",
      );
    if (email) {
      setEmailSentAlert(true);
      setTimeout(() => setEmailSentAlert(false), 4000);
    }
  };

  const handleResetPOS = () => {
    setCompletedTransaction(null);
    setPosCart([]);
    setCashAmount(0);
    setUpiAmount(0);
    setCardAmount(0);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerEmail("");
    setIsB2B(false);
    setCompanyName("");
    setGstin("");
    setCompanyAddress("");
    setActiveApprovalId(null);
    setApprovalFeedback(null);
    setSalesChannel("WALK_IN");
  };

  // -------------------------------------------------------------
  // 6.1 UNAUTHENTICATED DEVICE GATEWAY SCREEN
  // -------------------------------------------------------------
  if (isCheckingDeviceAuth) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center">
        <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-xs text-xs font-semibold text-slate-600">
          <div className="w-4 h-4 border-2 border-[#005CA9] border-t-transparent rounded-full animate-spin" />
          <span>Verifying POS terminal session...</span>
        </div>
      </div>
    );
  }

  if (!isDeviceAuthorized) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 space-y-6 animate-in fade-in duration-300">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-2xl space-y-6 text-center">
          <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border-2 border-amber-200 shadow-md">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-1">
            <span className="bg-amber-100 text-amber-800 text-[10px] font-black uppercase px-3 py-1 rounded-full border border-amber-200">
              6.1 RESTRICTED IN-STORE TERMINAL
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight pt-1">
              Physical Store Tablet Activation Required
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Walk-in POS billing is locked to authorized store terminals.
              Unauthenticated public devices cannot access checkout.
            </p>
          </div>

          {authError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold p-3 rounded-2xl flex items-center gap-2 text-left">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form
            onSubmit={handleAuthorizeDevice}
            className="space-y-4 text-left"
          >
            <div>
              <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                Store Terminal Activation Key
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={activationKey}
                  onChange={(e) => setActivationKey(e.target.value)}
                  placeholder="Enter Store Key (e.g. PRG-RANCHI-POS-2026)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl pl-10 pr-4 py-3 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#00AEEF] uppercase"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl text-[11px] text-slate-600 space-y-1 font-mono">
              <div className="font-bold text-slate-800 uppercase text-[10px]">
                Registered Store Keys:
              </div>
              <div>
                • Ranchi Hub:{" "}
                <code className="text-[#00AEEF] font-bold">
                  PRG-RANCHI-POS-2026
                </code>
              </div>
              <div>
                • Patna Branch:{" "}
                <code className="text-[#00AEEF] font-bold">
                  PRG-PATNA-POS-2026
                </code>
              </div>
              <div>
                • Delhi Branch:{" "}
                <code className="text-[#00AEEF] font-bold">
                  PRG-DELHI-POS-2026
                </code>
              </div>
              <div>
                • Quick Demo:{" "}
                <code className="text-[#00AEEF] font-bold">
                  PRAYOG-DEMO-POS
                </code>
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-[#00AEEF] hover:bg-[#0096D6] text-white font-extrabold py-3.5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#00AEEF]/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Authenticate & Bind Tablet Device</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // 6.1 & 6.2 AUTHORIZED POS TERMINAL DASHBOARD
  // -------------------------------------------------------------
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Minimalist Header */}
      <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            Walk-in POS Desk
          </h1>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {deviceId}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-end">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={selectedStore}
              onChange={(e) => {
                setSelectedStore(e.target.value as "ranchi" | "patna" | "delhi");
              }}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none pr-1 cursor-pointer"
            >
              {dynamicStores.map((st) => (
                <option key={st.code} value={st.code.toLowerCase()}>
                  {st.city || st.name} ({st.code})
                  {st.status !== "Operational" ? " · Inactive" : ""}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setOpenCreateStoreMode(true);
              setActiveTab("stores");
            }}
            className="flex items-center gap-1.5 bg-slate-900 hover:bg-black text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Store</span>
          </button>

          <button
            onClick={handleDeauthorizeDevice}
            title="Lock Terminal"
            className="p-2 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded-xl border border-slate-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* New Order Alert Banner */}
      {newOrderAlert && (
        <div className="bg-amber-400 text-slate-900 px-5 py-3 rounded-2xl flex items-center gap-3 animate-in slide-in-from-top-2 duration-200 shadow-lg">
          <Bell className="w-5 h-5 shrink-0 animate-bounce" />
          <span className="font-extrabold text-sm">
            New customer order received from the kiosk!
          </span>
          <button
            onClick={() => {
              setActiveTab("live");
              setNewOrderAlert(false);
            }}
            className="ml-auto text-xs font-black bg-slate-900 text-white px-3 py-1.5 rounded-xl"
          >
            View Order →
          </button>
        </div>
      )}

      {/* Tab Switcher & Quick Navigation */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setActiveTab("live")}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-xs transition-all cursor-pointer ${
              activeTab === "live"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Bell
              className={`w-3.5 h-3.5 ${pendingCount > 0 && activeTab !== "live" ? "text-amber-500" : ""}`}
            />
            <span>Live Orders</span>
            {pendingCount > 0 && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                  activeTab === "live"
                    ? "bg-white text-slate-900"
                    : "bg-red-500 text-white"
                }`}
              >
                {pendingCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("manual")}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-xs transition-all cursor-pointer ${
              activeTab === "manual"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
            <span>Manual POS</span>
          </button>
          <button
            onClick={() => {
              setOpenCreateStoreMode(false);
              setActiveTab("stores");
            }}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-xs transition-all cursor-pointer ${
              activeTab === "stores"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Stores</span>
          </button>
        </div>

        {activeTab === "live" && (
          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl flex-wrap">
              {[
                { value: "all", label: "All Stores" },
                ...dynamicStores.map((st) => ({
                  value: st.code.toLowerCase(),
                  label: st.city || st.code,
                })),
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setLiveStoreFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                    liveStoreFilter === opt.value
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              onClick={pollServerSessions}
              className="flex items-center gap-1.5 text-xs font-black text-slate-600 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-xl transition-all cursor-pointer border border-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        )}
      </div>

      {/* LIVE ORDERS TAB */}
      {activeTab === "live" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {liveSortedSessions.length === 0 ? (
                <div className="bg-white rounded-3xl border border-slate-200 py-20 text-center">
                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-200">
                    <ShoppingBag className="w-8 h-8 text-slate-300" />
                  </div>
                  <p className="text-sm font-bold text-slate-500">
                    No customer orders yet
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                    When a customer submits an order from the kiosk, it will
                    appear here instantly.
                  </p>
                  <div className="mt-6 flex items-center justify-center gap-3 flex-wrap">
                    {dynamicStores.map((st) => (
                      <a
                        key={st.code}
                        href={`/walk-in/${st.code.toLowerCase()}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs font-extrabold text-[#00AEEF] bg-[#E0F7FC] px-3 py-2 rounded-xl hover:bg-[#00AEEF] hover:text-white transition-colors"
                      >
                        <Store className="w-3.5 h-3.5" />
                        Open {st.city || st.code} Kiosk
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : (
                Object.entries(liveGroupedByDate).map(
                  ([dateLabel, sessionsInGroup]) => (
                    <div key={dateLabel} className="space-y-3">
                      {/* Date Section Header */}
                      <div className="flex items-center gap-2 pt-2">
                        <div className="flex items-center gap-1.5 bg-slate-200/80 px-3 py-1 rounded-full text-xs font-black text-slate-800">
                          <Calendar className="w-3.5 h-3.5 text-[#00AEEF]" />
                          <span>{dateLabel}</span>
                        </div>
                        <div className="h-px bg-slate-200 flex-1" />
                        <span className="text-[11px] font-bold text-slate-400">
                          {sessionsInGroup.length} order
                          {sessionsInGroup.length > 1 ? "s" : ""}
                        </span>
                      </div>

                      {/* Orders Grid for this date */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                        {sessionsInGroup.map((session) => (
                          <LiveSessionCard
                            key={session.id}
                            session={session}
                            onAccept={() => handleAcceptSession(session)}
                            onMarkPaid={() => handleMarkPaid(session)}
                            onCancel={() => handleCancelSession(session)}
                            onPrint={() => handlePrintLiveSession(session)}
                          />
                        ))}
                      </div>
                    </div>
                  ),
                )
              )}
            </div>
      )}

      {/* MANUAL POS BILLING TAB */}
      {activeTab === "manual" && (
        <div className="animate-in fade-in duration-200">
          {/* If Transaction Completed -> Show Thermal Invoice Receipt Modal */}
          {completedTransaction ? (
            <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-8 shadow-2xl space-y-6 text-slate-900 text-center animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto border-2 border-emerald-200 shadow-lg">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div>
                <div className="flex items-center justify-center gap-2">
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase px-3 py-1 rounded-full">
                    SALE RECORDED • INVENTORY DEDUCTED
                  </span>
                  <span className="bg-slate-100 text-slate-800 text-[10px] font-black uppercase px-3 py-1 rounded-full border border-slate-200">
                    SOURCE: {completedTransaction.orderSource}
                  </span>
                </div>
                <h2 className="text-2xl font-black text-slate-900 mt-2">
                  Walk-in Order Completed
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  Store: {completedTransaction.store} • Terminal:{" "}
                  {completedTransaction.deviceId}
                </p>
              </div>

              {emailSentAlert && (
                <div className="bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold p-3 rounded-2xl flex items-center gap-2 text-left animate-in fade-in">
                  <Check className="w-4 h-4 text-blue-600" />
                  <span>
                    Tax Invoice PDF emailed successfully to{" "}
                    <strong>{completedTransaction.customerEmail}</strong>
                  </span>
                </div>
              )}

              {/* Thermal Receipt Print Area */}
              <div
                id="thermal-receipt-area"
                className="bg-slate-50 border border-slate-300 rounded-2xl p-5 text-left space-y-3 text-xs font-mono shadow-inner"
              >
                <div className="text-center pb-2 border-b border-dashed border-slate-300">
                  <h3 className="font-black text-sm text-slate-900 uppercase">
                    PRAYOG INDIA TECH LABS
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    {completedTransaction.store}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    GSTIN: 20AAGCP8845K1Z2 • TEL: +91 98765 43210
                  </p>
                </div>

                <div className="flex justify-between border-b border-slate-200 pb-1.5 text-[11px]">
                  <span className="text-slate-500">Tax Invoice No:</span>
                  <span className="font-bold text-slate-900">
                    {completedTransaction.invoiceNo}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1.5 text-[11px]">
                  <span className="text-slate-500">Order Source:</span>
                  <span className="font-black text-emerald-700">
                    {completedTransaction.orderSource} (
                    {completedTransaction.storeId})
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-1.5 text-[11px]">
                  <span className="text-slate-500">Date & Time:</span>
                  <span className="text-slate-700">
                    {completedTransaction.date}
                  </span>
                </div>

                {/* Customer & B2B Details */}
                <div className="border-b border-slate-200 pb-2 space-y-0.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer:</span>
                    <span className="text-slate-800 font-bold">
                      {completedTransaction.customerName}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer Type:</span>
                    <span className="font-extrabold text-[#00AEEF]">
                      {completedTransaction.customerType}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Invoice Classification:
                    </span>
                    <span className="font-bold text-purple-700">
                      {completedTransaction.invoiceTypeLabel}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mobile:</span>
                    <span className="text-slate-700">
                      {completedTransaction.customerPhone}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Loyalty Rewards:</span>
                    <span className="font-extrabold text-emerald-700">
                      +{completedTransaction.rewardsEarned} Prayog Coins Earned
                    </span>
                  </div>
                  {completedTransaction.isB2B && (
                    <div className="pt-1 text-[10px] text-slate-600 bg-white p-2 rounded border border-slate-200 space-y-0.5">
                      <div className="font-bold text-slate-900 uppercase">
                        {completedTransaction.companyName}
                      </div>
                      <div>
                        GSTIN:{" "}
                        <span className="font-bold">
                          {completedTransaction.gstin}
                        </span>
                      </div>
                      {completedTransaction.companyAddress && (
                        <div>
                          Address: {completedTransaction.companyAddress}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Itemized breakdown */}
                <div className="py-2 space-y-1.5 border-b border-dashed border-slate-300">
                  <div className="text-[10px] font-bold text-slate-400 uppercase flex justify-between">
                    <span>Item Description</span>
                    <span>Qty x Rate = Amount</span>
                  </div>
                  {completedTransaction.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between text-slate-800 font-semibold text-[11px]"
                    >
                      <span className="truncate max-w-[210px]">
                        {it.product.name}
                      </span>
                      <span>
                        {it.quantity} x ₹{it.unitPrice} = ₹
                        {(it.quantity * it.unitPrice).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Section 6.2 Split Payment Structured Breakdown */}
                <div className="pt-1 space-y-1 text-slate-700 text-[11px]">
                  <div className="flex justify-between">
                    <span>Subtotal (Net):</span>
                    <span>
                      ₹{(completedTransaction.total / 1.18).toFixed(0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST (18% Tax Included):</span>
                    <span>
                      ₹
                      {(
                        completedTransaction.total -
                        completedTransaction.total / 1.18
                      ).toFixed(0)}
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-sm text-slate-900 pt-1 border-t border-slate-300">
                    <span>Total Order Amount:</span>
                    <span>₹{completedTransaction.total.toLocaleString()}</span>
                  </div>

                  {/* Multi-Mode Tree Breakdown */}
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200 mt-2 space-y-1 text-slate-800 font-mono text-[11px]">
                    <div className="font-bold text-slate-900">
                      Payment Breakdown:
                    </div>
                    <div className="pl-1 text-slate-700">
                      <div>
                        ├── Cash Payment:{" "}
                        <strong className="text-emerald-700 font-bold">
                          ₹{completedTransaction.cash.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        ├── UPI Payment:{" "}
                        <strong className="text-[#00AEEF] font-bold">
                          ₹{completedTransaction.upi.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        └── Card Payment:{" "}
                        <strong className="text-purple-700 font-bold">
                          ₹{completedTransaction.card.toLocaleString()}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {completedTransaction.communityOptIn && (
                    <div className="pt-2 text-[10px] text-center text-slate-500 italic">
                      ✓ Opted in for Prayog India Workshops, Internships & Drone
                      Training Updates
                    </div>
                  )}
                </div>
              </div>

              {/* Instant Invoice Actions Bar (§6.2) */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => window.print()}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-3 rounded-xl flex items-center gap-2 shadow-md cursor-pointer active:scale-95"
                >
                  <Printer className="w-4 h-4 text-[#00AEEF]" />
                  <span>Thermal Print Invoice</span>
                </button>

                <a
                  href={`https://wa.me/${completedTransaction.customerPhone ? `91${completedTransaction.customerPhone}` : "918709789641"}?text=${encodeURIComponent(`Hi ${completedTransaction.customerName}, thank you for purchasing hardware at Prayog India (${completedTransaction.store})!\n\nYour Tax Invoice: ${completedTransaction.invoiceNo}\nTotal Amount Paid: ₹${completedTransaction.total}\nPayment Breakdown: Cash: ₹${completedTransaction.cash}, UPI: ₹${completedTransaction.upi}, Card: ₹${completedTransaction.card}\n\nDownload PDF: https://prayogindia.in/invoices/${completedTransaction.invoiceNo}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold px-4 py-3 rounded-xl flex items-center gap-2 shadow-md active:scale-95"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Send PDF via WhatsApp</span>
                </a>

                <button
                  onClick={handleSendEmailInvoice}
                  className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-extrabold px-4 py-3 rounded-xl flex items-center gap-2 shadow-md cursor-pointer active:scale-95"
                >
                  <Mail className="w-4 h-4" />
                  <span>Email Invoice</span>
                </button>

                <button
                  onClick={handleResetPOS}
                  className="bg-[#00AEEF] hover:bg-[#0096D6] text-white text-xs font-extrabold px-5 py-3 rounded-xl flex items-center gap-2 shadow-md cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>New POS Transaction</span>
                </button>
              </div>
            </div>
          ) : (
            /* POS Split Screen: Left Catalogue + Right Cart & Split Payment */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Catalogue Grid (Span 7) */}
              <div className="lg:col-span-7 space-y-4">
                {/* Search & Category Filter */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Scan SKU or search product (press Enter to add)"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && searchQuery.trim()) {
                            e.preventDefault();
                            const firstInStock = filteredProducts.find(
                              (p) => getLocalStock(p.id) > 0,
                            );
                            if (firstInStock) {
                              handleAddToCart(firstInStock);
                              setSearchQuery("");
                            }
                          }
                        }}
                        className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] rounded-xl pl-10 pr-8 py-2.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#005CA9]/15 transition-all"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                          aria-label="Clear search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setInStockOnly((v) => !v)}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5 ${
                        inStockOnly
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          inStockOnly ? "bg-white" : "bg-emerald-500"
                        }`}
                      />
                      <span>In Stock Only</span>
                    </button>
                  </div>

                  {/* Category Pills (Synchronized with canonical Website/App DB parent categories) */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
                    {[
                      "All",
                      ...(catalogCategories.length > 0
                        ? catalogCategories
                        : Array.from(
                            new Set(activeCatalog.map((p) => p.category).filter(Boolean)),
                          ).sort()),
                    ].map((cat) => (
                      <button
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setSelectedSubcategory("All");
                        }}
                        className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          selectedCategory === cat
                            ? "bg-[#0A0A5C] text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {activeParentSubcategories.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-[11px] pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setSelectedSubcategory("All")}
                        className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          selectedSubcategory === "All"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        All Subcategories
                      </button>
                      {activeParentSubcategories.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() =>
                            setSelectedSubcategory(
                              selectedSubcategory === sub.name ? "All" : sub.name,
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap transition-colors cursor-pointer ${
                            selectedSubcategory === sub.name
                              ? "bg-slate-900 text-white"
                              : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {sub.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Product Quick-Click Grid */}
                {filteredProducts.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl py-12 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-700">
                      No matching products found
                    </p>
                    <p className="text-xs text-slate-500">
                      {inStockOnly
                        ? "Try turning off 'In Stock Only' or searching another SKU."
                        : "Try a different keyword or category."}
                    </p>
                  </div>
                ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[640px] overflow-y-auto pr-1">
                  {filteredProducts.map((product) => {
                    const storeStock = getLocalStock(product.id);
                    const isStoreAvailable = storeStock > 0;

                    return (
                      <div
                        key={product.id}
                        className={`bg-white border rounded-2xl p-3 transition-all flex flex-col justify-between group relative ${
                          isStoreAvailable
                            ? "border-slate-200 hover:border-[#005CA9] hover:shadow-sm"
                            : "border-slate-200/70 bg-slate-50/70 opacity-75"
                        }`}
                      >
                        <div
                          className={isStoreAvailable ? "cursor-pointer" : "cursor-not-allowed"}
                          onClick={() => isStoreAvailable && handleAddToCart(product)}
                        >
                          <div className="relative h-24 w-full rounded-xl overflow-hidden bg-slate-50 mb-2">
                            <Image
                              src={product.image}
                              alt={product.name}
                              fill
                              sizes="(max-width: 640px) 45vw, 200px"
                              className="object-contain p-1.5"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-mono text-slate-400 truncate">
                              {product.sku}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                                isStoreAvailable
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-200/80 text-slate-500"
                              }`}
                            >
                              <span
                                className={`w-1 h-1 rounded-full ${
                                  isStoreAvailable ? "bg-emerald-500" : "bg-slate-400"
                                }`}
                              />
                              {isStoreAvailable ? `${storeStock} left` : "Out"}
                            </span>
                          </div>
                          <h3 className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug group-hover:text-[#005CA9] transition-colors">
                            {product.name}
                          </h3>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">
                            ₹{product.price.toLocaleString("en-IN")}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(product)}
                            disabled={!isStoreAvailable}
                            title={
                              isStoreAvailable
                                ? "Add to Bill"
                                : "Out of stock at this store"
                            }
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              isStoreAvailable
                                ? "bg-[#0A0A5C]/8 text-[#0A0A5C] hover:bg-[#0A0A5C] hover:text-white cursor-pointer"
                                : "bg-slate-100 text-slate-300 cursor-not-allowed"
                            }`}
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>

              {/* Right Column: Customer Info, POS Cart & Split Payment Engine (Span 5) */}
              <div className="lg:col-span-5 space-y-4">
                {/* Customer Details Card */}
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#005CA9]" />
                      <span>Customer Details</span>
                    </h2>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                      <Gift className="w-3 h-3" />+
                      {
                        calculateEarnedRewards(grandTotal, customerType)
                          .coinsEarned
                      }{" "}
                      coins
                    </span>
                  </div>

                  {/* Order Channel Selector (Sales Incentive Attribution) */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Order Channel
                    </span>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
                      {(
                        [
                          { id: "WALK_IN", label: "Walk-in", Icon: Store },
                          { id: "B2B", label: "B2B", Icon: ShoppingBag },
                          { id: "PHONE_CALL", label: "Phone Call", Icon: Phone },
                        ] as Array<{
                          id: PosSalesChannel;
                          label: string;
                          Icon: React.ComponentType<{ className?: string }>;
                        }>
                      ).map(({ id, label, Icon }) => {
                        const active = salesChannel === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setSalesChannel(id);
                              if (id === "B2B") {
                                setCustomerType("B2B Customer");
                                setIsB2B(true);
                              } else if (id === "WALK_IN" && customerType === "B2B Customer") {
                                setCustomerType("Walk-in Customer");
                              }
                            }}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
                              active
                                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Customer Type Pills */}
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    {(
                      [
                        "Walk-in Customer",
                        "B2B Customer",
                        "Registered Customer",
                        "B2C Customer",
                        "Guest Customer",
                      ] as CustomerType[]
                    ).map((t) => {
                      const isSelected = customerType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setCustomerType(t)}
                          className={`px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#0A0A5C] text-white border-[#0A0A5C]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {t.replace(" Customer", "")}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Pricing Label */}
                  <div className="text-[11px] font-medium text-[#005CA9] flex items-center gap-1.5">
                    <BadgePercent className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {
                        CUSTOMER_TYPE_RULES[getCustomerTypeCode(customerType)]
                          .pricing.ruleName
                      }
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Full name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] rounded-xl px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none"
                    />
                    <input
                      type="tel"
                      maxLength={10}
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={(e) =>
                        setCustomerPhone(e.target.value.replace(/\D/g, ""))
                      }
                      className="bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] rounded-xl px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none"
                    />
                  </div>

                  <input
                    type="email"
                    placeholder="Email for e-invoice (optional)"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#005CA9] rounded-xl px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 outline-none"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={isB2B}
                        onChange={(e) => setIsB2B(e.target.checked)}
                        className="accent-[#00AEEF] rounded w-3.5 h-3.5"
                      />
                      <span>B2B Tax Invoice</span>
                    </label>

                    {/* 6.2 Community Opt-in Checkbox */}
                    <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-emerald-700">
                      <input
                        type="checkbox"
                        checked={communityOptIn}
                        onChange={(e) => setCommunityOptIn(e.target.checked)}
                        className="accent-emerald-600 rounded w-3.5 h-3.5"
                      />
                      <span>PRAYOG Community Opt-In</span>
                    </label>
                  </div>

                  {isB2B && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 animate-in fade-in">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Company / Institution Name"
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold text-slate-800"
                        />
                        <input
                          type="text"
                          placeholder="GSTIN (e.g. 20AAGCP8845K1Z2)"
                          value={gstin}
                          onChange={(e) =>
                            setGstin(e.target.value.toUpperCase())
                          }
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-mono font-bold text-slate-800 uppercase"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Institutional Registered Address"
                        value={companyAddress}
                        onChange={(e) => setCompanyAddress(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs font-semibold text-slate-800"
                      />
                    </div>
                  )}
                </div>

                {/* Current Bill Card */}
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-[#005CA9]" />
                      <span>Current Bill</span>
                      <span className="ml-1 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {posCart.length}
                      </span>
                    </h2>
                    {posCart.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPosCart([])}
                        className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {posCart.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 font-medium">
                      Scan items or click products on the left to add to bill.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {evaluatedCartLines.map(({ item, eval: ev }) => (
                        <div
                          key={item.product.id}
                          className={`p-2.5 rounded-xl border space-y-2 text-xs transition-colors ${
                            ev.isBelowFloor
                              ? "bg-rose-50/70 border-rose-300"
                              : "bg-slate-50/70 border-slate-200"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-bold text-slate-900 truncate">
                                {item.product.name}
                              </h4>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 font-mono mt-0.5">
                                <span>List: ₹{ev.listPrice.toLocaleString("en-IN")}</span>
                                <span className="text-slate-600">
                                  Buy: ₹{ev.purchasePrice.toLocaleString("en-IN")}
                                </span>
                                <span className="font-bold text-[#005CA9]">
                                  Floor: ₹{ev.floorPrice.toLocaleString("en-IN")}
                                  {ev.isUsingPurchaseFallback ? " (cost)" : ""}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleUpdateQuantity(item.product.id, -1)}
                                className="w-5 h-5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-extrabold text-slate-800 w-5 text-center">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateQuantity(item.product.id, 1)}
                                className="w-5 h-5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item.product.id)}
                                className="text-slate-400 hover:text-rose-600 p-1 ml-0.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Per-product Discount (% & ₹ synced) & Live Profit row */}
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                            <DiscountSyncInputs
                              listPrice={ev.listPrice}
                              floorPrice={ev.floorPrice}
                              discountPct={item.discountPct ?? 0}
                              discountAmountPerUnit={ev.discountAmountPerUnit}
                              maxAllowedDiscountPct={ev.maxAllowedDiscountPct}
                              isBelowFloor={ev.isBelowFloor}
                              focusBorderClass="focus:border-[#005CA9]"
                              onChangeDiscountPct={(pct) =>
                                handleUpdateDiscount(item.product.id, String(pct))
                              }
                            />

                            <div className="text-right shrink-0">
                              <div className="font-black text-slate-900">
                                ₹{ev.lineSellingTotal.toLocaleString("en-IN")}
                                {ev.discountPct > 0 && (
                                  <span className="ml-1 text-[10px] font-normal text-slate-500">
                                    (@₹{ev.discountedUnitPrice})
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-[10px] font-bold ${
                                  ev.lineNetProfit >= 0
                                    ? "text-emerald-700"
                                    : "text-rose-600"
                                }`}
                              >
                                Profit: ₹{ev.lineNetProfit.toLocaleString("en-IN")}
                              </div>
                            </div>
                          </div>

                          {ev.isBelowFloor && (
                            <div className="flex items-center justify-between gap-2 bg-rose-100/80 border border-rose-200 text-rose-800 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold">
                              <span className="flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                Discounted ₹{ev.discountedUnitPrice} is below floor ₹{ev.floorPrice}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleResetLineToFloor(
                                    item.product.id,
                                    ev.maxAllowedDiscountPct,
                                  )
                                }
                                className="underline font-bold hover:text-rose-950 shrink-0 cursor-pointer"
                              >
                                Reset
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Totals Summary */}
                  <div className="pt-3 border-t border-slate-200 space-y-1 text-xs">
                    {totalDiscountAmount > 0 && (
                      <div className="flex justify-between text-amber-700 font-semibold">
                        <span>Total Negotiated Discount:</span>
                        <span>-₹{totalDiscountAmount.toLocaleString("en-IN")}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-500 font-medium">
                      <span>Subtotal (Net):</span>
                      <span>₹{subtotal.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 font-medium">
                      <span>GST (18% Tax):</span>
                      <span>₹{gstAmount.toLocaleString("en-IN")}</span>
                    </div>
                    {posCart.length > 0 && (
                      <div
                        className={`flex justify-between font-bold text-[11px] ${
                          totalEstimatedProfit >= 0
                            ? "text-emerald-700"
                            : "text-rose-600"
                        }`}
                      >
                        <span>Estimated Order Profit:</span>
                        <span>₹{totalEstimatedProfit.toLocaleString("en-IN")}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-black text-slate-900 pt-1 border-t border-slate-200">
                      <span>Total Order Amount:</span>
                      <span className="text-[#00AEEF]">
                        ₹{grandTotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 6.2 Split Payment Engine with Tree Visualizer */}
                <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-black uppercase text-slate-900 flex items-center gap-1.5">
                      <Banknote className="w-4 h-4 text-emerald-600" /> 3. Split
                      Payment Breakdown
                    </h2>
                    <span
                      className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                        remainingBalance === 0
                          ? "bg-emerald-100 text-emerald-700"
                          : remainingBalance > 0
                            ? "bg-amber-100 text-amber-800"
                            : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {remainingBalance === 0
                        ? "✓ Balanced"
                        : remainingBalance > 0
                          ? `Unpaid: ₹${remainingBalance}`
                          : `Change: ₹${Math.abs(remainingBalance)}`}
                    </span>
                  </div>

                  {/* 3 Split Inputs: Cash, UPI, Card */}
                  <div className="grid grid-cols-3 gap-2">
                    {/* Cash */}
                    <div className="bg-slate-50 p-2.5 rounded-2xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                        <span className="flex items-center gap-1">
                          <Banknote className="w-3 h-3 text-emerald-600" /> Cash
                        </span>
                        <button
                          onClick={() =>
                            setCashAmount(
                              remainingBalance > 0
                                ? cashAmount + remainingBalance
                                : grandTotal,
                            )
                          }
                          className="text-[9px] text-[#00AEEF] hover:underline cursor-pointer"
                        >
                          Fill
                        </button>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={cashAmount || ""}
                        placeholder="₹0"
                        onChange={(e) => setCashAmount(Number(e.target.value))}
                        className="w-full bg-white p-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {/* UPI */}
                    <div className="bg-slate-50 p-2.5 rounded-2xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                        <span className="flex items-center gap-1">
                          <QrCode className="w-3 h-3 text-[#00AEEF]" /> UPI QR
                        </span>
                        <button
                          onClick={() =>
                            setUpiAmount(
                              remainingBalance > 0
                                ? upiAmount + remainingBalance
                                : grandTotal,
                            )
                          }
                          className="text-[9px] text-[#00AEEF] hover:underline cursor-pointer"
                        >
                          Fill
                        </button>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={upiAmount || ""}
                        placeholder="₹0"
                        onChange={(e) => setUpiAmount(Number(e.target.value))}
                        className="w-full bg-white p-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-900"
                      />
                    </div>

                    {/* Card */}
                    <div className="bg-slate-50 p-2.5 rounded-2xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                        <span className="flex items-center gap-1">
                          <CreditCard className="w-3 h-3 text-purple-600" />{" "}
                          Card
                        </span>
                        <button
                          onClick={() =>
                            setCardAmount(
                              remainingBalance > 0
                                ? cardAmount + remainingBalance
                                : grandTotal,
                            )
                          }
                          className="text-[9px] text-[#00AEEF] hover:underline cursor-pointer"
                        >
                          Fill
                        </button>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={cardAmount || ""}
                        placeholder="₹0"
                        onChange={(e) => setCardAmount(Number(e.target.value))}
                        className="w-full bg-white p-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Tree Split Visualizer Matching Section 6.2 */}
                  <div className="bg-slate-900 text-slate-200 p-3 rounded-2xl font-mono text-[11px] space-y-0.5">
                    <div className="text-white font-bold">
                      Total Order Amount: ₹{grandTotal.toLocaleString()}
                    </div>
                    <div className="text-slate-400 pl-1">
                      <div>
                        ├── Cash Payment:{" "}
                        <span className="text-emerald-400 font-bold">
                          ₹{(Number(cashAmount) || 0).toLocaleString()}
                        </span>
                      </div>
                      <div>
                        ├── UPI Payment:{" "}
                        <span className="text-[#00AEEF] font-bold">
                          ₹{(Number(upiAmount) || 0).toLocaleString()}
                        </span>
                      </div>
                      <div>
                        └── Card Payment:{" "}
                        <span className="text-purple-300 font-bold">
                          ₹{(Number(cardAmount) || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Floor Price Guard Alert & Approval Request Trigger */}
                  {approvalFeedback && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold border flex items-start gap-2 ${
                        approvalFeedback.type === "success"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-rose-50 text-rose-800 border-rose-200"
                      }`}
                    >
                      {approvalFeedback.type === "success" ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{approvalFeedback.message}</span>
                    </div>
                  )}

                  {belowFloorLines.length > 0 && !activeApprovalId && (
                    <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2 text-rose-800 font-semibold">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {belowFloorLines.length} item(s) discounted below allowed minimum price. Checkout is locked until you adjust discounts or get Super Admin approval.
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setApprovalModalOpen(true)}
                          className="flex-1 bg-slate-900 hover:bg-black text-white font-bold py-2 px-3 rounded-xl text-[11px] transition-colors cursor-pointer"
                        >
                          Request Super Admin Approval
                        </button>
                        <button
                          type="button"
                          onClick={handleResetAllToFloor}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold py-2 px-3 rounded-xl text-[11px] transition-colors cursor-pointer"
                        >
                          Reset All to Floor
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Complete Walk-in Order CTA */}
                  <button
                    disabled={
                      posCart.length === 0 ||
                      remainingBalance > 0 ||
                      (belowFloorLines.length > 0 && !activeApprovalId)
                    }
                    onClick={handleCompleteSale}
                    className="w-full bg-[#00AEEF] hover:bg-[#0096D6] disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold py-3.5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#00AEEF]/25 flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#FFC20E]" />
                    <span>
                      {salesChannel === "PHONE_CALL"
                        ? "Complete Phone Call Order & Generate Invoice"
                        : salesChannel === "B2B"
                          ? "Complete B2B Order & Generate Invoice"
                          : "Complete Walk-in Sale & Generate Invoice"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STORES, ACCESS TOGGLE & CREDENTIAL VAULT */}
      {activeTab === "stores" && (
        <StoreAccessManager
          key={openCreateStoreMode ? "create-open" : "manage"}
          initialOpenCreate={openCreateStoreMode}
          onStoresUpdated={setDynamicStores}
        />
      )}

      {/* Below-Floor Discount Super Admin Approval Modal */}
      {approvalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Request Super Admin Discount Approval
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send this quote below floor price for one-time Super Admin review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2 max-h-48 overflow-y-auto text-xs">
              {belowFloorLines.map(({ item, eval: ev }) => (
                <div
                  key={item.product.id}
                  className="flex items-center justify-between gap-2 pb-2 border-b last:border-b-0 last:pb-0 border-slate-200"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">
                      {item.product.name} (×{item.quantity})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      List ₹{ev.listPrice} · Floor ₹{ev.floorPrice} · Cost ₹{ev.purchasePrice}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-rose-700">
                      ₹{ev.discountedUnitPrice} ({ev.discountPct}% off)
                    </p>
                    <p className="text-[10px] font-semibold text-slate-600">
                      Est. Profit: ₹{ev.lineNetProfit}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSubmitDiscountApproval} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Reason for Below-Floor Discount *
                </label>
                <textarea
                  rows={3}
                  required
                  value={approvalReason}
                  onChange={(e) => setApprovalReason(e.target.value)}
                  placeholder="e.g. Regular institutional client ordering bulk robotics kits..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 outline-none focus:border-[#005CA9]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setApprovalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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

      {/* Print-specific CSS: Print only the receipt, hide all dashboard UI */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #thermal-receipt-area,
          #thermal-receipt-area * {
            visibility: visible !important;
          }
          #thermal-receipt-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 400px !important;
            margin: 0 auto !important;
            padding: 16px !important;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
            color: black !important;
          }
        }
      `}</style>
    </div>
  );
}
