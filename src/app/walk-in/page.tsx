import { db, isDatabaseAvailable } from "@/lib/db";
import { INITIAL_STORES } from "@/data/storeConfig";
import { WalkInDirectoryView } from "@/components/walk-in/WalkInDirectoryView";
import type { PublicStoreRecord } from "@/app/api/stores/route";

export const dynamic = "force-dynamic";

async function loadPublicStores(): Promise<PublicStoreRecord[]> {
  if (isDatabaseAvailable()) {
    try {
      const stores = await db.store.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          type: true,
          isCentralHub: true,
          address: true,
          city: true,
          state: true,
          pincode: true,
          contactPhone: true,
          contactEmail: true,
          operatingHours: true,
          status: true,
        },
        orderBy: [{ isCentralHub: "desc" }, { code: "asc" }],
      });
      if (stores.length > 0) return stores;
    } catch (err) {
      console.error("Failed to load live stores for /walk-in:", err);
    }
  }

  return INITIAL_STORES.map((s) => ({
    id: s.code.toLowerCase(),
    code: s.code,
    name: s.name,
    type: s.type,
    isCentralHub: s.isCentralHub,
    address: s.address,
    city: s.city,
    state: s.state,
    pincode: s.pincode,
    contactPhone: s.contactPhone,
    contactEmail: s.contactEmail,
    operatingHours: s.operatingHours,
    status: s.status,
  }));
}

export default async function WalkInGatewayPage() {
  const stores = await loadPublicStores();
  return <WalkInDirectoryView stores={stores} />;
}
