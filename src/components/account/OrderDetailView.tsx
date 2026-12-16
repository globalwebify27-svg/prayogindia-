"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useStore } from "@/context/StoreContext";
import { CustomerOrder } from "@/data/accountData";
import { readLocalStorageArrays } from "@/lib/localOrders";
import {
  Truck,
  CheckCircle2,
  ArrowLeft,
  FileText,
  XCircle,
  MessageSquare,
  ExternalLink,
  Star,
  Loader2,
  Download,
  Printer,
  Tag,
  Coins,
  MapPin,
  Store,
  Clock,
  Navigation,
} from "lucide-react";
import { ProfessionalBillModal } from "@/components/invoice/ProfessionalBillModal";
import { RateAndReviewModal } from "@/components/reviews/RateAndReviewModal";
import { OrderCancellationModal } from "@/components/orders/OrderCancellationModal";
import { customerOrderToBillOrder } from "@/components/account/orderFormatters";

interface OrderDetailProps {
  orderId: string;
}

function formatOrderStatus(status: string): CustomerOrder["status"] {
  const norm = (status || "").toUpperCase().replace(/[\s-]/g, "_");
  if (norm.includes("DELIVER") || norm.includes("ARRIV")) return "Delivered";
  if (norm.includes("SHIP") || norm.includes("TRANSIT") || norm.includes("OUT_FOR_DELIVERY")) return "Shipped";
  if (norm.includes("CANCEL")) return "Order Placed";
  if (norm.includes("PACK")) return "Packed";
  if (norm.includes("PROCESS")) return "Processing";
  if (norm.includes("CONFIRM") || norm.includes("PAID")) return "Payment Confirmed";
  if (norm.includes("PLACE")) return "Order Placed";
  return "Order Placed";
}

