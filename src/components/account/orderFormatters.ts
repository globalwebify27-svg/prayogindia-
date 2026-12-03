import { CustomerOrder } from "@/data/accountData";
import { PRODUCTS } from "@/data/mockData";
import { BillOrder } from "@/components/invoice/ProfessionalBillModal";

export function customerOrderToBillOrder(
  ord: CustomerOrder,
  user?: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    gstin?: string | null;
  } | null,
): BillOrder {
  const subtotal = ord.subtotal || Math.round(ord.totalAmount / 1.18);
  const tax = ord.gstAmount || Math.round(ord.totalAmount - subtotal);
  const rawMethod = (ord.paymentMethod || ord.paymentMode || "").toLowerCase();
  const isCod =
    rawMethod.includes("cod") ||
    rawMethod.includes("cash on delivery") ||
    rawMethod.includes("cash-on-delivery");
  const isPaid =
    ord.isPaid !== undefined
      ? ord.isPaid
      : !isCod && ord.status !== "Order Placed";
  const paymentMode = isCod
    ? "Cash on Delivery (COD)"
    : ord.paymentMethod || ord.paymentMode || "UPI / NetBanking";

  return {
    id: ord.id,
    orderNumber: ord.orderNumber,
    invoiceNo: `INV-2024-${ord.orderNumber.replace(/[^0-9]/g, "").slice(-4) || "8841"}`,
    billNo: ord.orderNumber,
    date: ord.date || new Date().toLocaleDateString("en-IN"),
    createdAt: ord.date,
    customerName:
      user?.name || ord.shippingAddress?.split(",")?.[0]?.trim() || "",
    customerPhone: user?.phone || "+91 87097 89641",
    customerEmail: user?.email || "customer@prayogindia.com",
    shippingAddress: ord.shippingAddress,
    customerGstin: user?.gstin || "20AAECP1234F1Z5",
    paymentMode,
    paymentMethod: paymentMode,
    isPaid,
    receivedAmount: isPaid ? ord.totalAmount : 0,
    items: (ord.items || []).map((item) => ({
      id: item.id,
      name: item.name,
      sku: item.sku,
      quantity: item.quantity,
      price: item.price,
      rate: item.price,
      unitPrice: item.price,
      total: item.price * item.quantity,
    })),
    subtotal,
    tax,
    total: ord.totalAmount,
    totalAmount: ord.totalAmount,
    discount: ord.discountAmount || 0,
    storeCode: "RANCHI",
    storeName: "Prayog India Ranchi Hub",
    status: ord.status,
  };
}

export function getProductThumbnail(item?: {
  id?: string;
  name?: string;
  image?: string;
  sku?: string;
}): string {
  if (
    item?.image &&
    item.image !== "/placeholder.png" &&
    !item.image.includes("placeholder")
  ) {
    return item.image;
  }
  if (item?.name) {
    const query = item.name.toLowerCase().trim();
    const matched = PRODUCTS.find(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        query.includes(p.name.toLowerCase()) ||
        (item.sku &&
          p.sku &&
          p.sku.toLowerCase() === item.sku.toLowerCase()) ||
        (item.id && p.id === item.id),
    );
    if (matched?.image) {
      return matched.image;
    }
  }
  const n = (item?.name || "").toLowerCase();
  if (n.includes("uno") || n.includes("arduino"))
    return "/images/products/arduino-uno-r3.png";
  if (n.includes("pi") || n.includes("raspberry"))
    return "/images/products/raspberry-pi-5.png";
  if (n.includes("sensor") || n.includes("ultrasonic"))
    return "/images/products/ultrasonic-sensor-hcsr04.png";
  if (n.includes("motor") || n.includes("driver"))
    return "/images/products/l298n-motor-driver.jpg";
  if (n.includes("chassis") || n.includes("robot"))
    return "/images/products/4wd-robot-chassis-kit.jpg";
  if (n.includes("esp32")) return "/images/products/esp32-devkit-v1.png";

  return "/images/products/arduino-uno-r3.png";
}
