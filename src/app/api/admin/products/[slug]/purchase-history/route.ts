import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const staff = await getAuthenticatedStaff();
  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { slug: id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { success: false, message: "Product ID is required" },
        { status: 400 },
      );
    }

    const items = await db.purchaseOrderItem.findMany({
      where: {
        productId: id,
        purchaseOrder: {
          status: { not: "CANCELLED" },
        },
      },
      include: {
        purchaseOrder: {
          select: {
            poNumber: true,
            orderDate: true,
            createdAt: true,
            invoiceNumber: true,
            status: true,
            supplier: {
              select: { name: true },
            },
          },
        },
      },
      orderBy: {
        purchaseOrder: {
          orderDate: "desc",
        },
      },
      take: 50,
    });

    const history = items.map((item) => ({
      id: item.id,
      date: (
        item.purchaseOrder.orderDate || item.purchaseOrder.createdAt
      ).toISOString(),
      qty: item.orderedQty,
      price: item.unitPrice,
      totalCost: item.orderedQty * item.unitPrice,
      poNumber: item.purchaseOrder.poNumber,
      invoiceNumber: item.purchaseOrder.invoiceNumber,
      supplierName: item.purchaseOrder.supplier?.name || "—",
      status: item.purchaseOrder.status,
    }));

    const latestPurchasePrice = history.length > 0 ? history[0].price : null;
    const totalQty = history.reduce((sum, row) => sum + row.qty, 0);
    const totalSpend = history.reduce((sum, row) => sum + row.totalCost, 0);
    const averagePurchasePrice =
      totalQty > 0 ? Number((totalSpend / totalQty).toFixed(2)) : null;

    return NextResponse.json({
      success: true,
      history,
      latestPurchasePrice,
      averagePurchasePrice,
    });
  } catch (error) {
    console.error("Failed to fetch product purchase history:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch purchase history" },
      { status: 500 },
    );
  }
}
