import { redirect } from "next/navigation";
import { getAuthenticatedStaff } from "@/lib/staffAuth";

export const dynamic = "force-dynamic";

/**
 * Legacy /staff/incentives route retired.
 * Redirects each role to its proper portal:
 * - SUPER_ADMIN / REGIONAL_MANAGER -> /admin/incentives
 * - STORE_MANAGER -> /store/incentives
 * - Salesman / Kiosk / Cashier -> /walk-in/{storeCode}
 * - Unauthenticated -> /staff/login
 */
export default async function StaffIncentivesRedirectPage() {
  const staff = await getAuthenticatedStaff();

  if (!staff) {
    redirect("/staff/login");
  }

  if (staff.role === "SUPER_ADMIN" || staff.role === "REGIONAL_MANAGER") {
    redirect("/admin/incentives");
  }

  if (staff.role === "STORE_MANAGER") {
    redirect("/store/incentives");
  }

  const storeCode = String(staff.storeCode || "patna").toLowerCase();
  redirect(`/walk-in/${storeCode}`);
}
