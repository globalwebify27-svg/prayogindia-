import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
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
  imageUrl?: string | null;
  mapUrl?: string | null;
  status: string;
}

export async function GET() {
  const headers = getSecurityHeaders();

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: true, data: [], source: "database" },
      { headers },
    );
  }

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
        imageUrl: true,
        mapUrl: true,
        status: true,
      },
      orderBy: [{ isCentralHub: "desc" }, { code: "asc" }],
    });

    return NextResponse.json(
      { success: true, data: stores, source: "database" },
      { headers },
    );
  } catch (err) {
    console.warn("GET /api/stores retrying without optional display fields:", err);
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
      return NextResponse.json(
        {
          success: true,
          data: baseStores.map((s) => ({ ...s, imageUrl: null, mapUrl: null })),
          source: "database",
        },
        { headers },
      );
    } catch (innerErr) {
      console.error("GET /api/stores error:", innerErr);
      return NextResponse.json(
        { success: false, data: [], error: "Failed to load stores." },
        { status: 500, headers },
      );
    }
  }
}
