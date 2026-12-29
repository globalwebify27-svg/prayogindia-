import { NextRequest, NextResponse } from "next/server";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { resolveStoreRecord } from "@/lib/inventoryEngine";
import { WalkInSession } from "@/data/storeConfig";

export const dynamic = "force-dynamic";

declare global {
  var _PRAYOG_SERVER_SESSIONS: Record<string, WalkInSession[]> | undefined;
}

function getSessionsStore(): Record<string, WalkInSession[]> {
  if (!globalThis._PRAYOG_SERVER_SESSIONS) {
    globalThis._PRAYOG_SERVER_SESSIONS = {};
  }
  return globalThis._PRAYOG_SERVER_SESSIONS;
}

/**
 * GET /api/pos/sessions
 * Returns active kiosk checkout queue tickets scoped to an authorized store.
 */
export async function GET(req: NextRequest) {
  const staff = await getStaffOrAdminSession();
  if (!staff) {
    return NextResponse.json(
      { success: false, error: "Authentication required" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(req.url);
  const requestedStore = (
    searchParams.get("storeId") ||
    staff.storeCode ||
    ""
  ).trim();

  if (!requestedStore) {
    return NextResponse.json(
      { success: false, error: "storeId query parameter required" },
      { status: 400 },
    );
  }

  const storeRecord = await resolveStoreRecord(requestedStore);
  if (!storeRecord) {
    return NextResponse.json(
      { success: false, error: `Store '${requestedStore}' not found` },
      { status: 404 },
    );
  }

  if (!hasStoreAccess(staff, storeRecord.code)) {
    return NextResponse.json(
      { success: false, error: "Forbidden: cross-store session access denied" },
      { status: 403 },
    );
  }

  const storeKey = storeRecord.code.toLowerCase();
  const db = getSessionsStore();
  const sessions = [...(db[storeKey] || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return NextResponse.json({
    success: true,
    store: storeRecord.code,
    sessions,
    total: sessions.length,
  });
}

/**
 * POST /api/pos/sessions
 * Registers a walk-in kiosk session ticket for the authenticated staff member's store.
 */
export async function POST(req: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    if (
      !hasRequiredRole(
        staff,
        "SUPER_ADMIN",
        "REGIONAL_MANAGER",
        "STORE_MANAGER",
        "SALES_EXECUTIVE",
        "POS_CASHIER",
        "KIOSK_USER",
      )
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { session } = body || {};

    if (!session || !session.id) {
      return NextResponse.json(
        { success: false, error: "Invalid session payload" },
        { status: 400 },
      );
    }

    const requestedStore = String(
      session.storeCode || session.storeId || staff.storeCode || "",
    ).trim();

    const storeRecord = await resolveStoreRecord(requestedStore);
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, error: "Store not found" },
        { status: 404 },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: cannot post session to another store" },
        { status: 403 },
      );
    }

    const storeKey = storeRecord.code.toLowerCase();
    const db = getSessionsStore();
    if (!db[storeKey]) {
      db[storeKey] = [];
    }

    const normalizedSession: WalkInSession = {
      ...session,
      storeId: storeKey as WalkInSession["storeId"],
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = db[storeKey].findIndex((s) => s.id === session.id);
    if (existingIdx >= 0) {
      db[storeKey][existingIdx] = normalizedSession;
    } else {
      db[storeKey].unshift(normalizedSession);
    }

    if (db[storeKey].length > 50) {
      db[storeKey] = db[storeKey].slice(0, 50);
    }

    return NextResponse.json({
      success: true,
      session: normalizedSession,
      message: `Session ${normalizedSession.id} saved for ${storeRecord.code}`,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: (error instanceof Error ? error.message : String(error)) || "Failed to save session" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/pos/sessions
 * Updates a walk-in kiosk session ticket strictly inside an authorized store.
 */
export async function PATCH(req: NextRequest) {
  try {
    const staff = await getStaffOrAdminSession();
    if (!staff) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 },
      );
    }

    const body = await req.json();
    const { storeId, sessionId, updates } = body || {};

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: "sessionId is required" },
        { status: 400 },
      );
    }

    const storeRecord = await resolveStoreRecord(
      String(storeId || staff.storeCode || ""),
    );
    if (!storeRecord) {
      return NextResponse.json(
        { success: false, error: "Store not found" },
        { status: 404 },
      );
    }

    if (!hasStoreAccess(staff, storeRecord.code)) {
      return NextResponse.json(
        { success: false, error: "Forbidden: cross-store session update denied" },
        { status: 403 },
      );
    }

    const storeKey = storeRecord.code.toLowerCase();
    const db = getSessionsStore();
    const list = db[storeKey] || [];
    const idx = list.findIndex((s) => s.id === sessionId);

    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Session not found" },
        { status: 404 },
      );
    }

    list[idx] = {
      ...list[idx],
      ...(updates || {}),
      updatedAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      session: list[idx],
      message: `Session ${sessionId} updated`,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: (error instanceof Error ? error.message : String(error)) || "Failed to update session" },
      { status: 500 },
    );
  }
}
