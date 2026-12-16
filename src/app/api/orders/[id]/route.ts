import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedCustomer } from "@/lib/authUtils";

/**
 * GET /api/orders/[id]
 * Fetch single order detail with strict Customer Isolation
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getAuthenticatedCustomer();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401 },
    );
  }

  const resolvedParams = await params;
  const orderId = resolvedParams.id;

  if (!orderId) {
    return NextResponse.json(
      { success: false, message: "Order ID is required." },
      { status: 400 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      {
        success: false,
        message: "Order not found.",
      },
      { status: 404 },
    );
  }

  try {
    const cleanOrderId = orderId.replace(/^ord-/, "").trim();
    // Query order either by primary key UUID or public orderNumber (with or without ord- prefix)
    const order = await db.order.findFirst({
      where: {
        OR: [
          { id: orderId },
          { id: cleanOrderId },
          { orderNumber: orderId },
          { orderNumber: cleanOrderId },
        ],
      },
      include: {
        items: {
          include: {
            product: {
              include: {
                images: true,
              },
            },
            variant: true,
          },
        },
        shipment: true,
        payment: true,
        invoice: true,
        reviews: true,
        user: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, message: "Order not found." },
        { status: 404 },
      );
    }

    // STRICT CUSTOMER ISOLATION REQUIREMENT:
    // Verify user authorization: if order belongs to another customer, deny access (404)
    const cleanUserPhone = user.phone ? user.phone.replace(/\D/g, "").slice(-10) : "";
    const orderUserPhone = order.user?.phone ? order.user.phone.replace(/\D/g, "").slice(-10) : "";
    const invoicePhone = order.invoice?.customerPhone
      ? order.invoice.customerPhone.replace(/\D/g, "").slice(-10)
      : "";

    const isAuthorized =
      order.userId === user.id ||
      Boolean(
        order.user?.email &&
          user.email &&
          order.user.email.toLowerCase().trim() === user.email.toLowerCase().trim(),
      ) ||
      Boolean(
        cleanUserPhone.length >= 10 &&
          (orderUserPhone === cleanUserPhone ||
            invoicePhone === cleanUserPhone ||
            (order.shippingAddress || "").includes(cleanUserPhone)),
      );

    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, message: "Order not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: order,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (error instanceof Error ? error.message : String(error)) || "Failed to fetch order details.",
      },
      { status: 500 },
    );
  }
}
