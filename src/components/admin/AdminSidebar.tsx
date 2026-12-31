"use client";

import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ConfirmLogoutModal } from "@/components/ui/ConfirmLogoutModal";
import {
  LayoutDashboard,
  Boxes,
  Package,
  Tag,
  Building2,
  SlidersHorizontal,
  ArrowLeftRight,
  ShoppingBag,
  Truck,
  PackageCheck,
  Tablet,
  Lock,
  Award,
  BarChart3,
  Users,
  Award as AwardIcon,
  Megaphone,
  UserCog,
  Settings,
  History,
  ChevronDown,
  X,
  XCircle,
  Wrench,
  BadgePercent,
  Handshake,
  MessageCircle,
  BookOpen,
  FolderKanban,
  Quote,
  LayoutTemplate,
  LayoutGrid,
  Phone,
  Image as ImageIcon,
  CreditCard,
  Search,
  Briefcase,
  Star,
  LogOut,
  Headphones,
  PanelLeftClose,
  PanelLeftOpen,
  ExternalLink,
  TrendingUp,
  ShieldAlert,
  ScanBarcode,
} from "lucide-react";
import { PrayogLogo } from "@/components/PrayogLogo";

interface AdminSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: "Sales & Orders",
    items: [
      {
        label: "Order Management",
        href: "/admin/orders",
        icon: ShoppingBag,
        badge: "LIVE",
      },
      {
        label: "Walk-in POS Desk",
        href: "/admin/pos",
        icon: Tablet,
      },
      {
        label: "Discount Approvals",
        href: "/admin/approvals",
        icon: BadgePercent,
        badge: "ADMIN",
      },
      {
        label: "Cancellation Desk",
        href: "/admin/cancellations",
        icon: XCircle,
      },
      {
        label: "Refund Management",
        href: "/admin/cancellations?tab=refunds",
        icon: History,
      },
      {
        label: "Shipping & Logistics",
        href: "/admin/logistics",
        icon: PackageCheck,
      },
    ],
  },
  {
    group: "B2B & Enquiries",
    items: [
      {
        label: "B2B Enquiries & Quotes",
        href: "/admin/quotations",
        icon: Quote,
        badge: "B2B",
      },
      {
        label: "Stock Freeze Requests",
        href: "/admin/stock-freeze",
        icon: Lock,
        badge: "ADMIN",
      },
      {
        label: "B2B Relationships",
        href: "/admin/relationships",
        icon: Handshake,
      },
      {
        label: "Lab Setup Enquiry",
        href: "/admin/services",
        icon: Wrench,
        badge: "NEW",
      },
      {
        label: "Support Desk",
        href: "/admin/support",
        icon: Headphones,
      },
    ],
  },
  {
    group: "Catalog & Inventory",
    items: [
      {
        label: "Products Catalog",
        href: "/admin/products",
        icon: Package,
      },
      {
        label: "Barcode Generator",
        href: "/admin/barcodes",
        icon: ScanBarcode,
      },
      {
        label: "Categories Master",
        href: "/admin/categories",
        icon: Tag,
      },
      {
        label: "Multi-Location Stock",
        href: "/admin/inventory",
        icon: Boxes,
      },
      {
        label: "Inter-Store Transfers",
        href: "/admin/inventory?tab=transfers",
        icon: ArrowLeftRight,
      },
      {
        label: "Stock Adjustment",
        href: "/admin/bulk-edit",
        icon: SlidersHorizontal,
      },
      {
        label: "Purchases & Suppliers",
        href: "/admin/purchases",
        icon: Truck,
      },
      {
        label: "Physical Store Branches",
        href: "/admin/stores",
        icon: Building2,
      },
    ],
  },
  {
    group: "Customers & Marketing",
    items: [
      {
        label: "Customer CRM",
        href: "/admin/customers",
        icon: Users,
      },
      {
        label: "Offers & Coupons",
        href: "/admin/offers",
        icon: BadgePercent,
      },
      {
        label: "Rewards & Loyalty",
        href: "/admin/rewards",
        icon: Award,
      },
      {
        label: "Reviews & Ratings",
        href: "/admin/reviews",
        icon: Star,
        badge: "NEW",
      },
      {
        label: "WhatsApp Automation",
        href: "/admin/whatsapp",
        icon: MessageCircle,
      },
    ],
  },
  {
    group: "Storefront & Content",
    items: [
      {
        label: "Hero Banners",
        href: "/admin/banners",
        icon: ImageIcon,
        badge: "LIVE",
      },
      {
        label: "Category Showcase",
        href: "/admin/category-showcase",
        icon: LayoutGrid,
      },
      {
        label: "Announcements & CMS",
        href: "/admin/cms",
        icon: Megaphone,
      },
      {
        label: "Media Library",
        href: "/admin/media",
        icon: FolderKanban,
      },
      {
        label: "About Showcase",
        href: "/admin/about-showcase",
        icon: LayoutTemplate,
      },
      {
        label: "Contact Page",
        href: "/admin/contact",
        icon: Phone,
      },
      {
        label: "Service Pages",
        href: "/admin/services/content",
        icon: Wrench,
      },
      {
        label: "Learning Hub",
        href: "/admin/learning",
        icon: BookOpen,
      },
    ],
  },
  {
    group: "Finance & Reports",
    items: [
      {
        label: "Payment Management",
        href: "/admin/payments",
        icon: CreditCard,
      },
      {
        label: "Order Profit & Margins",
        href: "/admin/profit",
        icon: Lock,
      },
      {
        label: "Business Reports",
        href: "/admin/reports",
        icon: BarChart3,
      },
      {
        label: "Most Selling Products",
        href: "/admin/top-products",
        icon: TrendingUp,
      },
      {
        label: "Executive Incentives",
        href: "/admin/incentives",
        icon: AwardIcon,
        badge: "ADMIN",
      },
    ],
  },
  {
    group: "Team & Settings",
    items: [
      {
        label: "Users & Roles",
        href: "/admin/staff",
        icon: UserCog,
      },
      {
        label: "System & Audit Logs",
        href: "/admin/audit",
        icon: ShieldAlert,
        badge: "ADMIN",
      },
      {
        label: "Careers & Jobs",
        href: "/admin/careers",
        icon: Briefcase,
      },
      {
        label: "Settings",
        href: "/admin/settings",
        icon: Settings,
      },
    ],
  },
];

