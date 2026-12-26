import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { INITIAL_STORES } from "@/data/storeConfig";
import { getSecurityHeaders } from "@/lib/security";

export const dynamic = "force-dynamic";

export interface PublicStoreRecord {
  id: string;
  code: string;
  name: string;
  type: string;
  isCentralHub: boolean;
  address: string;
  city: string;
  state: string;
  pincode: string;
  contactPhone: string;
  contactEmail: string;
  operatingHours: string;
  status: string;
}

export async function GET() {
  const headers = getSecurityHeaders();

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

      return NextResponse.json(
        { success: true, data: stores, source: "database" },
        { headers },
      );
    } catch (err) {
      console.error("GET /api/stores error:", err);
    }
  }

  const fallback: PublicStoreRecord[] = INITIAL_STORES.map((s) => ({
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

  return NextResponse.json(
    { success: true, data: fallback, source: "fallback" },
    { headers },
  );
}
