import { db, isDatabaseAvailable } from "@/lib/db";
import { WalkInDirectoryView } from "@/components/walk-in/WalkInDirectoryView";
import type { PublicStoreRecord } from "@/app/api/stores/route";

export const dynamic = "force-dynamic";

async function loadPublicStores(): Promise<PublicStoreRecord[]> {
  if (!isDatabaseAvailable()) return [];

  try {
    return await db.store.findMany({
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
        imageUrl: true,
        mapUrl: true,
        status: true,
      },
      orderBy: [{ isCentralHub: "desc" }, { code: "asc" }],
    });
  } catch (err) {
    console.warn("Retrying /walk-in store query without optional display fields (restart dev server to reload Prisma client):", err);
    try {
      const baseStores = await db.store.findMany({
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
      return baseStores.map((s) => ({ ...s, imageUrl: null, mapUrl: null }));
    } catch (innerErr) {
      console.error("Failed to load live stores for /walk-in:", innerErr);
      return [];
    }
  }
}

export default async function WalkInGatewayPage() {
  const stores = await loadPublicStores();
  return <WalkInDirectoryView stores={stores} />;
}