const STORAGE_KEY_COLLAPSED = "prayog_admin_sidebar_collapsed";
const STORAGE_KEY_GROUPS = "prayog_admin_sidebar_open_groups";
const SIDEBAR_STORE_EVENT = "prayog-admin-sidebar-store";

function subscribeSidebarStore(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(SIDEBAR_STORE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SIDEBAR_STORE_EVENT, callback);
  };
}

function getCollapsedSnapshot(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_COLLAPSED) === "true";
  } catch {
    return false;
  }
}

function getOpenGroupsSnapshot(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_GROUPS) ?? "";
  } catch {
    return "";
  }
}

function isRouteActive(
  href: string,
  pathname: string | null,
  currentTab: string | null
): boolean {
  if (!pathname) return false;
  if (href.includes("?")) {
    const [basePath, queryString] = href.split("?");
    const itemParams = new URLSearchParams(queryString);
    const itemTab = itemParams.get("tab");
    return pathname === basePath && currentTab === itemTab;
  }
  if (href === "/admin/cancellations") {
    return pathname === "/admin/cancellations" && currentTab !== "refunds";
  }
  if (href === "/admin/inventory") {
    return pathname === "/admin/inventory" && currentTab !== "transfers";
  }
  if (href === "/admin/dashboard" || href === "/admin") {
    return pathname === "/admin/dashboard" || pathname === "/admin";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function renderBadge(badge: string, isActive: boolean) {
  if (badge === "LIVE") {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
          isActive
            ? "bg-white/20 text-white"
            : "bg-emerald-500/15 text-emerald-300 border border-emerald-400/20"
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            isActive ? "bg-white" : "bg-emerald-400 animate-pulse"
          }`}
        />
        LIVE
      </span>
    );
  }

  return (
    <span
      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md uppercase tracking-wider ${
        isActive
          ? "bg-white/20 text-white"
          : "bg-white/[0.07] text-slate-300 border border-white/10"
      }`}
    >
      {badge}
    </span>
  );
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentTab = searchParams?.get("tab") ?? null;

  const [filterQuery, setFilterQuery] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [pendingFreezeCount, setPendingFreezeCount] = useState<number>(0);

  useEffect(() => {
    let ignore = false;
    fetch("/api/stock-freeze/summary", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ignore && json?.success && typeof json.data?.pendingCount === "number") {
          setPendingFreezeCount(json.data.pendingCount);
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [pathname]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const collapsed = useSyncExternalStore(
    subscribeSidebarStore,
    getCollapsedSnapshot,
    () => false
  );

  const openGroupsJson = useSyncExternalStore(
    subscribeSidebarStore,
    getOpenGroupsSnapshot,
    () => ""
  );

  const activeGroupName = useMemo(() => {
    for (const grp of NAV_GROUPS) {
      if (grp.items.some((item) => isRouteActive(item.href, pathname, currentTab))) {
        return grp.group;
      }
    }
    return "Sales & Orders";
  }, [pathname, currentTab]);

  const openGroups = useMemo<Record<string, boolean>>(() => {
    const base: Record<string, boolean> = {
      "Sales & Orders": true,
      "Catalog & Inventory": true,
      [activeGroupName]: true,
    };
    if (!openGroupsJson) return base;
    try {
      const parsed = JSON.parse(openGroupsJson) as Record<string, boolean>;
      return { ...base, ...parsed };
    } catch {
      return base;
    }
  }, [openGroupsJson, activeGroupName]);

  // Keyboard shortcut: "/" to focus sidebar search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        !(document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        e.preventDefault();
        if (collapsed) {
          try {
            localStorage.setItem(STORAGE_KEY_COLLAPSED, "false");
            window.dispatchEvent(new Event(SIDEBAR_STORE_EVENT));
          } catch {
            // Ignore
          }
        }
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [collapsed]);

  const toggleCollapsed = useCallback(() => {
    try {
      const next = !getCollapsedSnapshot();
      localStorage.setItem(STORAGE_KEY_COLLAPSED, String(next));
      window.dispatchEvent(new Event(SIDEBAR_STORE_EVENT));
    } catch {
      // Ignore
    }
  }, []);

  const toggleGroup = useCallback(
    (groupName: string) => {
      try {
        const next = { ...openGroups, [groupName]: !openGroups[groupName] };
        localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(next));
        window.dispatchEvent(new Event(SIDEBAR_STORE_EVENT));
      } catch {
        // Ignore
      }
    },
    [openGroups]
  );

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } catch {
      // Ignore
    }
    onCloseMobile?.();
    router.push("/admin/login");
  };

  // Quick filter across all nav items
  const filteredGroups = useMemo(() => {
    if (!filterQuery.trim()) return NAV_GROUPS;
    const q = filterQuery.toLowerCase().trim();
    return NAV_GROUPS.map((grp) => ({
      ...grp,
      items: grp.items.filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.href.toLowerCase().includes(q) ||
          grp.group.toLowerCase().includes(q)
      ),
    })).filter((grp) => grp.items.length > 0);
  }, [filterQuery]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setFilterQuery("");
      searchInputRef.current?.blur();
    } else if (e.key === "Enter" && filteredGroups.length > 0) {
      const firstMatch = filteredGroups[0]?.items[0];
      if (firstMatch) {
        router.push(firstMatch.href);
        onCloseMobile?.();
      }
    }
  };

  const isDashboardActive =
    pathname === "/admin/dashboard" || pathname === "/admin";

  const renderSidebarContent = (isCollapsedDesktop: boolean) => (
    <div
      className={`flex flex-col h-full bg-[#0B1F4B] text-slate-200 select-none border-r border-white/10 overflow-hidden transition-[width] duration-200 ${
        isCollapsedDesktop ? "w-[72px]" : "w-[272px]"
      }`}
    >
      {/* Header Brand + Collapse Control */}
      <div
        className={`h-16 border-b border-white/10 flex items-center shrink-0 ${
          isCollapsedDesktop ? "justify-center px-2" : "justify-between px-4"
        }`}
      >
        {!isCollapsedDesktop && (
          <div className="flex flex-col gap-0.5 min-w-0">
            <Link
              href="/admin/dashboard"
              onClick={onCloseMobile}
              className="focus:outline-none"
            >
              <PrayogLogo size="sm" dark={true} />
            </Link>
            <span className="text-[11px] text-[#38BDF8] font-bold uppercase tracking-[0.12em] leading-tight pl-0.5">
              Admin Operations
            </span>
          </div>
        )}

        {mobileOpen ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleCollapsed}
            title={isCollapsedDesktop ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={isCollapsedDesktop ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isCollapsedDesktop ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Quick Search */}
      <div className="px-3 pt-3 pb-1.5 shrink-0">
        {isCollapsedDesktop ? (
          <button
            type="button"
            onClick={() => {
              toggleCollapsed();
              setTimeout(() => searchInputRef.current?.focus(), 60);
            }}
            title="Search navigation (/)"
            className="w-full flex items-center justify-center py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        ) : (
          <div className="relative flex items-center bg-[#102960] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 focus-within:border-[#0084FF] focus-within:ring-1 focus-within:ring-[#0084FF]/40 transition-all">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Jump to page..."
              className="w-full bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
            />
            {filterQuery ? (
              <button
                type="button"
                onClick={() => setFilterQuery("")}
                aria-label="Clear search"
                className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <kbd className="text-[10px] font-mono text-slate-400 bg-white/[0.06] border border-white/10 rounded px-1.5 py-0.2">
                /
              </kbd>
            )}
          </div>
        )}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto [scrollbar-gutter:stable] px-3 py-2.5 space-y-2.5 text-sm [scrollbar-width:thin] [scrollbar-color:#1E3A7A_transparent]">
        {/* Overview Dashboard */}
        {!filterQuery && (
          <div className="pb-2.5 border-b border-white/10">
            <Link
              href="/admin/dashboard"
              onClick={onCloseMobile}
              title={isCollapsedDesktop ? "Overview Dashboard" : undefined}
              className={`group flex items-center ${
                isCollapsedDesktop ? "justify-center px-2" : "justify-between px-3"
              } py-2.5 rounded-lg transition-colors duration-150 ${
                isDashboardActive
                  ? "bg-[#0084FF] text-white shadow-sm shadow-[#0084FF]/30 font-semibold"
                  : "text-slate-200 hover:text-white hover:bg-white/[0.07] font-medium"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <LayoutDashboard
                  className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                    isDashboardActive
                      ? "text-white"
                      : "text-slate-400 group-hover:text-[#38BDF8]"
                  }`}
                />
                {!isCollapsedDesktop && (
                  <span className="truncate">Overview Dashboard</span>
                )}
              </div>
            </Link>
          </div>
        )}

        {/* Empty Search State */}
        {filterQuery.trim() && filteredGroups.length === 0 && !isCollapsedDesktop && (
          <div className="px-3 py-8 text-center space-y-2">
            <p className="text-xs text-slate-400">
              No pages matching &ldquo;{filterQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              className="text-[11px] font-semibold text-[#38BDF8] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}

        {/* Collapsible Section Groups */}
        {filteredGroups.map((grp) => {
          const isSearching = Boolean(filterQuery.trim());
          const isGroupOpen = isSearching || Boolean(openGroups[grp.group]);
          const hasActiveItem = grp.items.some((item) =>
            isRouteActive(item.href, pathname, currentTab)
          );

          if (isCollapsedDesktop) {
            return (
              <div
                key={grp.group}
                className="space-y-1 pt-1.5 first:pt-0 border-t border-white/[0.06] first:border-t-0"
              >
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = isRouteActive(item.href, pathname, currentTab);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onCloseMobile}
                      title={`${grp.group}: ${item.label}`}
                      className={`group flex items-center justify-center p-2 rounded-lg transition-colors duration-150 ${
                        isActive
                          ? "bg-[#0084FF] text-white shadow-sm shadow-[#0084FF]/30"
                          : "text-slate-400 hover:text-white hover:bg-white/[0.07]"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                    </Link>
                  );
                })}
              </div>
            );
          }

          return (
            <div key={grp.group} className="space-y-0.5">
              {/* Accordion Group Header */}
              <button
                type="button"
                onClick={() => toggleGroup(grp.group)}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-md text-left hover:bg-white/[0.04] transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 group-hover:text-slate-200 transition-transform duration-150 shrink-0 ${
                      isGroupOpen ? "rotate-0" : "-rotate-90"
                    }`}
                  />
                  <span
                    className={`text-[11px] font-bold uppercase tracking-[0.08em] truncate ${
                      hasActiveItem
                        ? "text-[#38BDF8]"
                        : "text-slate-300/90 group-hover:text-white"
                    }`}
                  >
                    {grp.group}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium tabular-nums pl-2">
                  {grp.items.length}
                </span>
              </button>

              {/* Group Items */}
              {isGroupOpen && (
                <div className="space-y-0.5 pl-1">
                  {grp.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = isRouteActive(
                      item.href,
                      pathname,
                      currentTab
                    );

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onCloseMobile}
                        className={`group flex items-center justify-between px-3 py-2.5 rounded-lg text-[13.5px] leading-snug transition-colors duration-150 ${
                          isActive
                            ? "bg-[#0084FF] text-white shadow-sm shadow-[#0084FF]/30 font-semibold"
                            : "text-slate-200/90 hover:text-white hover:bg-white/[0.07] font-medium"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                              isActive
                                ? "text-white"
                                : "text-slate-400 group-hover:text-[#38BDF8]"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </div>

                        {item.href === "/admin/stock-freeze" && pendingFreezeCount > 0 ? (
                          <div className="shrink-0 pl-1.5">
                            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950 tabular-nums">
                              {pendingFreezeCount}
                            </span>
                          </div>
                        ) : item.badge && (
                          <div className="shrink-0 pl-1.5">
                            {renderBadge(item.badge, isActive)}
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Actions */}
      <div className="p-3 border-t border-white/10 shrink-0 space-y-2">
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          title={isCollapsedDesktop ? "View Storefront" : undefined}
          className={`w-full flex items-center ${
            isCollapsedDesktop ? "justify-center px-2" : "justify-between px-3"
          } py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors`}
        >
          <div className="flex items-center gap-2.5">
            <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
            {!isCollapsedDesktop && <span>View Storefront</span>}
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          disabled={loggingOut}
          title={isCollapsedDesktop ? "Log Out" : undefined}
          className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-rose-300 hover:text-rose-200 text-sm font-semibold transition-all cursor-pointer disabled:opacity-60`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!isCollapsedDesktop && (
            <span>{loggingOut ? "Signing out..." : "Log Out"}</span>
          )}
        </button>

        <ConfirmLogoutModal
          open={showLogoutConfirm}
          loading={loggingOut}
          title="Log Out of Admin Portal?"
          description="You will be signed out of the Prayog Operations Portal and need to log in again to continue."
          onCancel={() => setShowLogoutConfirm(false)}
          onConfirm={() => void handleLogout()}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Fixed Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-screen z-40 bg-[#0B1F4B] transition-[width] duration-200 ${
          collapsed ? "w-[72px]" : "w-[272px]"
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">
            {renderSidebarContent(false)}
          </div>
        </div>
      )}
    </>
  );
};
