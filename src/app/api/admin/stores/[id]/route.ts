import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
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

const ALLOWED_STORE_STATUSES = [
  "Operational",
  "Pending Setup",
  "Inactive",
  "Maintenance",
];

// GET /api/admin/stores/[id] — View Store Details, Staff, Inventory Summary & Sales Overview
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  const { id } = await params;

  try {
    const store = await db.store.findFirst({
      where: {
        OR: [{ id }, { code: id.toUpperCase() }],
      },
      include: {
        devices: { orderBy: { createdAt: "desc" } },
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
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!store) {
      return NextResponse.json(
        { success: false, message: "Store not found." },
        { status: 404, headers },
      );
    }

    if (!hasStoreAccess(staff, store.id) && !hasStoreAccess(staff, store.code)) {
      return NextResponse.json(
        { success: false, message: "Forbidden. Access restricted to assigned store." },
        { status: 403, headers },
      );
    }

    const [invRows, orders] = await Promise.all([
      db.storeInventory.findMany({
        where: { storeId: store.id },
        select: { quantity: true, availableQuantity: true, lowStockThreshold: true },
      }),
      db.order.findMany({
        where: {
          customerType: "WALK_IN",
          status: { notIn: ["CANCELLED", "PAYMENT_FAILED"] },
          OR: [
            { orderNumber: { contains: store.code } },
            { shippingAddress: { contains: store.code } },
          ],
        },
        select: { id: true, orderNumber: true, totalAmount: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    const totalStockUnits = invRows.reduce((s, r) => s + (r.quantity || 0), 0);
    const lowStockCount = invRows.filter(
      (r) => r.availableQuantity > 0 && r.availableQuantity <= r.lowStockThreshold,
    ).length;
    const outOfStockCount = invRows.filter((r) => r.availableQuantity <= 0).length;

    const totalSalesRevenue = orders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const slug = store.code.toLowerCase();

    return NextResponse.json(
      {
        success: true,
        data: {
          ...store,
          staff: store.staff.map((m) => ({
            id: m.id,
            name: m.name,
            username: m.username,
            email: m.email,
            phone: m.phone,
            role: m.role,
            status: m.status,
            setupPending: isStaffInvitedPending(m.passwordHash),
            createdAt: m.createdAt,
          })),
          metrics: {
            totalStockUnits,
            skuCount: invRows.length,
            lowStockCount,
            outOfStockCount,
            totalOrders: orders.length,
            totalSalesRevenue,
          },
          recentOrders: orders.slice(0, 10),
          loginUrls: {
            manager: `/${slug}/storemanager`,
            pos: `/walk-in/${slug}`,
            device: `/${slug}/device`,
          },
        },
      },
      { headers },
    );
  } catch (error) {
    console.error("Get store detail error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to load store details." },
      { status: 500, headers },
    );
  }
}

// PATCH /api/admin/stores/[id] — Edit Store, Activate/Deactivate, Assign or Invite Manager (SUPER_ADMIN only)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();

  if (!staff || !hasRequiredRole(staff, "SUPER_ADMIN")) {
    return NextResponse.json(
      { success: false, message: "Forbidden. Super Admin access required." },
      { status: 403, headers },
    );
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const {
      name,
      type,
      address,
      city,
      state,
      pincode,
      contactPhone,
      contactEmail,
      operatingHours,
      imageUrl,
      mapUrl,
      status,
      existingManagerId,
      managerName,
      managerEmail,
      managerPhone,
      managerUsername,
      managerPassword,
    } = body;

    const existingStore = await db.store.findFirst({
      where: { OR: [{ id }, { code: id.toUpperCase() }] },
      include: {
        staff: {
          where: { role: "STORE_MANAGER" },
          select: { id: true, status: true, passwordHash: true },
        },
      },
    });

    if (!existingStore) {
      return NextResponse.json(
        { success: false, message: "Store not found." },
        { status: 404, headers },
      );
    }

    if (status !== undefined) {
      if (!ALLOWED_STORE_STATUSES.includes(status)) {
        return NextResponse.json(
          { success: false, message: `Invalid store status "${status}".` },
          { status: 400, headers },
        );
      }
      if (status === "Operational") {
        const hasPendingManagerOnly =
          existingStore.staff.length > 0 &&
          existingStore.staff.every(
            (m) => m.status !== "ACTIVE" || isStaffInvitedPending(m.passwordHash),
          );
        if (hasPendingManagerOnly && !existingManagerId) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Assigned Store Manager must complete password setup before activating this store.",
            },
            { status: 400, headers },
          );
        }
      }
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = String(name).trim();
    if (type !== undefined) updateData.type = String(type).trim();
    if (address !== undefined) updateData.address = String(address).trim();
    if (city !== undefined) updateData.city = String(city).trim();
    if (state !== undefined) updateData.state = String(state).trim();
    if (pincode !== undefined) updateData.pincode = String(pincode).trim();
    if (contactPhone !== undefined)
      updateData.contactPhone = String(contactPhone).trim();
    if (contactEmail !== undefined)
      updateData.contactEmail = String(contactEmail).trim();
    if (operatingHours !== undefined)
      updateData.operatingHours = String(operatingHours).trim();
    if (imageUrl !== undefined)
      updateData.imageUrl = String(imageUrl || "").trim() || null;
    if (mapUrl !== undefined)
      updateData.mapUrl = String(mapUrl || "").trim() || null;
    if (status !== undefined) updateData.status = status;

    const updatedStore = await db.store.update({
      where: { id: existingStore.id },
      data: updateData,
    });

    let managerInvite: {
      staffId: string;
      name: string;
      username: string;
      email: string | null;
      setupUrl: string;
    } | null = null;

    if (existingManagerId) {
      await db.staffUser.update({
        where: { id: String(existingManagerId) },
        data: { storeId: existingStore.id, role: "STORE_MANAGER" },
      });
    } else if (managerName) {
      const cleanEmail = managerEmail ? normalizeEmail(String(managerEmail)) : null;
      const cleanUsername = String(
        managerUsername || `${existingStore.code.toLowerCase()}_manager_${Date.now().toString().slice(-4)}`,
      )
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, "_");

      const placeholderHash = generateInvitedPasswordPlaceholder();
      const createdMgr = await db.staffUser.create({
        data: {
          name: String(managerName).trim(),
          email: cleanEmail,
          username: cleanUsername,
          passwordHash: placeholderHash,
          role: "STORE_MANAGER",
          storeId: existingStore.id,
          phone: managerPhone ? String(managerPhone).trim() : null,
          status: "SUSPENDED",
        },
      });

      const token = await createStaffActionToken({
        staffId: createdMgr.id,
        purpose: "INVITE",
        passwordHash: createdMgr.passwordHash,
        storeCode: existingStore.code,
        role: createdMgr.role,
      });
      const setupUrl = `${getAppBaseUrl(request)}/staff/setup-password?token=${encodeURIComponent(token)}`;

      if (createdMgr.email) {
        await getEmailService().sendTemplate(createdMgr.email, "STAFF_INVITE", {
          name: createdMgr.name,
          username: createdMgr.username,
          roleLabel: "Store Manager",
          storeName: existingStore.name,
          setupUrl,
        });
      }

      managerInvite = {
        staffId: createdMgr.id,
        name: createdMgr.name,
        username: createdMgr.username,
        email: createdMgr.email,
        setupUrl,
      };
    }

    if (managerPassword !== undefined && String(managerPassword).trim().length > 0) {
      const pwdCheck = await validateAndHashStaffPassword(String(managerPassword));
      if (pwdCheck.error || !pwdCheck.hash) {
        return NextResponse.json(
          {
            success: false,
            message: pwdCheck.error || "Invalid manager password.",
          },
          { status: 400, headers },
        );
      }
      const targetMgr = existingStore.staff[0];
      if (!targetMgr) {
        return NextResponse.json(
          {
            success: false,
            message: "No assigned Store Manager found to rotate credentials for.",
          },
          { status: 404, headers },
        );
      }
      await db.staffUser.update({
        where: { id: targetMgr.id },
        data: { passwordHash: pwdCheck.hash, status: "ACTIVE" },
      });
      await recordAuditLog({
        actionCategory: "AUTH",
        action: "STORE_MANAGER_PASSWORD_ROTATED",
        entityType: "StaffUser",
        entityId: targetMgr.id,
        description: `Super Admin rotated Store Manager credentials for ${existingStore.code}`,
        actor: staff,
        storeId: existingStore.id,
        req: request,
      });
    }

    await recordAuditLog({
      actionCategory: "STORE_MANAGEMENT",
      action:
        status && status !== existingStore.status
          ? "STORE_STATUS_CHANGED"
          : "STORE_UPDATED",
      entityType: "Store",
      entityId: existingStore.id,
      description: `Updated store ${existingStore.name} (${existingStore.code})`,
      actor: staff,
      storeId: existingStore.id,
      previousValue: { status: existingStore.status, name: existingStore.name },
      newValue: { ...updateData, invitedManager: managerInvite?.username || null },
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Store updated successfully.",
        data: {
          ...updatedStore,
          managerInvite,
        },
      },
      { headers },
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update store.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}

// DELETE /api/admin/stores/[id] — Delete an offline store (Super Admin only)
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();
  if (!staff || staff.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { success: false, message: "Only Super Admin can delete stores." },
      { status: 403, headers },
    );
  }

  try {
    const { id } = await params;
    const existingStore = await db.store.findUnique({
      where: { id },
    });

    if (!existingStore) {
      return NextResponse.json(
        { success: false, message: "Store not found." },
        { status: 404, headers },
      );
    }

    if (
      existingStore.isCentralHub ||
      existingStore.code.toUpperCase() === "RANCHI"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Central Hub (Ranchi) cannot be deleted.",
        },
        { status: 400, headers },
      );
    }

    const poCount = await db.purchaseOrder.count({ where: { storeId: id } });
    if (poCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Cannot delete store with existing purchase orders. Disable access instead.",
        },
        { status: 409, headers },
      );
    }

    await db.$transaction(async (tx) => {
      await tx.stockTransferItem.deleteMany({
        where: {
          transfer: {
            OR: [{ sourceStoreId: id }, { destinationStoreId: id }],
          },
        },
      });
      await tx.stockTransfer.deleteMany({
        where: { OR: [{ sourceStoreId: id }, { destinationStoreId: id }] },
      });
      await tx.inventoryTransaction.deleteMany({ where: { storeId: id } });
      await tx.device.deleteMany({ where: { storeId: id } });
      await tx.storeInventory.deleteMany({ where: { storeId: id } });
      await tx.staffUser.deleteMany({ where: { storeId: id } });
      await tx.store.delete({ where: { id } });
    });

    await recordAuditLog({
      actionCategory: "STORE_MANAGEMENT",
      action: "STORE_DELETED",
      entityType: "Store",
      entityId: existingStore.id,
      description: `Deleted offline store ${existingStore.name} (${existingStore.code})`,
      actor: staff,
      storeId: existingStore.id,
      previousValue: {
        code: existingStore.code,
        name: existingStore.name,
        status: existingStore.status,
      },
      req: request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Store ${existingStore.name} (${existingStore.code}) deleted.`,
      },
      { headers },
    );
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Failed to delete store.";
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500, headers },
    );
  }
}
