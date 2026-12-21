"use client";

import AdminIncentivesPage from "@/app/admin/incentives/page";

/**
 * Store Manager Incentives & Profit View.
 * Reuses the unified database-backed Incentives & Payouts interface,
 * automatically scoped on the backend (/api/admin/incentives) to the
 * authenticated Store Manager's branch.
 */
export default function StoreIncentivesPage() {
  return <AdminIncentivesPage />;
}
