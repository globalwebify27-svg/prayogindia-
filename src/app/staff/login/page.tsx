import { redirect } from "next/navigation";

/**
 * Duplicate /staff/login retired.
 * All staff (Admin, Store Manager, Salesman, Kiosk) sign in at /login-staff.
 */
export default function StaffLoginRedirectPage() {
  redirect("/login-staff");
}
