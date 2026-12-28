import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/jwt";
import type {
  StaffSessionUser,
  AdminSessionUser,
  AuthSessionUser,
} from "@/lib/authConstants";
import {
  AUTH_COOKIE_NAME,
  AUTH_STAFF_COOKIE_NAME,
  AUTH_ADMIN_COOKIE_NAME,
} from "@/lib/authConstants";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isAccountRoute =
    (pathname === "/account" || pathname.startsWith("/account/")) &&
    pathname !== "/account/wishlist";
  const isStoreRoute =
    pathname === "/store" ||
    pathname.startsWith("/store/") ||
    pathname === "/storemanager" ||
    pathname.startsWith("/storemanager/");
  const isKioskRoute = pathname === "/kiosk" || pathname.startsWith("/kiosk/");
  const isAdminRoute =
    (pathname === "/admin" || pathname.startsWith("/admin/")) && pathname !== "/admin/login";

  // Helper to create redirect response with no-cache headers
  const redirectWithNoCache = (destination: string) => {
    const url = new URL(destination, request.url);
    url.searchParams.set("redirect", pathname);
    const res = NextResponse.redirect(url);
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.headers.set("Pragma", "no-cache");
    res.headers.set("Expires", "0");
    return res;
  };

  // 1. Guard /account and /account/* routes (Customer authentication required)
  if (isAccountRoute) {
    const customerCookie = request.cookies.get(AUTH_COOKIE_NAME);
    const customerUser = customerCookie?.value
      ? await verifySessionToken<AuthSessionUser>(customerCookie.value)
      : null;
    if (!customerUser) {
      return redirectWithNoCache("/login");
    }
  }

  // 2. Guard /store, /store/* and /storemanager/* routes
  //    - /store/pos is accessible to POS_CASHIER, KIOSK_USER, STORE_MANAGER, REGIONAL_MANAGER, SUPER_ADMIN
  //    - Management routes (/store/dashboard, /store/staff, /store/reports, /store/inventory, etc.) allow ONLY STORE_MANAGER, REGIONAL_MANAGER, SUPER_ADMIN
  if (isStoreRoute) {
    const staffCookie = request.cookies.get(AUTH_STAFF_COOKIE_NAME);
    const staffUser = staffCookie?.value
      ? await verifySessionToken<StaffSessionUser>(staffCookie.value)
      : null;
    if (!staffUser) {
      return redirectWithNoCache("/login-staff");
    }

    const isPosRoute = pathname === "/store/pos" || pathname.startsWith("/store/pos/");
    const managerRoles = ["STORE_MANAGER", "REGIONAL_MANAGER", "SUPER_ADMIN"];
    const posRoles = [...managerRoles, "POS_CASHIER", "KIOSK_USER"];

    if (isPosRoute) {
      if (!posRoles.includes(staffUser.role)) {
        return redirectWithNoCache("/login-staff");
      }
    } else if (!managerRoles.includes(staffUser.role)) {
      const storeSlug = staffUser.storeCode?.toLowerCase() || "ranchi";
      return NextResponse.redirect(new URL(`/walk-in/${storeSlug}`, request.url));
    }
  }

  // 3. Guard /kiosk/* routes (Only KIOSK_USER, POS_CASHIER, STORE_MANAGER, SUPER_ADMIN)
  if (isKioskRoute) {
    const staffCookie = request.cookies.get(AUTH_STAFF_COOKIE_NAME);
    const staffUser = staffCookie?.value
      ? await verifySessionToken<StaffSessionUser>(staffCookie.value)
      : null;
    if (
      !staffUser ||
      !["KIOSK_USER", "POS_CASHIER", "STORE_MANAGER", "SUPER_ADMIN"].includes(staffUser.role)
    ) {
      return redirectWithNoCache("/login-staff");
    }
  }

  // 4. Guard /admin and /admin/* routes (except /admin/login)
  if (isAdminRoute) {
    const staffCookie = request.cookies.get(AUTH_STAFF_COOKIE_NAME);
    const adminCookie = request.cookies.get(AUTH_ADMIN_COOKIE_NAME);
    const [staffUser, adminUser] = await Promise.all([
      staffCookie?.value ? verifySessionToken<StaffSessionUser>(staffCookie.value) : null,
      adminCookie?.value ? verifySessionToken<AdminSessionUser>(adminCookie.value) : null,
    ]);

    const isSuperAdmin = staffUser?.role === "SUPER_ADMIN";
    const isAdmin = adminUser?.role === "ADMIN";

    if (!isSuperAdmin && !isAdmin) {
      return redirectWithNoCache("/admin/login");
    }
  }

  const response = NextResponse.next();

  // Attach anti-caching headers on all protected areas so browser back button after logout cannot render stale data
  if (
    isAccountRoute ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    isStoreRoute ||
    isKioskRoute
  ) {
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
  }

  return response;
}

export const config = {
  matcher: [
    "/account",
    "/account/:path*",
    "/admin",
    "/admin/:path*",
    "/store",
    "/store/:path*",
    "/storemanager",
    "/storemanager/:path*",
    "/kiosk",
    "/kiosk/:path*",
  ],
};