export const OrderDetailView: React.FC<OrderDetailProps> = ({ orderId }) => {
  const router = useRouter();
  const { user } = useStore();

  const [liveOrder, setLiveOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);

  // Review Modal State
  const [reviewProduct, setReviewProduct] = useState<{
    id: string;
    name: string;
    image?: string;
    sku?: string;
    orderId?: string;
  } | null>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);

  const isLocalOnlyOrderIdRef = React.useRef(false);

  // Fetch live order details with strict authorization check
  useEffect(() => {
    let isMounted = true;

    async function loadLiveOrder() {
      let resolved: CustomerOrder | null = null;

      if (!isLocalOnlyOrderIdRef.current) {
        try {
          const res = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
          if (res.status === 401) {
            router.replace("/login");
            return;
          }
          if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const d = json.data;
            resolved = {
              id: d.id,
              orderNumber: d.orderNumber,
              date: new Date(d.createdAt).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              }),
              totalAmount: d.totalAmount,
              subtotal: d.subtotal,
              gstAmount: d.gstAmount,
              discountAmount: d.discountAmount,
              shippingCost: Number(d.shippingCost ?? 0),
              status: formatOrderStatus(d.status),
              itemsCount: d.items?.length || 1,
              shippingAddress: d.shippingAddress,
              paymentMethod: d.paymentMethod,
              paymentMode: d.paymentMethod,
              paymentStatus: d.paymentStatus,
              isPaid: d.paymentStatus === "PAID" || d.isPaid,
              courierName: d.shipment?.courierName || "Delhivery Surface Cargo",
              courierCode: d.shipment?.courierCode || "DELHIVERY",
              trackingNumber: d.shipment?.trackingNumber || "",
              trackingUrl:
                d.shipment?.trackingUrl || "https://www.delhivery.com",
              labelUrl: d.shipment?.labelUrl,
              estimatedDelivery: d.shipment?.estimatedDelivery,
              trackingEvents: d.shipment?.trackingEvents || [],
              isCancelable:
                d.status === "ORDER_PLACED" || d.status === "PAYMENT_FAILED",
              isReturnable: d.status === "DELIVERED",
              items:
                (d.items as Array<{
                  productId: string;
                  productName: string;
                  productSku?: string;
                  quantity: number;
                  price: number;
                  product?: { slug?: string; images?: Array<{ imageUrl?: string }> };
                }> | undefined)?.map((item) => ({
                  id: item.productId,
                  name: item.productName,
                  sku: item.productSku || "",
                  slug: item.product?.slug || item.productId,
                  quantity: item.quantity,
                  price: item.price,
                  image:
                    item.product?.images?.[0]?.imageUrl || "/placeholder.png",
                })) || [],
            };
          }
        }
        } catch (err) {
          console.warn("Could not load order details from API:", err);
        }
      }

      // Check local storage orders cache ONLY if order belongs to currently logged-in user
      if (!resolved && user) {
        try {
          const parsed =
            typeof window !== "undefined"
              ? readLocalStorageArrays([
                  "prayog_placed_orders",
                  "prayog_walkin_orders",
                ])
              : [];
          if (parsed.length > 0) {
            const currentEmail = (user.email || "").toLowerCase().trim();
            const currentUserId = user.id ? String(user.id) : "";
            const currentPhone = (user.phone || "").replace(/\D/g, "").slice(-10);

            interface LocalDetailOrder {
              id?: string;
              orderNumber?: string;
              userId?: string;
              user_id?: string;
              customerEmail?: string;
              customerMobile?: string;
              customerPhone?: string;
              user?: { id?: string; email?: string; phone?: string };
              createdAt?: string;
              totalAmount?: number;
              subtotal?: number;
              shippingCost?: number;
              status?: string;
              shippingAddress?: string;
              courierCode?: string;
              courierName?: string;
              paymentMethod?: string;
              paymentMode?: string;
              paymentStatus?: string;
              isPaid?: boolean;
              items?: Array<{
                id?: string;
                name?: string;
                sku?: string;
                slug?: string;
                quantity?: number;
                price?: number;
                image?: string;
              }>;
            }
            const matches = (parsed as unknown as LocalDetailOrder[]).filter((o) => {
              const cleanOrderId = orderId.replace(/^ord-/, "");
              const matchesId =
                o.id === orderId ||
                o.orderNumber === orderId ||
                o.orderNumber === cleanOrderId ||
                `ord-${o.orderNumber}` === orderId;
              if (!matchesId) return false;
              const orderUserId = o.userId || o.user_id || o.user?.id;
              const orderUserEmail = (
                o.customerEmail ||
                o.user?.email ||
                ""
              )
                .toLowerCase()
                .trim();
              const orderPhone = (
                o.customerMobile ||
                o.customerPhone ||
                o.user?.phone ||
                ""
              )
                .replace(/\D/g, "")
                .slice(-10);

              if (currentPhone && currentPhone.length >= 10 && orderPhone === currentPhone) {
                return true;
              }
              if (currentUserId && orderUserId && String(orderUserId) === currentUserId) {
                return true;
              }
              if (currentEmail && orderUserEmail && orderUserEmail === currentEmail) {
                return true;
              }
              return false;
            });

            // Pick the match with the most advanced status if duplicates exist across keys
            const statusRank = (s?: string) => {
              const u = (s || "").toUpperCase();
              if (u.includes("DELIVER")) return 6;
              if (u.includes("OUT_FOR_DELIVERY")) return 5;
              if (u.includes("SHIP")) return 4;
              if (u.includes("PACK")) return 3;
              if (u.includes("PROCESS")) return 2;
              if (u.includes("CONFIRM") || u.includes("PAID")) return 1;
              return 0;
            };
            const found =
              matches.sort((a, b) => statusRank(b.status) - statusRank(a.status))[0] ||
              null;

            let overrideStatus: string | undefined;
            try {
              const mapRaw = localStorage.getItem("prayog_order_status_map");
              if (mapRaw) {
                const statusMap = JSON.parse(mapRaw) as Record<string, string>;
                const cleanOrderId = orderId.replace(/^ord-/, "");
                overrideStatus =
                  statusMap[orderId] ||
                  statusMap[cleanOrderId] ||
                  (found?.orderNumber ? statusMap[found.orderNumber] : undefined);
              }
            } catch {}

            if (found) {
              const effectiveRawStatus = overrideStatus || found.status || "ORDER_PLACED";
              resolved = {
                id: found.id || found.orderNumber || "local-order",
                orderNumber: found.orderNumber || found.id || "PRG-ORDER",
                date: found.createdAt
                  ? new Date(found.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "Today",
                totalAmount: Number(found.totalAmount ?? 0),
                subtotal: Number(found.subtotal ?? found.totalAmount ?? 0),
                shippingCost: Number(found.shippingCost ?? 0),
                paymentMethod: found.paymentMethod,
                paymentMode: found.paymentMode || found.paymentMethod,
                paymentStatus: found.paymentStatus,
                isPaid: found.isPaid,
                status: formatOrderStatus(effectiveRawStatus),
                itemsCount: found.items?.length || 1,
                shippingAddress: found.shippingAddress || "Delivery Address",
                courierCode: found.courierCode || "DELHIVERY",
                courierName: found.courierName || "Delhivery Surface Cargo",
                trackingNumber: found.courierCode === "STORE_PICKUP" ? "Counter Handover" : "DEL-99228811IN",
                trackingUrl: "https://www.delhivery.com",
                isCancelable: formatOrderStatus(effectiveRawStatus) !== "Delivered",
                isReturnable: formatOrderStatus(effectiveRawStatus) === "Delivered",
                items: (found.items || []).map((i) => ({
                  id: i.id || "item-1",
                  name: i.name || "Hardware Component",
                  sku: i.sku || "PRG-SKU",
                  slug: i.slug || "hardware",
                  quantity: i.quantity || 1,
                  price: i.price || 0,
                  image: i.image || "/placeholder.png",
                })),
              };
            }
          }
        } catch {}
      }

      if (isMounted) {
        setLiveOrder(resolved);
        setLoading(false);
      }
    }

    loadLiveOrder();

    const handleSync = () => {
      loadLiveOrder();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        loadLiveOrder();
      }
    };

    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadLiveOrder();
      }
    }, 5000);

    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleSync);
      window.addEventListener("prayog_orders_updated", handleSync);
      window.addEventListener("focus", handleSync);
      document.addEventListener("visibilitychange", handleVisibility);
    }

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleSync);
        window.removeEventListener("prayog_orders_updated", handleSync);
        window.removeEventListener("focus", handleSync);
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [orderId, user, router]);

  const order = liveOrder;

  // Request Modals State
  const [modalType, setModalType] = useState<
    "cancel" | "return" | "replacement" | "refund" | null
  >(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [requestReason, setRequestReason] = useState("");
  const [requestSubmittedMessage, setRequestSubmittedMessage] = useState<
    string | null
  >(null);

  // Section 21 Exact Order Timeline Flow:
  // Order Placed -> Payment Confirmed -> Processing -> Packed -> Shipped. Out for Delivery -> Delivered
  const isStorePickup = Boolean(
    order &&
      ((order.courierCode || "").toUpperCase() === "STORE_PICKUP" ||
        (order.courierName || "").toLowerCase().includes("store pickup") ||
        (order.courierName || "").toLowerCase().includes("in-store pickup") ||
        (order.shippingAddress || "").toLowerCase().includes("store pickup") ||
        (order.shippingAddress || "")
          .toLowerCase()
          .includes("prayog india experience center") ||
        (order.shippingAddress || "").toLowerCase().includes("city centre"))
  );

  const timelineSteps: Array<{ key: string; label: string; sub: string }> =
    isStorePickup
      ? [
          {
            key: "placed",
            label: "Order Placed",
            sub: "Store pickup order recorded",
          },
          {
            key: "payment",
            label: "Payment Confirmed",
            sub: "UPI/Card Verified",
          },
          {
            key: "processing",
            label: "Preparing at Store",
            sub: "Items picked & QA checked at store",
          },
          {
            key: "ready_pickup",
            label: "Ready for Pickup",
            sub: "Ready at counter (Show Order #)",
          },
          {
            key: "delivered",
            label: "Picked Up",
            sub: "Collected from Prayog Store",
          },
        ]
      : [
          { key: "placed", label: "Order Placed", sub: "Order recorded" },
          { key: "payment", label: "Payment Confirmed", sub: "UPI/Card Verified" },
          { key: "processing", label: "Processing", sub: "Warehouse QA" },
          { key: "packed", label: "Packed", sub: "Tamper-proof Box" },
          {
            key: "shipped_out",
            label: "Shipped · Out for Delivery",
            sub: "Surface/Air Courier",
          },
          { key: "delivered", label: "Delivered", sub: "Doorstep Handover" },
        ];

  const getStepIndex = (status: CustomerOrder["status"]) => {
    const s = (status || "").toLowerCase();
    if (isStorePickup) {
      if (s.includes("deliver") || s.includes("pick")) return 4;
      if (s.includes("ready") || s.includes("pack") || s.includes("shipped")) return 3;
      if (s.includes("process")) return 2;
      if (s.includes("confirm") || s.includes("paid")) return 1;
      return 0;
    }
    if (s.includes("deliver") || s.includes("arriv")) return 5;
    if (s.includes("out for delivery") || s.includes("shipped") || s.includes("transit")) return 4;
    if (s.includes("pack")) return 3;
    if (s.includes("process")) return 2;
    if (s.includes("confirm") || s.includes("paid")) return 1;
    return 0;
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center shadow-2xs space-y-3">
        <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Loading order details...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 sm:p-12 text-center shadow-2xs space-y-4 max-w-lg mx-auto my-8">
        <XCircle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900 tracking-tight">Order Not Found</h2>
        <p className="text-xs text-slate-500">
          This order does not exist or you do not have permission to view details for this order.
        </p>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0A1128] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My Orders</span>
        </Link>
      </div>
    );
  }

  const currentStepIndex = getStepIndex(order.status);

  const handleCancelOrderSubmit = async () => {
    try {
      const res = await fetch(`/api/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: requestReason }),
      });
      const data = await res.json();
      if (data.success) {
        setRequestSubmittedMessage(
          data.message ||
            `Order #${order.orderNumber} cancellation has been processed successfully.`,
        );
        if (liveOrder) {
          setLiveOrder({ ...liveOrder, isCancelable: false });
        }
      } else {
        setRequestSubmittedMessage(data.message || "Failed to cancel order.");
      }
    } catch {
      setRequestSubmittedMessage(
        "Network error while processing cancellation.",
      );
    } finally {
      setModalType(null);
    }
  };

  const handleRequestSubmit = () => {
    setRequestSubmittedMessage(
      `Your ${modalType?.toUpperCase()} request for Order #${order.orderNumber} has been logged with ticket reference. Our support team will respond within 4 business hours.`,
    );
    setModalType(null);
    setRequestReason("");
  };

  const rawStatus = (order.status || "").toLowerCase();
  const isCancelled = rawStatus.includes("cancel");
  const isCancellable =
    !isCancelled &&
    !rawStatus.includes("deliver") &&
    !rawStatus.includes("ship") &&
    !rawStatus.includes("out for delivery") &&
    !rawStatus.includes("return");

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 lg:p-7 shadow-2xs space-y-6 text-slate-900 animate-in fade-in duration-300">
      {/* 1. Header with Back link, Order ID, Status, and Actions */}
      <div className="space-y-3 pb-4 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#2563EB] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Orders</span>
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Order #{order.orderNumber}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Placed on {order.date} • {order.items.length}{" "}
              {order.items.length === 1 ? "item" : "items"} • Total: ₹{order.totalAmount.toLocaleString("en-IN")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInvoiceModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200/90 text-[#2563EB] text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer"
              title="View and download GST Tax Invoice"
            >
              <Download className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Download Invoice</span>
            </button>

            <button
              type="button"
              onClick={() =>
                window.open(
                  `/api/invoices/${order.id}?format=html&print=true`,
                  "_blank",
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shadow-2xs"
              title="Print Tax Invoice / Save as PDF in new tab"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Print / PDF</span>
            </button>

            <a
              href={`https://wa.me/918709789641?text=${encodeURIComponent(`Hi Prayog India, I need help with my Order #${order.orderNumber}.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 transition-colors shadow-2xs"
            >
              <span>WhatsApp Support</span>
            </a>
          </div>
        </div>
      </div>

      {/* Cancellation Notice Banner */}
      {rawStatus.includes("cancel") && (
        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 sm:p-5 text-xs text-rose-950 space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
            <h3 className="font-bold text-sm text-rose-900">This Order Has Been Cancelled</h3>
          </div>
          <p className="text-slate-600 leading-relaxed font-normal">
            {(order.paymentMethod || order.paymentMode || "").toLowerCase().includes("cod")
              ? "This Cash on Delivery order was cancelled. No payment was collected."
              : "If you were charged, a refund has been initiated to your original payment method. The refund will reflect in your account within 3–5 business days."}
          </p>
          {((order as CustomerOrder & { cancellationReferenceId?: string; cancellation?: { cancellationReferenceId?: string } }).cancellationReferenceId ||
            (order as CustomerOrder & { cancellation?: { cancellationReferenceId?: string } }).cancellation?.cancellationReferenceId) && (
            <div className="pt-1 text-[11px] font-mono text-slate-500">
              Cancellation Ref:{" "}
              <strong className="text-slate-800">
                {(order as CustomerOrder & { cancellationReferenceId?: string }).cancellationReferenceId ||
                  (order as CustomerOrder & { cancellation?: { cancellationReferenceId?: string } }).cancellation?.cancellationReferenceId}
              </strong>
            </div>
          )}
        </div>
      )}

      {requestSubmittedMessage && (
        <div className="bg-emerald-50 text-emerald-800 text-xs font-bold p-3.5 rounded-xl border border-emerald-200 flex items-center gap-2.5 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{requestSubmittedMessage}</span>
        </div>
      )}

      {/* 2. Order Progression Timeline (Vertical Stepper: Zero Overlap, Clean & Spacious) */}
      <div className="py-2 border-b border-slate-100 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Order Status & Tracking
          </h3>
          <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{order.status}</span>
          </span>
        </div>

        <div className="relative pl-6 space-y-4 py-1.5 before:absolute before:left-2 before:top-2.5 before:bottom-2.5 before:w-0.5 before:bg-slate-200">
          {timelineSteps.map((step, idx) => {
            const isCompleted = idx <= currentStepIndex;
            const isCurrent = idx === currentStepIndex;

            return (
              <div
                key={step.key}
                className="relative flex items-start justify-between gap-3"
              >
                {/* Step Circle / Dot */}
                <div
                  className={`absolute -left-6 top-0.5 w-4.5 h-4.5 rounded-full flex items-center justify-center transition-all ${
                    isCurrent
                      ? "bg-[#2563EB] text-white ring-4 ring-blue-100"
                      : isCompleted
                      ? "bg-emerald-500 text-white"
                      : "bg-white border-2 border-slate-300 text-slate-400"
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-3 h-3 text-white" />
                  ) : isCurrent ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  ) : (
                    <span className="w-1 h-1 rounded-full bg-slate-300" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`text-xs font-semibold leading-tight ${
                      isCurrent
                        ? "text-[#2563EB] font-bold"
                        : isCompleted
                        ? "text-slate-900"
                        : "text-slate-400"
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{step.sub}</p>
                </div>

                {isCurrent && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                    Current Status
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Delivery Executive notice and split action bar (Cancel | Chat with us) */}
        {!isCancelled && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/80 -mx-4 sm:-mx-6 lg:-mx-7 font-sans">
            <p className="px-4 sm:px-6 lg:px-7 pb-3 text-xs sm:text-sm text-slate-600 font-medium tracking-tight">
              {isStorePickup
                ? `Your order will be ready for counter pickup at Prayog India Experience Center, Ranchi. Please present Order #${order.orderNumber} at the pickup desk.`
                : "Delivery partner information will be shared after your order is dispatched for delivery."}
            </p>
            <div
              className={`border-t border-slate-200 grid ${
                isCancellable ? "grid-cols-2 divide-x divide-slate-200" : "grid-cols-1"
              } text-center`}
            >
              {isCancellable && (
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(true)}
                  className="py-3.5 px-3 text-center text-xs sm:text-sm font-bold text-slate-800 hover:text-rose-600 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer flex items-center justify-center gap-1.5 tracking-tight font-sans"
                >
                  <span>Cancel</span>
                </button>
              )}
              <a
                href="https://wa.me/918709789641?text=Hi%20Prayog%20India,%20I%20need%20help%20with%20my%20order."
                target="_blank"
                rel="noopener noreferrer"
                className="py-3.5 px-3 text-center text-xs sm:text-sm font-bold text-slate-800 hover:text-[#2563EB] hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer flex items-center justify-center gap-2 tracking-tight font-sans"
              >
                <MessageSquare className="w-4 h-4 text-slate-700" />
                <span>Chat with us</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {/* 3. Ordered Products (Clean List, Direct Product Links) */}
      <div className="py-2 border-b border-slate-100 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Ordered Products ({order.items.length})
        </h3>

        <div className="divide-y divide-slate-100">
          {order.items.map((item, idx) => (
            <div
              key={idx}
              className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
            >
              <Link
                href={`/products/${item.slug || item.id || item.sku}`}
                className="flex items-center gap-3 min-w-0 group/it cursor-pointer"
              >
                <div className="relative w-12 h-12 rounded-lg bg-slate-50 border border-slate-200/80 p-1 shrink-0 overflow-hidden flex items-center justify-center group-hover/it:border-[#2563EB]/40 transition-colors">
                  <Image
                    src={item.image}
                    alt={item.name}
                    width={44}
                    height={44}
                    className="object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-semibold text-slate-900 group-hover/it:text-[#2563EB] truncate transition-colors">
                    {item.name}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Qty: {item.quantity} • ₹{item.price.toLocaleString("en-IN")} each
                  </p>
                </div>
              </Link>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                </span>
                {(order.status?.toLowerCase().includes("delivered") || order.status?.toLowerCase().includes("arrived")) && (
                  <button
                    onClick={() =>
                      setReviewProduct({
                        id: item.id || item.sku,
                        name: item.name,
                        image: item.image,
                        sku: item.sku,
                        orderId: order.id,
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer transition-colors"
                  >
                    <Star className="w-3 h-3 fill-[#FFC200] text-[#FFC200]" />
                    <span>Rate & Review</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Delivery & Payment Details (Clean 2-Column Overview) */}
      <div className="py-2 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
        {/* Shipping & Delivery OR Store Pickup Details + Map */}
        {isStorePickup ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                Pickup Store Details
              </h4>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                <Store className="w-3 h-3" />
                In-Store Pickup
              </span>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-900 text-xs">
                    Prayog India Experience Center &amp; Main Hub
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    1st Floor, City Centre Mall, Club Road, Ranchi, Jharkhand - 834001
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5 text-emerald-600" />
                  Ready in 2 Hours • 10:00 AM – 8:00 PM
                </span>
                <a
                  href="https://www.google.com/maps/search/?api=1&query=City+Centre+Mall+Club+Road+Ranchi+Jharkhand+834001"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:underline"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Get Directions</span>
                </a>
              </div>

              <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 h-36">
                <iframe
                  title="Prayog India Store Location Map"
                  src="https://maps.google.com/maps?q=City+Centre+Mall+Club+Road+Ranchi+834001&t=&z=15&ie=UTF8&iwloc=&output=embed"
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <h4 className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
              Delivery Information
            </h4>
            <p className="text-slate-800 leading-relaxed font-medium">
              {order.shippingAddress}
            </p>
            <div className="pt-1 text-[11px] text-slate-600 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{order.courierName || "Delhivery Surface Cargo"}</span>
              </div>
              {order.trackingNumber && (
                <div className="flex items-center gap-2 pl-5">
                  <span className="font-mono text-slate-500">AWB: {order.trackingNumber}</span>
                  <a
                    href={order.trackingUrl || "https://www.delhivery.com"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#2563EB] hover:underline font-semibold"
                  >
                    <span>Track</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Payment Summary */}
        {(() => {
          type OrderPricingExtras = CustomerOrder & {
            couponCode?: string;
            coupon?: string;
            couponDiscount?: number;
            rewardPointsUsed?: number;
            pointsUsed?: number;
            coinsUsed?: number;
            rewardDiscount?: number;
          };
          const extOrder = order as OrderPricingExtras;
          const ordSubtotal = Number(order.subtotal || Math.round(order.totalAmount * 0.82));
          const ordTotal = Number(order.totalAmount || 0);
          const couponCode = extOrder.couponCode || extOrder.coupon || "";
          let couponDiscount = Number(extOrder.couponDiscount || 0);
          const rewardPointsUsed = Number(
            extOrder.rewardPointsUsed || extOrder.pointsUsed || extOrder.coinsUsed || 0
          );
          let rewardDiscount = Number(extOrder.rewardDiscount || 0);
          if (rewardPointsUsed > 0 && rewardDiscount === 0) {
            rewardDiscount = Math.round(rewardPointsUsed * 0.5);
          }
          const impliedDiscount = Math.max(0, ordSubtotal - ordTotal);
          if (couponDiscount === 0 && impliedDiscount > 0) {
            const remainderAfterCoins = Math.max(0, impliedDiscount - rewardDiscount);
            if (couponCode || remainderAfterCoins > 0) {
              couponDiscount = remainderAfterCoins;
            }
          }

          return (
            <div className="space-y-2">
              <h4 className="font-bold uppercase tracking-wider text-slate-400 text-[10px]">
                Payment Summary
              </h4>
              <div className="space-y-1 text-slate-600 font-medium">
                <div className="flex justify-between items-center">
                  <span>Payment Mode:</span>
                  <span className="font-semibold text-slate-900">
                    {(order.paymentMethod || order.paymentMode || "").toLowerCase().includes("cod") || (order.paymentMethod || order.paymentMode || "").toLowerCase().includes("cash on delivery") ? (
                      <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-bold">
                        Cash on Delivery (Pending)
                      </span>
                    ) : (
                      <span className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-bold">
                        {order.paymentMethod || "UPI / Online"} (Paid)
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>₹{ordSubtotal.toLocaleString("en-IN")}</span>
                </div>

                {/* Coupon Discount */}
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-semibold text-xs">
                    <span className="flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Coupon {couponCode ? `(${couponCode})` : "Discount"}:</span>
                    </span>
                    <span>-₹{couponDiscount.toLocaleString("en-IN")}</span>
                  </div>
                )}

                {/* Coins Redeemed */}
                {(rewardDiscount > 0 || rewardPointsUsed > 0) && (
                  <div className="flex justify-between text-amber-700 font-semibold text-xs">
                    <span className="flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>Coins Redeemed {rewardPointsUsed > 0 ? `(${rewardPointsUsed} Coins)` : ""}:</span>
                    </span>
                    <span className="text-emerald-600">-₹{(rewardDiscount || Math.round(rewardPointsUsed * 0.5)).toLocaleString("en-IN")}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>GST (18%):</span>
                  <span>Included</span>
                </div>
                <div className="flex justify-between">
                  <span>Shipping:</span>
                  {(() => {
                    const shipFee = Number(
                      (order as CustomerOrder & { shippingCost?: number }).shippingCost ?? 0
                    );
                    if (isStorePickup && shipFee === 0) {
                      return (
                        <span className="text-emerald-600 font-semibold">
                          Store Pickup (FREE)
                        </span>
                      );
                    }
                    if (shipFee > 0) {
                      return (
                        <span className="text-slate-900 font-semibold">
                          ₹{shipFee.toLocaleString("en-IN")}
                        </span>
                      );
                    }
                    return (
                      <span className="text-emerald-600 font-semibold">FREE</span>
                    );
                  })()}
                </div>
                <div className="flex justify-between text-slate-900 font-bold text-sm pt-1.5 border-t border-slate-100">
                  <span>{(order.paymentMethod || order.paymentMode || "").toLowerCase().includes("cod") || (order.paymentMethod || order.paymentMode || "").toLowerCase().includes("cash on delivery") ? "Total Payable (Due on Delivery):" : "Total Paid:"}</span>
                  <span className="text-[#2563EB]">₹{order.totalAmount.toLocaleString("en-IN")}</span>
                </div>
              </div>

              {/* Official GST Tax Invoice Card */}
              <div className="pt-2 border-t border-slate-100 mt-2">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/60">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 leading-tight">Tax Invoice (GST)</p>
                      <p className="text-[10px] text-slate-500">Includes 18% ITC breakdown</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInvoiceModal(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-bold shadow-2xs cursor-pointer transition-all active:scale-95"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* 5. Customer Order Actions */}
      <div className="pt-2">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* Contact Support Helpdesk */}
          <Link
            href="/account/support"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#FFC20E]" />
            <span>Support Helpdesk</span>
          </Link>
        </div>
      </div>

      {/* Action Request Modal (Cancel, Return, Replacement, Refund) */}
      {modalType && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setModalType(null)}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
          />
          <div className="relative max-w-md w-full bg-white rounded-3xl p-6 shadow-2xl z-10 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900 uppercase tracking-tight">
              {modalType === "cancel"
                ? "Cancel Hardware Order"
                : `Request ${modalType.toUpperCase()}`}
            </h3>

            {modalType === "cancel" ? (
              <p className="text-slate-600 leading-relaxed font-semibold">
                Are you sure you want to cancel Order{" "}
                <strong>#{order.orderNumber}</strong>? Your refund will be
                credited back to your original payment method.
              </p>
            ) : (
              <div className="space-y-2">
                <label className="font-extrabold text-slate-700 block">
                  Reason for {modalType}
                </label>
                <textarea
                  required
                  rows={3}
                  value={requestReason}
                  onChange={(e) => setRequestReason(e.target.value)}
                  placeholder={`Describe reason for ${modalType} (e.g. damaged in transit, defective sensor, incorrect kit component)...`}
                  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl focus:outline-none focus:border-[#2563EB] font-semibold text-slate-900"
                />
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={
                  modalType === "cancel"
                    ? handleCancelOrderSubmit
                    : handleRequestSubmit
                }
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2.5 rounded-xl font-black uppercase tracking-wider shadow-md cursor-pointer"
              >
                Submit Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Review Submission Modal */}
      {reviewProduct && (
        <RateAndReviewModal
          isOpen={!!reviewProduct}
          product={reviewProduct}
          onClose={() => setReviewProduct(null)}
          onSuccess={() => {
            setRequestSubmittedMessage("Review submitted successfully!");
            setTimeout(() => setRequestSubmittedMessage(null), 3000);
          }}
        />
      )}
      {/* 8. Professional Bill & Tax Invoice Modal */}
      {showInvoiceModal && (
        <ProfessionalBillModal
          order={customerOrderToBillOrder(order, user)}
          onClose={() => setShowInvoiceModal(false)}
        />
      )}

      {/* 9. Production-Grade Order Cancellation Modal */}
      {isCancelModalOpen && (
        <OrderCancellationModal
          isOpen={isCancelModalOpen}
          onClose={() => setIsCancelModalOpen(false)}
          order={order}
          onSuccess={(res) => {
            if (liveOrder) {
              setLiveOrder({
                ...liveOrder,
                status: "Cancelled" as CustomerOrder["status"],
                isCancelable: false,
                cancellationReferenceId: res.cancellationReferenceId,
              } as CustomerOrder & { cancellationReferenceId?: string });
            }
            setIsCancelModalOpen(false);
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("prayog_orders_updated"));
            }
          }}
        />
      )}
    </div>
  );
};
