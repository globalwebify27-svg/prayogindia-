"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useStore } from "@/context/StoreContext";
import {
  ShoppingBag,
  ShoppingCart,
  Heart,
  MapPin,
  ArrowRight,
  ChevronRight,
  CheckCircle2,
  Truck,
  Building2,
  Headphones,
  Zap,
  LogOut,
  User,
} from "lucide-react";
import { CustomerOrder, getOrderTimestamp } from "@/data/accountData";
import { PRODUCTS } from "@/data/mockData";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";

const digits10 = (raw: string) => raw.replace(/\D/g, "").slice(-10);
const formatDisplayPhone = (raw: string) => {
  const d = digits10(raw);
  return d.length === 10 ? `+91 ${d}` : raw;
};

function formatStatus(status: string): CustomerOrder["status"] {
  switch (status) {
    case "ORDER_PLACED":
      return "Order Placed";
    case "PAYMENT_CONFIRMED":
      return "Payment Confirmed";
    case "PROCESSING":
      return "Processing";
    case "PACKED":
      return "Packed";
    case "SHIPPED":
      return "Shipped";
    case "OUT_FOR_DELIVERY":
      return "Out for Delivery";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
    default:
      return (status?.replace(/_/g, " ") as CustomerOrder["status"]) || "Order Placed";
  }
}

function getProductThumbnail(item?: { id?: string; name?: string; image?: string; sku?: string }) {
  if (item?.image && item.image !== "/placeholder.png" && !item.image.includes("placeholder")) {
    return item.image;
  }
  if (item?.name) {
    const query = item.name.toLowerCase().trim();
    const matched = PRODUCTS.find(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        query.includes(p.name.toLowerCase()) ||
        (item.sku && p.sku && p.sku.toLowerCase() === item.sku.toLowerCase()) ||
        (item.id && p.id === item.id)
    );
    if (matched && matched.image) {
      return matched.image;
    }
  }
  const n = (item?.name || "").toLowerCase();
  if (n.includes("uno") || n.includes("arduino")) return "/images/products/arduino-uno-r3.png";
  if (n.includes("pi") || n.includes("raspberry")) return "/images/products/raspberry-pi-5.png";
  if (n.includes("sensor") || n.includes("ultrasonic")) return "/images/products/ultrasonic-sensor-hcsr04.png";
  if (n.includes("motor") || n.includes("driver")) return "/images/products/l298n-motor-driver.jpg";
  if (n.includes("chassis") || n.includes("robot")) return "/images/products/4wd-robot-chassis-kit.jpg";
  if (n.includes("esp32")) return "/images/products/esp32-devkit-v1.png";

  return "/images/products/arduino-uno-r3.png";
}

