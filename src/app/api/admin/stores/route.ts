import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { hasRequiredRole } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { INITIAL_STORES } from "@/data/storeConfig";
import { getSecurityHeaders } from "@/lib/security";
import { normalizeEmail } from "@/lib/authUtils";
import {
  createStaffActionToken,
  generateInvitedPasswordPlaceholder,
  getAppBaseUrl,
  isStaffInvitedPending,
  validateAndHashStaffPassword,
} from "@/lib/staffInvites";
import { getEmailService } from "@/lib/email";
import { recordAuditLog } from "@/lib/auditLogger";

function buildLoginUrls(code: string) {
  const slug = code.trim().toLowerCase();
  return {
    manager: `/${slug}/storemanager`,
    pos: `/walk-in/${slug}`,
    device: `/${slug}/device`,
  };
}

// GET /api/admin/stores - List physical stores (SUPER_ADMIN sees all, STORE_MANAGER sees own)
export async function GET() {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  if (staff.role === "POS_CASHIER" || staff.role === "KIOSK_USER") {
    return NextResponse.json(
      { success: false, message: "Forbidden. Manager or Super Admin required." },
      { status: 403, headers },
    );
  }

  if (isDatabaseAvailable()) {
    try {
      const where: Record<string, unknown> = {};
      if (staff.role === "STORE_MANAGER" && staff.storeId) {
        where.id = staff.storeId;
      } else if (
        staff.role === "REGIONAL_MANAGER" &&
        staff.allowedStoreCodes?.length
      ) {
        where.code = {
          in: staff.allowedStoreCodes.map((c) => c.toUpperCase()),
        };
      }

      const [stores, invAggregates, walkInOrders] = await Promise.all([
        db.store.findMany({
          where,
          include: {
            devices: true,
            staff: {
              select: {
                id: true,
                name: true,
                username: true,
                email: true,
                phone: true,
                role: true,
                status: true,
                passwordHash: true,
              },
            },
          },
          orderBy: { code: "asc" },
        }),
        db.storeInventory.groupBy({
          by: ["storeId"],
          _sum: { quantity: true, availableQuantity: true },
          _count: { id: true },
        }),
        db.order.findMany({
          where: {
            customerType: "WALK_IN",
            status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
          },
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            createdAt: true,
            shippingAddress: true,
            payment: {
              select: { gatewayResponse: true },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 1000,
        }),
      ]);

      const invMap = new Map(
        invAggregates.map((row) => [
          row.storeId,
          {
            totalUnits: row._sum.quantity ?? 0,
            availableUnits: row._sum.availableQuantity ?? 0,
            skuCount: row._count.id ?? 0,
          },
        ]),
      );

      const salesByCode: Record<string, { revenue: number; orders: number }> = {};
      for (const ord of walkInOrders) {
        const meta = ord.payment?.gatewayResponse as
          | { storeCode?: string }
          | null
          | undefined;
        let matchedCode = meta?.storeCode?.toUpperCase();
        if (!matchedCode) {
          const matchedStore = stores.find(
            (st) =>
              ord.orderNumber?.toUpperCase().includes(st.code.toUpperCase()) ||
              ord.shippingAddress?.toUpperCase().includes(st.code.toUpperCase()),
          );
          matchedCode = matchedStore?.code.toUpperCase();
        }
        if (matchedCode) {
          if (!salesByCode[matchedCode]) {
            salesByCode[matchedCode] = { revenue: 0, orders: 0 };
          }
          salesByCode[matchedCode].revenue += ord.totalAmount || 0;
          salesByCode[matchedCode].orders += 1;
        }
      }

      const formattedStores = stores.map((s) => {
        const managerRecord = s.staff?.find((m) => m.role === "STORE_MANAGER");
        const invStats = invMap.get(s.id);
        const orderStats = salesByCode[s.code.toUpperCase()] || {
          revenue: s.monthlyWalkInRevenue ?? 0,
          orders: 0,
        };

        return {
          id: s.id,
          code: s.code,
          name: s.name,
          type: s.type || "Physical Branch Store",
          isCentralHub: Boolean(s.isCentralHub),
          address: s.address || "",
          city: s.city || "",
          state: s.state || "",
          pincode: s.pincode || "",
          contactPhone: s.contactPhone || "",
          contactEmail: s.contactEmail || "",
          storeManager: managerRecord?.name || "Unassigned",
          assignedManager: managerRecord
            ? {
                id: managerRecord.id,
                name: managerRecord.name,
                username: managerRecord.username,
                email: managerRecord.email,
                phone: managerRecord.phone,
                status: managerRecord.status,
                setupPending: isStaffInvitedPending(managerRecord.passwordHash),
              }
            : null,
          staffCount: s.staff?.length || 0,
          salesmenCount:
            s.staff?.filter(
              (m) => m.role === "POS_CASHIER" || m.role === "KIOSK_USER",
            ).length || 0,
          operatingHours: s.operatingHours || "10:00 AM - 8:00 PM",
          status: s.status || "Operational",
          totalStockUnits: invStats?.totalUnits ?? s.totalStockUnits ?? 0,
          skuCount: invStats?.skuCount ?? 0,
          monthlyWalkInRevenue: orderStats.revenue,
          totalOrders: orderStats.orders,
          loginUrls: buildLoginUrls(s.code),
          authorizedDevices: (s.devices || []).map((d) => ({
            id: d.id,
            deviceName: d.deviceName,
            deviceModel: d.deviceType?.replace(/_/g, " ") || "POS Terminal",
            token: d.deviceCode,
            deviceCode: d.deviceCode,
            assignedStaff: d.deviceName,
            status: d.status === "ACTIVE" ? "Active / Paired" : "Suspended",
            rawStatus: d.status,
            lastActiveAt: d.lastLogin
              ? new Date(d.lastLogin).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "Never",
          })),
        };
      });

      return NextResponse.json(
        { success: true, data: formattedStores },
        { headers },
      );
    } catch (dbErr) {
      console.warn("Database error fetching stores, falling back to mock:", dbErr);
    }
  }

  let stores = [...INITIAL_STORES];
  if (staff.role === "STORE_MANAGER" && staff.storeCode) {
    stores = stores.filter(
      (s) => s.code === staff.storeCode || s.id === staff.storeId,
    );
  }

  return NextResponse.json({ success: true, data: stores }, { headers });
}

// POST /api/admin/stores - Create physical store & optionally invite Store Manager (SUPER_ADMIN only)
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (!staff || !hasRequiredRole(staff, "SUPER_ADMIN")) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Super Admin access required." },
      { status: 403, headers },
    );
  }

  try {
    const body = await request.json();
    const {
      code,
      name,
      type = "Physical Branch Store",
      isCentralHub = false,
      address,
      city,
      state,
      pincode,
      contactPhone,
      contactEmail,
      operatingHours = "10:00 AM - 8:00 PM",
      imageUrl,
      mapUrl,
      managerName: flatManagerName,
      managerEmail: flatManagerEmail,
      managerPhone: flatManagerPhone,
      managerUsername: flatManagerUsername,
      managerPassword: flatManagerPassword,
      manager,
      existingManagerId,
      activateImmediately = false,
    } = body;

    const managerName = flatManagerName || manager?.name;
    const managerEmail = flatManagerEmail || manager?.email;
    const managerPhone = flatManagerPhone || manager?.phone;
    const managerUsername = flatManagerUsername || manager?.username;
    const managerPassword = flatManagerPassword || manager?.password;

    if (!code || !name || !address || !city || !state || !pincode) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Code, name, address, city, state, and pincode are required.",
        },
        { status: 400, headers },
      );
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!cleanCode) {
      return NextResponse.json(
        { success: false, message: "Store code must contain letters or numbers." },
        { status: 400, headers },
      );
    }

    const loginUrls = buildLoginUrls(cleanCode);

    if (true) {
      const existingCode = await db.store.findUnique({
        where: { code: cleanCode },
      });
      if (existingCode) {
        return NextResponse.json(
          {
            success: false,
            message: `Store code "${cleanCode}" is already registered.`,
          },
          { status: 409, headers },
        );
      }

      const cleanMgrEmail = managerEmail ? normalizeEmail(String(managerEmail)) : null;
      const cleanMgrUsername = managerName
        ? (
            String(managerUsername || `${cleanCode.toLowerCase()}_manager`)
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_.-]/g, "_")
          )
        : null;

      if (cleanMgrUsername) {
        const dupUser = await db.staffUser.findUnique({
          where: { username: cleanMgrUsername },
        });
        if (dupUser) {
          return NextResponse.json(
            {
              success: false,
              message: `Manager username "${cleanMgrUsername}" is already taken.`,
            },
            { status: 409, headers },
          );
        }
      }

      if (cleanMgrEmail) {
        const dupEmail = await db.staffUser.findUnique({
          where: { email: cleanMgrEmail },
        });
        if (dupEmail) {
          return NextResponse.json(
            {
              success: false,
              message: `Manager email "${cleanMgrEmail}" is already registered.`,
            },
            { status: 409, headers },
          );
        }
      }

      const hasDirectPassword = Boolean(
        managerPassword && String(managerPassword).trim().length > 0,
      );
      let directPasswordHash: string | null = null;
      if (hasDirectPassword) {
        const pwdCheck = await validateAndHashStaffPassword(String(managerPassword));
        if (pwdCheck.error || !pwdCheck.hash) {
          return NextResponse.json(
            { success: false, message: pwdCheck.error || "Invalid manager password." },
            { status: 400, headers },
          );
        }
        directPasswordHash = pwdCheck.hash;
      }

      const hasInvite = Boolean(managerName && cleanMgrUsername && !hasDirectPassword);
      const initialStatus =
        hasDirectPassword || (!hasInvite && activateImmediately)
          ? "Operational"
          : "Pending Setup";

      const result = await db.$transaction(async (tx) => {
        const createdStore = await tx.store.create({
          data: {
            code: cleanCode,
            name: String(name).trim(),
            type,
            isCentralHub: Boolean(isCentralHub),
            address: String(address).trim(),
            city: String(city).trim(),
            state: String(state).trim(),
            pincode: String(pincode).trim(),
            contactPhone: String(contactPhone || "").trim(),
            contactEmail: String(contactEmail || "").trim(),
            operatingHours: String(operatingHours || "10:00 AM - 8:00 PM").trim(),
            imageUrl: imageUrl ? String(imageUrl).trim() : null,
            mapUrl: mapUrl ? String(mapUrl).trim() : null,
            status: initialStatus,
          },
        });

        // Pre-seed StoreInventory rows at 0 qty for existing catalog products
        const allProducts = await tx.product.findMany({ select: { id: true } });
        if (allProducts.length > 0) {
          await tx.storeInventory.createMany({
            data: allProducts.map((p) => ({
              storeId: createdStore.id,
              productId: p.id,
              quantity: 0,
              availableQuantity: 0,
              reservedQuantity: 0,
              reorderLevel: 10,
              lowStockThreshold: 5,
              status: "OUT_OF_STOCK",
            })),
            skipDuplicates: true,
          });
        }

        let invitedManager: {
          id: string;
          name: string;
          username: string;
          email: string | null;
          passwordHash: string;
          role: string;
        } | null = null;
        let createdDirectManager: {
          id: string;
          name: string;
          username: string;
          email: string | null;
          status: string;
        } | null = null;

        if (existingManagerId) {
          await tx.staffUser.update({
            where: { id: String(existingManagerId) },
            data: { storeId: createdStore.id, role: "STORE_MANAGER" },
          });
        } else if (managerName && cleanMgrUsername && directPasswordHash) {
          createdDirectManager = await tx.staffUser.create({
            data: {
              name: String(managerName).trim(),
              email: cleanMgrEmail,
              username: cleanMgrUsername,
              passwordHash: directPasswordHash,
              role: "STORE_MANAGER",
              storeId: createdStore.id,
              phone: managerPhone ? String(managerPhone).trim() : null,
              status: "ACTIVE",
            },
            select: {
              id: true,
              name: true,
              username: true,
              email: true,
              status: true,
            },
          });
        } else if (hasInvite && cleanMgrUsername) {
          const placeholderHash = generateInvitedPasswordPlaceholder();
          invitedManager = await tx.staffUser.create({
            data: {
              name: String(managerName).trim(),
              email: cleanMgrEmail,
              username: cleanMgrUsername,
              passwordHash: placeholderHash,
              role: "STORE_MANAGER",
              storeId: createdStore.id,
              phone: managerPhone ? String(managerPhone).trim() : null,
              status: "SUSPENDED",
            },
            select: {
              id: true,
              name: true,
              username: true,
              email: true,
              passwordHash: true,
              role: true,
            },
          });
        }

        return { createdStore, invitedManager, createdDirectManager };
      });

      let managerInvite: {
        staffId: string;
        name: string;
        username: string;
        email: string | null;
        setupUrl: string;
      } | null = null;

      if (result.invitedManager) {
        const token = await createStaffActionToken({
          staffId: result.invitedManager.id,
          purpose: "INVITE",
          passwordHash: result.invitedManager.passwordHash,
          storeCode: result.createdStore.code,
          role: result.invitedManager.role,
        });
        const setupUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;

        if (result.invitedManager.email) {
          await getEmailService().sendTemplate(
            result.invitedManager.email,
            "STAFF_INVITE",
            {
              name: result.invitedManager.name,
              username: result.invitedManager.username,
              roleLabel: "Store Manager",
              storeName: result.createdStore.name,
              setupUrl,
            },
          );
        }

        managerInvite = {
          staffId: result.invitedManager.id,
          name: result.invitedManager.name,
          username: result.invitedManager.username,
          email: result.invitedManager.email,
          setupUrl,
        };
      }

      await recordAuditLog({
        actionCategory: "STORE_MANAGEMENT",
        action: "STORE_CREATED",
        entityType: "Store",
        entityId: result.createdStore.id,
        description: `Created store "${result.createdStore.name}" (${result.createdStore.code}) with status ${result.createdStore.status}`,
        actor: staff,
        storeId: result.createdStore.id,
        newValue: {
          id: result.createdStore.id,
          code: result.createdStore.code,
          status: result.createdStore.status,
          managerUsername: managerInvite?.username || null,
        },
        req: request,
      });

      return NextResponse.json(
        {
          success: true,
          message: `Store "${result.createdStore.name}" (${cleanCode}) created.`,
          data: {
            ...result.createdStore,
            loginUrls,
            managerInvite,
          },
        },
        { status: 201, headers },
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: `Store ${cleanCode} created (Dev Mock).`,
        data: {
          id: `str-${Date.now()}`,
          code: cleanCode,
          name,
          city,
          status: "Pending Setup",
          loginUrls,
        },
      },
      { status: 201, headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to create store.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}
