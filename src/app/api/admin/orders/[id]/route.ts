import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { OrderStatus, Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/auditLogger";
import { LoyaltyEngine } from "@/lib/loyaltyEngine";
import { releaseOrderStockOnCancel } from "@/lib/inventoryEngine";
import { syncOrderProfitAndIncentives } from "@/lib/profitAndIncentive";

// PATCH /api/admin/orders/[id] - Update Order Status & Courier Tracking Assignment
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const resolvedParams = await params;
  const orderId = resolvedParams.id;

  try {
    const body = await request.json();
    const { status, courierName, trackingNumber, trackingUrl } = body;

    if (process.env.DATABASE_URL) {
      const cleanId = orderId.replace(/^ord-/, "").trim();
      const existingOrder = await db.order.findFirst({
        where: {
          OR: [
            { id: orderId },
            { id: cleanId },
            { orderNumber: orderId },
            { orderNumber: cleanId },
          ],
        },
        include: { user: true },
      });

      if (!existingOrder) {
        return NextResponse.json(
          { success: false, message: "Order not found" },
          { status: 404 },
        );
      }

      const updateData: Prisma.OrderUpdateInput = {};
      const normalizedStatus = (status || "").toUpperCase().replace(/[\s-]/g, "_");
      if (
        normalizedStatus &&
        Object.values(OrderStatus).includes(normalizedStatus as OrderStatus)
      ) {
        updateData.status = normalizedStatus as OrderStatus;
      }

      const updatedOrder =
        Object.keys(updateData).length > 0
          ? await db.order.update({
              where: { id: existingOrder.id },
              data: updateData,
            })
          : existingOrder;

      // Sync OrderProfitDetail & generate/reverse ExecutiveIncentives
      if (Object.keys(updateData).length > 0) {
        await syncOrderProfitAndIncentives(updatedOrder.id).catch((err) => {
          console.warn("Order profit/incentive sync skipped:", err);
        });
      }

      // Upsert Shipment Info if Tracking / AWB Number Provided
      const trimmedTracking =
        typeof trackingNumber === "string" ? trackingNumber.trim() : "";
      const trimmedCourier =
        typeof courierName === "string" ? courierName.trim() : "";
      const trimmedTrackingUrl =
        typeof trackingUrl === "string" ? trackingUrl.trim() : "";

      let updatedShipment: Awaited<ReturnType<typeof db.shipment.upsert>> | null = null;
      if (trimmedTracking) {
        const resolvedCourier = trimmedCourier || "Delhivery Surface";
        updatedShipment = await db.shipment.upsert({
          where: { orderId: existingOrder.id },
          create: {
            orderId: existingOrder.id,
            courierName: resolvedCourier,
            trackingNumber: trimmedTracking,
            trackingUrl: trimmedTrackingUrl || null,
            status: "In Transit",
          },
          update: {
            courierName: resolvedCourier,
            trackingNumber: trimmedTracking,
            trackingUrl: trimmedTrackingUrl || null,
          },
        });
      }

      // Record Audit Log for Order Updates / Status Change
      await recordAuditLog({
        actionCategory: "ORDER_FULFILLMENT",
        action:
          status && existingOrder?.status !== status
            ? `ORDER_STATUS_${status}`
            : "ORDER_SHIPMENT_UPDATE",
        entityType: "Order",
        entityId: existingOrder.id,
        description:
          status && existingOrder?.status !== status
            ? `Order #${updatedOrder.orderNumber || existingOrder.id.slice(0, 8)} status changed from ${existingOrder?.status} to ${status}`
            : `Order #${updatedOrder.orderNumber || existingOrder.id.slice(0, 8)} shipping details updated (${courierName} #${trackingNumber})`,
        actor: admin,
        storeId: null,
        previousValue: {
          status: existingOrder?.status,
          totalAmount: existingOrder?.totalAmount,
        },
        newValue: {
          status: updatedOrder.status,
          courierName: courierName || null,
          trackingNumber: trackingNumber || null,
        },
        metadata: {
          orderNumber: updatedOrder.orderNumber,
          customerName: existingOrder?.user?.name,
          customerPhone: existingOrder?.user?.phone,
        },
        req: request,
      });

      // Loyalty Engine Lifecycle Hooks: Award on Delivered, Reverse on Cancelled / Refunded
      if (status && existingOrder?.status !== status) {
        if (status === "CANCELLED" || status === "REFUNDED") {
          try {
            await LoyaltyEngine.reverseOrderPoints(
              existingOrder.id,
              `Admin status changed to ${status}`,
              admin,
              request,
            );
          } catch (loyaltyErr) {
            console.error(
              "[AdminOrderPatch] Loyalty reversal error:",
              loyaltyErr,
            );
          }

          try {
            await releaseOrderStockOnCancel(existingOrder.id);
          } catch (stockErr) {
            console.error(
              "[AdminOrderPatch] Stock restock error on cancellation:",
              stockErr,
            );
          }
        } else if (
          status === "DELIVERED" &&
          updatedOrder.paymentStatus === "PAID"
        ) {
          try {
            await LoyaltyEngine.awardOrderPoints(existingOrder.id, request);
          } catch (loyaltyErr) {
            console.error("[AdminOrderPatch] Loyalty award error:", loyaltyErr);
          }
        }
      }

      return NextResponse.json({
        success: true,
        message: "Order updated successfully.",
        data: {
          ...updatedOrder,
          ...(updatedShipment ? { shipment: updatedShipment } : {}),
        },
      });
    }

    return NextResponse.json({
      success: true,
      message: "Order updated (Mock Mode).",
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500 },
    );
  }
}