export const AccountDashboardView: React.FC = () => {
  const { user, isLoggedIn, cart, wishlist, logoutUser } = useStore();
  const router = useRouter();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [totalOrders, setTotalOrders] = useState<number>(0);
  const [ordersLoading, setOrdersLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadDashboardData() {
      let mapped: CustomerOrder[] = [];

      // 1. Fetch Orders from API
      try {
        const res = await fetch("/api/orders?limit=50");
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            interface RawApiOrder {
              id: string;
              orderNumber: string;
              createdAt?: string;
              totalAmount?: number | string;
              status: string;
              shippingAddress?: string;
              customerMobile?: string;
              customerPhone?: string;
              customerEmail?: string;
              userId?: string;
              user_id?: string;
              user?: { id?: string; email?: string };
              date?: string;
              items?: Array<{
                id?: string;
                productId?: string;
                productName?: string;
                name?: string;
                productSku?: string;
                quantity?: number;
                price?: number;
                image?: string;
                product?: { images?: Array<{ imageUrl?: string }> };
              }>;
            }
            const items = (json.data.items || []) as RawApiOrder[];
            mapped = items.map((o) => ({
              id: o.id,
              orderNumber: o.orderNumber,
              createdAt: o.createdAt,
              date: (() => {
                if (!o.createdAt) return "Recent";
                const d = new Date(o.createdAt);
                return isNaN(d.getTime())
                  ? "Recent"
                  : d.toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    });
              })(),
              totalAmount: typeof o.totalAmount === "number" ? o.totalAmount : Number(o.totalAmount || 0),
              status: formatStatus(o.status),
              itemsCount: o.items?.length || 1,
              shippingAddress: o.shippingAddress || "",
              items:
                o.items?.map((item) => ({
                  id: item.productId || item.id || "",
                  name: item.productName || item.name || "Component",
                  sku: item.productSku || "",
                  quantity: item.quantity || 1,
                  price: item.price || 0,
                  image:
                    item.product?.images?.[0]?.imageUrl || "/placeholder.png",
                })) || [],
            }));
          }
        }
      } catch (err) {
        console.warn("Could not load API orders for dashboard:", err);
      }

      // 2. Merge locally placed orders from browser cache ONLY for the logged-in user
      try {
        const stored =
          typeof window !== "undefined"
            ? localStorage.getItem("prayog_placed_orders")
            : null;
        if (stored && user) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const currentEmail = (user.email || "").toLowerCase().trim();
            const currentUserId = user.id ? String(user.id) : "";
            const currentPhone = (user.phone || "").replace(/\D/g, "").slice(-10);

            interface LocalStoredOrder {
              id?: string;
              orderNumber?: string;
              createdAt?: string;
              date?: string;
              totalAmount?: number;
              subtotal?: number;
              total?: number;
              status?: string;
              shippingAddress?: string;
              customerMobile?: string;
              customerPhone?: string;
              customerEmail?: string;
              userId?: string;
              user_id?: string;
              user?: { id?: string; email?: string };
              items?: Array<{
                id?: string;
                productId?: string;
                name?: string;
                productName?: string;
                sku?: string;
                productSku?: string;
                slug?: string;
                qty?: number;
                quantity?: number;
                price?: number;
                unitPrice?: number;
                image?: string;
                product?: { image?: string };
              }>;
            }
            const existingOrderNums = new Set(mapped.map((o) => o.orderNumber));
            const userOnlyParsed = (parsed as LocalStoredOrder[]).filter((o) => {
              if (existingOrderNums.has(o.orderNumber || "")) return false;
              const orderPhone = (
                o.customerMobile ||
                o.customerPhone ||
                o.shippingAddress ||
                ""
              ).replace(/\D/g, "");

              // If customer is authenticated with mobile number, strictly isolate by phone!
              if (currentPhone && currentPhone.length >= 10) {
                return orderPhone.includes(currentPhone);
              }

              const orderUserId = o.userId || o.user_id || o.user?.id;
              const orderUserEmail = (
                o.customerEmail ||
                o.user?.email ||
                ""
              )
                .toLowerCase()
                .trim();

              // Match by user email
              if (currentEmail && !currentEmail.includes("@otp.") && orderUserEmail && orderUserEmail === currentEmail) {
                return true;
              }
              // Match by user ID only if no phone number was specified
              if (currentUserId && currentUserId !== "usr-guest-checkout" && orderUserId && String(orderUserId) === currentUserId) {
                return true;
              }
              return false;
            });

            const localOrders: CustomerOrder[] = userOnlyParsed.map((o, oIdx) => {
                const rawItems = o.items || [];
                const resolvedItems =
                  rawItems.length > 0
                    ? rawItems.map((item, idx: number) => {
                        const itemName =
                          item.name || item.productName || "Arduino UNO R3 Official Rev3 Board";
                        const matchedProd = PRODUCTS.find(
                          (p) =>
                            p.name.toLowerCase() === itemName.toLowerCase() ||
                            p.id === (item.id || item.productId)
                        );
                        return {
                          id: item.id || item.productId || matchedProd?.id || `item-${idx + 1}`,
                          name: itemName,
                          sku: item.sku || item.productSku || matchedProd?.sku || "PRG-ARD-001",
                          slug: item.slug || matchedProd?.slug || "arduino-uno-r3-official-rev3-board",
                          quantity: item.quantity || 1,
                          price: item.price || matchedProd?.price || (o.totalAmount || 1200),
                          image:
                            item.image ||
                            matchedProd?.image ||
                            getProductThumbnail({ name: itemName, sku: item.sku }),
                        };
                      })
                    : [
                        {
                          id: "item-default",
                          name: "Arduino UNO R3 Official Rev3 Board (ATmega328P)",
                          sku: "PRG-ARD-001",
                          slug: "arduino-uno-r3-official-rev3-board",
                          quantity: 1,
                          price: o.totalAmount || 1200,
                          image: "/images/products/arduino-uno-r3.png",
                        },
                      ];

                return {
                  id: o.id || o.orderNumber || `local-${oIdx}`,
                  orderNumber: o.orderNumber || o.id || `PRG-LOCAL-${oIdx}`,
                  createdAt: o.createdAt || getOrderTimestamp(o),
                  date: (() => {
                    if (!o.createdAt) return "Today";
                    const d = new Date(o.createdAt);
                    return isNaN(d.getTime())
                      ? "Today"
                      : d.toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        });
                  })(),
                  totalAmount: typeof o.totalAmount === "number" ? o.totalAmount : Number(o.totalAmount || 0),
                  subtotal: typeof o.subtotal === "number" ? o.subtotal : Number(o.subtotal || o.totalAmount || 0),
                  status: formatStatus(o.status || "ORDER_PLACED"),
                  itemsCount: resolvedItems.length,
                  shippingAddress: o.shippingAddress || "",
                  items: resolvedItems,
                };
              });
            mapped = [...localOrders, ...mapped];
          }
        }
      } catch (cacheErr) {
        console.warn("Failed to load local orders cache:", cacheErr);
      }

      // 3. Chronological sorting: strictly latest order first, then second latest, etc.
      mapped.sort((a, b) => getOrderTimestamp(b) - getOrderTimestamp(a));

      if (isMounted) {
        setOrders(mapped);
        setTotalOrders(mapped.length);
        setOrdersLoading(false);
      }
    }

    if (isLoggedIn) {
      void loadDashboardData();
    } else {
      requestAnimationFrame(() => {
        if (!isMounted) return;
        setOrders([]);
        setTotalOrders(0);
        setOrdersLoading(false);
      });
    }

    return () => {
      isMounted = false;
    };
  }, [isLoggedIn, user]);

  // Derived real Statistics strictly from real orders
  const totalOrdersCount = totalOrders;
  const activeOrdersCount = orders.filter((o) => {
    const s = String(o?.status || "").toLowerCase();
    return (
      s.includes("shipped") ||
      s.includes("processing") ||
      s.includes("out for delivery") ||
      s.includes("packed") ||
      s.includes("placed") ||
      s.includes("confirmed")
    );
  }).length;
  const deliveredOrdersCount = orders.filter((o) => {
    const s = String(o?.status || "").toLowerCase();
    return s.includes("delivered") || s.includes("arrived");
  }).length;

  // User display name & phone/email subtitle
  const isRealEmail =
    typeof user?.email === "string" &&
    user.email.includes("@") &&
    !user.email.includes("@otp.") &&
    !user.email.includes("@prayogindia.local") &&
    !user.email.startsWith("user.");

  const isRealName =
    Boolean(user?.name) &&
    user!.name.trim() !== "" &&
    user!.name !== "Prayog Customer" &&
    user!.name !== "Customer" &&
    !user!.name.startsWith("Customer ");

  const displayName = isRealName
    ? user!.name.trim()
    : user?.phone
      ? formatDisplayPhone(user.phone)
      : isRealEmail
        ? user!.email!.split("@")[0]
        : "Member";

  const displaySubtitle = isRealName
    ? user?.phone
      ? formatDisplayPhone(user.phone)
      : isRealEmail
        ? user!.email!
        : null
    : isRealEmail
      ? user!.email!
      : null;

  const userInitial = displayName.charAt(0).toUpperCase();

  // Mobile navigation list
  const mobileMenuSections: Array<{
    title: string;
    items: Array<{
      label: string;
      href: string;
      icon: React.ComponentType<{ className?: string }>;
      iconColor?: string;
      badge?: string;
      badgeColor?: string;
      isExternal?: boolean;
    }>;
  }> = [
    {
      title: "My Account & Orders",
      items: [
        {
          label: "My Orders & Tracking",
          href: "/account/orders",
          icon: ShoppingBag,
          iconColor: "text-blue-600",
          badge: totalOrders > 0 ? `${totalOrders} Orders` : undefined,
          badgeColor: "bg-blue-50 text-[#2563EB] border-blue-200/60 font-semibold",
        },
        {
          label: "Edit Profile",
          href: "/account/profile",
          icon: User,
          iconColor: "text-slate-600",
        },
        {
          label: "Saved Addresses",
          href: "/account/addresses",
          icon: MapPin,
          iconColor: "text-indigo-600",
        },
        {
          label: "Shopping Cart",
          href: "/account/cart",
          icon: ShoppingCart,
          iconColor: "text-amber-600",
          badge: cart?.length ? `${cart.reduce((sum, i) => sum + i.quantity, 0)} Items` : undefined,
          badgeColor: "bg-amber-50 text-amber-800 border-amber-200/60 font-semibold",
        },
        {
          label: "Saved Wishlist",
          href: "/account/wishlist",
          icon: Heart,
          iconColor: "text-rose-500",
          badge: wishlist?.length ? `${wishlist.length} Items` : undefined,
          badgeColor: "bg-rose-50 text-rose-700 border-rose-200/60 font-semibold",
        },
        {
          label: "My Quotations (B2B)",
          href: "/account/quotations",
          icon: Building2,
          iconColor: "text-cyan-600",
        },
      ],
    },
    {
      title: "Help & Customer Support",
      items: [
        {
          label: "WhatsApp Support",
          href: "https://wa.me/918709789641?text=Hi%20Prayog%20India%2C%20I%20need%20assistance.",
          icon: WhatsAppIcon,
          iconColor: "text-emerald-500",
          isExternal: true,
        },
        {
          label: "Support Tickets",
          href: "/account/support",
          icon: Headphones,
          iconColor: "text-blue-600",
        },
      ],
    },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-4 animate-in fade-in duration-200">
      {/* ======================================================== */}
      {/* 1. TOP WELCOME HERO BANNER                              */}
      {/* ======================================================== */}
      <div className="bg-gradient-to-r from-[#EBF3FE] via-[#E4EFFE] to-[#D9E8FC] rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 lg:px-6 lg:py-5 border border-blue-200/70 shadow-xs relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between min-h-[105px] sm:min-h-[115px]">
        {/* Left Copy & Mobile Profile Header */}
        <div className="relative z-10 max-w-md sm:max-w-lg w-full">
          {/* Profile Card Header Row with Avatar */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-tr from-[#0A233F] via-[#12365D] to-[#2563EB] text-white flex items-center justify-center font-black text-base shadow-sm ring-2 ring-white/90 shrink-0">
                {userInitial || <User className="w-5 h-5 text-white" />}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                  {isLoggedIn ? "Welcome Back," : "Welcome,"}
                </span>
                <h1 className="text-base sm:text-2xl font-black text-slate-900 tracking-tight leading-tight truncate">
                  {displayName}!
                </h1>
                {displaySubtitle ? (
                  <p className="text-[11px] sm:text-xs text-slate-600 font-medium truncate mt-0.5">
                    {displaySubtitle}
                  </p>
                ) : (
                  <p className="text-[10.5px] sm:text-xs text-slate-500 font-normal truncate mt-0.5">
                    Account overview &amp; active hardware orders
                  </p>
                )}
              </div>
            </div>

            <Link
              href="/account/profile"
              className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 bg-white/90 hover:bg-white text-slate-700 hover:text-[#2563EB] rounded-xl border border-blue-200/70 shadow-2xs transition-all active:scale-95 flex items-center gap-1.5 shrink-0"
              title="Edit Profile"
              aria-label="Edit Profile"
            >
              <User className="w-3.5 h-3.5 text-[#2563EB]" />
              <span className="text-[11px] sm:text-xs font-bold text-slate-700">Profile</span>
            </Link>
          </div>

          {/* Mobile-only compact stats badges inside banner */}
          <div className="sm:hidden flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-blue-200/60">
            <Link
              href="/account/orders"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-white text-[#2563EB] border border-blue-200/70 shadow-2xs active:scale-95 transition-all"
            >
              <ShoppingBag className="w-3 h-3 text-[#2563EB]" />
              <span>{totalOrdersCount} Total Orders</span>
            </Link>
            {activeOrdersCount > 0 && (
              <Link
                href="/account/orders"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/70 shadow-2xs active:scale-95 transition-all"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <Truck className="w-3 h-3 text-emerald-700" />
                <span>{activeOrdersCount} Active</span>
              </Link>
            )}
            {wishlist?.length > 0 && (
              <Link
                href="/account/wishlist"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200/70 shadow-2xs active:scale-95 transition-all"
              >
                <Heart className="w-3 h-3 text-rose-600 fill-rose-500/20" />
                <span>{wishlist.length} Wishlist</span>
              </Link>
            )}
          </div>
        </div>

        {/* Right Skyline Panorama */}
        <div className="absolute right-0 top-0 bottom-0 w-[280px] sm:w-[380px] lg:w-[460px] h-full pointer-events-none select-none hidden md:block">
          <Image
            src="/images/account/skyline_banner_faded.png"
            alt="Cityscape"
            fill
            className="object-cover object-right"
            priority
          />
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. STATS ROW: 3 REAL METRIC CARDS (Desktop & Tablet only) */}
      {/* ======================================================== */}
      <div className="hidden sm:grid sm:grid-cols-3 gap-2.5 sm:gap-3">
        {/* 1. Total Orders */}
        <Link
          href="/account/orders"
          className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-3.5 border border-slate-100 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row items-center sm:justify-between text-center sm:text-left gap-1 sm:gap-2.5 group active:scale-[0.98]"
        >
          <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 min-w-0 w-full sm:w-auto">
            <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 w-full sm:w-auto">
              <span className="text-sm sm:text-xl font-bold text-slate-800 block leading-tight">
                {totalOrdersCount}
              </span>
              <span className="text-[10px] sm:text-xs font-normal text-slate-500 block truncate mt-0.5 sm:mt-0">
                Total Orders
              </span>
            </div>
          </div>
          <div className="hidden sm:flex w-7 h-7 rounded-full bg-slate-50 group-hover:bg-blue-50 text-slate-400 group-hover:text-[#2563EB] items-center justify-center shrink-0 transition-colors">
            <ChevronRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* 2. Active Orders */}
        <Link
          href="/account/orders"
          className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-3.5 border border-slate-100 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row items-center sm:justify-between text-center sm:text-left gap-1 sm:gap-2.5 group active:scale-[0.98]"
        >
          <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 min-w-0 w-full sm:w-auto">
            <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Truck className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 w-full sm:w-auto">
              <span className="text-sm sm:text-xl font-bold text-slate-800 block leading-tight">
                {activeOrdersCount}
              </span>
              <span className="text-[10px] sm:text-xs font-normal text-slate-500 block truncate mt-0.5 sm:mt-0">
                Active Orders
              </span>
            </div>
          </div>
          <div className="hidden sm:flex w-7 h-7 rounded-full bg-slate-50 group-hover:bg-emerald-50 text-slate-400 group-hover:text-emerald-600 items-center justify-center shrink-0 transition-colors">
            <ChevronRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* 3. Delivered Orders */}
        <Link
          href="/account/orders"
          className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-3.5 border border-slate-100 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row items-center sm:justify-between text-center sm:text-left gap-1 sm:gap-2.5 group active:scale-[0.98]"
        >
          <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2.5 min-w-0 w-full sm:w-auto">
            <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 w-full sm:w-auto">
              <span className="text-sm sm:text-xl font-bold text-slate-800 block leading-tight">
                {deliveredOrdersCount}
              </span>
              <span className="text-[10px] sm:text-xs font-normal text-slate-500 block truncate mt-0.5 sm:mt-0">
                Delivered
              </span>
            </div>
          </div>
          <div className="hidden sm:flex w-7 h-7 rounded-full bg-slate-50 group-hover:bg-purple-50 text-slate-400 group-hover:text-purple-600 items-center justify-center shrink-0 transition-colors">
            <ChevronRight className="w-3.5 h-3.5" />
          </div>
        </Link>
      </div>

      {/* ======================================================== */}
      {/* 3. TWO-COLUMN SPLIT: RECENT ORDERS & RIGHT SIDEBAR CARDS */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-start">
        {/* ── LEFT COLUMN: RECENT ORDERS (col-span-8) ── */}
        <div className="lg:col-span-8 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border-0 sm:border border-slate-100 shadow-xs space-y-3">
          {/* Header */}
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <h2 className="text-sm sm:text-base font-semibold text-slate-800 flex items-center gap-2 tracking-tight">
              <ShoppingCart className="w-4 h-4 text-slate-600" />
              <span>Recent Orders</span>
            </h2>
            {orders.length > 0 && (
              <Link
                href="/account/orders"
                className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1"
              >
                <span>View All Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {/* Orders Rows */}
          {ordersLoading ? (
            <div className="p-8 text-center text-xs text-slate-400 animate-pulse">
              Loading recent orders...
            </div>
          ) : orders.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {orders.slice(0, 4).map((ord) => {
                const isDelivered =
                  ord.status?.toLowerCase().includes("delivered") ||
                  ord.status?.toLowerCase().includes("arrived");
                const isShipped =
                  ord.status?.toLowerCase().includes("shipped") ||
                  ord.status?.toLowerCase().includes("out for delivery");
                const isProcessing =
                  ord.status?.toLowerCase().includes("processing") ||
                  ord.status?.toLowerCase().includes("confirmed") ||
                  ord.status?.toLowerCase().includes("placed");
                const isCancelled =
                  ord.status?.toLowerCase().includes("cancelled");

                const firstItem = ord.items?.[0] || {
                  name: "Arduino UNO R3 Official Rev3 Board (ATmega328P)",
                  image: "/images/products/arduino-uno-r3.png",
                  quantity: 1,
                  price: ord.totalAmount,
                };
                const itemThumb = getProductThumbnail(firstItem);
                const extraItemsCount = (ord.items?.length || 1) - 1;

                return (
                  <div
                    key={ord.id}
                    className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-slate-50/70 p-2.5 sm:px-3 rounded-2xl transition-colors group bg-slate-50/60 sm:bg-transparent border border-slate-100 sm:border-0 my-1 sm:my-0 shadow-2xs sm:shadow-none"
                  >
                    {/* Left: Product Thumbnail + Title + Order Number & Date */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white border border-slate-200/90 p-1 flex items-center justify-center relative overflow-hidden shrink-0 shadow-2xs">
                        <Image
                          src={itemThumb}
                          alt={firstItem.name}
                          fill
                          sizes="56px"
                          className="object-contain p-1"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <Link
                          href={`/account/orders/${ord.id}`}
                          className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-[#2563EB] line-clamp-1 tracking-tight transition-colors block"
                        >
                          {firstItem.name}
                        </Link>

                        <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 text-[10.5px] sm:text-[11px] text-slate-400 font-normal">
                          <span className="font-mono text-slate-600 font-medium">
                            #{ord.orderNumber}
                          </span>
                          <span>•</span>
                          <span>{ord.date}</span>
                          {extraItemsCount > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-[#2563EB] font-bold">
                                +{extraItemsCount} more {extraItemsCount === 1 ? "item" : "items"}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Status Pill + Amount + View Details */}
                    <div className="flex items-center justify-between sm:justify-end gap-2.5 sm:gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-slate-200/60">
                      {/* Status Pill */}
                      {isDelivered && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>Delivered</span>
                        </span>
                      )}
                      {isShipped && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-sky-50 text-sky-800 border border-sky-200/70 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                          <span>Shipped</span>
                        </span>
                      )}
                      {isProcessing && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/70 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          <span>Processing</span>
                        </span>
                      )}
                      {isCancelled && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-rose-50 text-rose-800 border border-rose-200/70 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          <span>Cancelled</span>
                        </span>
                      )}

                      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                        {/* Total Amount */}
                        <span className="font-bold text-xs sm:text-sm text-slate-900">
                          ₹{Number(ord.totalAmount || 0).toLocaleString("en-IN")}
                        </span>

                        {/* View Details Link */}
                        <Link
                          href={`/account/orders/${ord.id}`}
                          className="text-xs font-bold text-[#2563EB] hover:text-[#1D4ED8] flex items-center gap-0.5 shrink-0 bg-blue-50 hover:bg-blue-100 sm:bg-transparent px-2.5 py-1 sm:p-0 rounded-lg transition-colors active:scale-95 shadow-2xs sm:shadow-none"
                        >
                          <span>View</span>
                          <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Clean Dynamic Empty State when customer has 0 orders */
            <div className="py-10 px-4 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-slate-800">
                  No orders placed yet
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5 max-w-sm mx-auto">
                  When you place an order, its live tracking, status, and invoices will appear here.
                </p>
              </div>
              <Link
                href="/shop"
                className="inline-flex items-center gap-1.5 bg-[#0A1128] hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl transition-all shadow-xs"
              >
                <span>Explore Products</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          )}
        </div>

        {/* ── RIGHT COLUMN: QUICK ACTIONS & NEED HELP (Desktop only, hidden on mobile to avoid redundant cards) ── */}
        <div className="hidden lg:block lg:col-span-4 space-y-3.5 sm:space-y-4">
          {/* Card A: Quick Actions */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-100 shadow-xs space-y-3">
            <h3 className="text-sm sm:text-base font-semibold text-slate-800 flex items-center gap-1.5 tracking-tight">
              <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>Quick Actions</span>
            </h3>

            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
              {/* View Cart */}
              <Link
                href="/account/cart"
                className="group flex flex-col items-center justify-center p-1.5 rounded-2xl hover:bg-blue-50/40 transition-colors"
              >
                <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-blue-50 text-[#2563EB] group-hover:scale-105 active:scale-95 flex items-center justify-center transition-all shadow-2xs">
                  <ShoppingCart className="w-4.5 h-4.5" />
                  {cart && cart.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-[#2563EB] text-white text-[9px] font-bold rounded-full flex items-center justify-center shadow-xs">
                      {cart.reduce((sum, i) => sum + i.quantity, 0)}
                    </span>
                  )}
                </div>
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-600 mt-1.5 block leading-tight">
                  View Cart
                </span>
              </Link>

              {/* My Wishlist */}
              <Link
                href="/account/wishlist"
                className="group flex flex-col items-center justify-center p-1.5 rounded-2xl hover:bg-blue-50/40 transition-colors"
              >
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-blue-50 text-[#2563EB] group-hover:scale-105 active:scale-95 flex items-center justify-center transition-all shadow-2xs">
                  <Heart className="w-4.5 h-4.5" />
                </div>
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-600 mt-1.5 block leading-tight">
                  My Wishlist
                </span>
              </Link>

              {/* Contact Support */}
              <Link
                href="/account/support"
                className="group flex flex-col items-center justify-center p-1.5 rounded-2xl hover:bg-blue-50/40 transition-colors"
              >
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-blue-50 text-[#2563EB] group-hover:scale-105 active:scale-95 flex items-center justify-center transition-all shadow-2xs">
                  <Headphones className="w-4.5 h-4.5" />
                </div>
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-600 mt-1.5 block leading-tight">
                  Contact Support
                </span>
              </Link>
            </div>
          </div>

          {/* Card B: Need Help? */}
          <div className="bg-gradient-to-br from-[#EBF3FE] to-[#F1F6FE] rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-blue-100/60 shadow-xs relative overflow-hidden flex items-center gap-3">
            <div className="relative w-14 h-14 sm:w-16 sm:h-16 shrink-0">
              <Image
                src="/images/account/need_help_headphones.png"
                alt="Headphones"
                fill
                className="object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm sm:text-base font-semibold text-slate-800 tracking-tight">
                Need Help?
              </h4>
              <p className="text-[11px] text-slate-500 font-normal mt-0.5 leading-snug">
                Our support team is here to help you 24/7.
              </p>
              <Link
                href="/account/support"
                className="mt-2.5 inline-flex items-center gap-1 bg-[#0A1128] hover:bg-slate-800 text-white text-xs font-medium px-3 py-1.5 rounded-xl transition-all shadow-xs"
              >
                <span>Raise a Ticket</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 4. MOBILE-ONLY NAVIGATION LINKS FOR TOUCH USERS          */}
      {/* ======================================================== */}
      <div className="lg:hidden space-y-4 pt-2">
        {mobileMenuSections.map((section) => (
          <div key={section.title} className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-1 block">
              {section.title}
            </span>
            <div className="bg-white rounded-2xl border border-slate-200/90 divide-y divide-slate-100 shadow-xs overflow-hidden">
              {section.items.map((item) => {
                const Icon = item.icon;
                const content = (
                  <div className="flex items-center justify-between p-3 hover:bg-slate-50 active:bg-blue-50/50 transition-colors group cursor-pointer">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors shadow-2xs">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            item.iconColor || "text-slate-600"
                          }`}
                        />
                      </div>
                      <span className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-[#2563EB] transition-colors truncate">
                        {item.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span
                          className={`text-[10.5px] px-2.5 py-0.5 rounded-full border ${
                            item.badgeColor ||
                            "bg-slate-100 text-slate-700 border-slate-200/80 font-bold"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                );

                return item.isExternal ? (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    {content}
                  </a>
                ) : (
                  <Link key={item.label} href={item.href} className="block">
                    {content}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {/* Mobile Logout Button */}
        {isLoggedIn && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden pt-1">
            <button
              type="button"
              onClick={() => {
                logoutUser();
                router.push("/login");
              }}
              className="w-full flex items-center justify-between p-3 hover:bg-rose-50/70 active:bg-rose-100 transition-colors text-left cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0">
                  <LogOut className="w-4 h-4 text-rose-500 shrink-0" />
                </div>
                <span className="text-xs sm:text-sm font-bold text-rose-600">
                  Logout Account
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-rose-300 group-hover:text-rose-500 transition-transform" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
