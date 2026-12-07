import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { db } from "@/lib/db";
import { getAuthenticatedCustomer } from "@/lib/authUtils";
import { getStaffOrAdminSession } from "@/lib/adminAuth";
import { hasRequiredRole, hasStoreAccess } from "@/lib/staffAuth";
import { resolveOrderStoreCode } from "@/lib/storeAnalytics";
import { getSecurityHeaders } from "@/lib/security";
import { MOCK_CUSTOMER_ORDERS } from "@/data/accountData";
import { STORES, StoreId } from "@/data/storeConfig";
import { numberToIndianWords } from "@/lib/numberToWords";

let cachedLogoDataUri: string | null = null;
function getLogoDataUri(): string {
  if (cachedLogoDataUri) return cachedLogoDataUri;
  try {
    const logoPath = path.join(process.cwd(), "public", "images", "prayog-logo.png");
    if (fs.existsSync(logoPath)) {
      const fileBuffer = fs.readFileSync(logoPath);
      cachedLogoDataUri = `data:image/png;base64,${fileBuffer.toString("base64")}`;
      return cachedLogoDataUri;
    }
  } catch {
    // fallback
  }
  return "/images/prayog-logo.png";
}

/**
 * GET /api/invoices/[orderId]
 * Retrieve invoice data for a specific order.
 * Customer isolation enforced when authenticated — only the order owner can access.
 * Seamless fallback to demo/mock orders for development, client preview, and offline modes.
 * Returns structured invoice data or printable HTML.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const headers = getSecurityHeaders();
  const resolvedParams = await params;
  const orderId = resolvedParams.orderId;

  if (!orderId) {
    return NextResponse.json(
      { success: false, message: "Order ID is required." },
      { status: 400, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");

  const [user, staff] = await Promise.all([
    getAuthenticatedCustomer(),
    getStaffOrAdminSession(),
  ]);

  if (!user && !staff) {
    return NextResponse.json(
      { success: false, message: "Authentication required to view invoice." },
      { status: 401, headers },
    );
  }

  interface InvoiceLineItem {
    productId?: string;
    productName: string;
    sku?: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    imageUrl?: string;
  }
  interface InvoicePayload {
    invoiceNumber: string;
    invoiceDate: Date | string;
    orderId: string;
    customerName: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    customerGstin?: string | null;
    companyName?: string | null;
    shippingAddress?: string | null;
    billingAddress?: string | null;
    items: InvoiceLineItem[] | unknown;
    subtotal: number;
    discountAmount: number;
    gstAmount: number;
    shippingCost: number;
    totalAmount: number;
    paymentMethod?: string | null;
    paymentRef?: string | null;
    channel?: string | null;
    storeCode?: string | null;
    salesExecutiveName?: string | null;
  }
  let invoiceData: InvoicePayload | null = null;

  // 1. Try fetching from Prisma Database if configured & available
  if (process.env.DATABASE_URL) {
    try {
      const orderWithRelations = await db.order.findFirst({
        where: {
          OR: [{ id: orderId }, { orderNumber: orderId }],
        },
        include: {
          items: {
            include: { product: { include: { images: true } }, variant: true },
          },
          user: true,
          payment: true,
          invoice: true,
        },
      });

      if (orderWithRelations) {
        if (staff) {
          const isCentralAdmin = hasRequiredRole(
            staff,
            "SUPER_ADMIN",
            "REGIONAL_MANAGER",
          );
          if (!isCentralAdmin) {
            const orderStoreCode = resolveOrderStoreCode(orderWithRelations);
            if (!orderStoreCode || !hasStoreAccess(staff, orderStoreCode)) {
              return NextResponse.json(
                { success: false, message: "Forbidden: cross-store invoice access denied." },
                { status: 403, headers },
              );
            }
          }
        } else if (user && orderWithRelations.userId !== user.id) {
          return NextResponse.json(
            { success: false, message: "Forbidden: invoice belongs to another customer." },
            { status: 403, headers },
          );
        }

        const meta = (orderWithRelations.payment?.gatewayResponse ?? null) as
          | { channel?: string; salesExecutiveName?: string; staffName?: string }
          | null;
        const resolvedStoreCode = resolveOrderStoreCode(orderWithRelations);
        const ordNumUpper = (orderWithRelations.orderNumber || "").toUpperCase();
        const resolvedChannel =
          meta?.channel === "APP" || meta?.channel === "MOBILE_APP" || ordNumUpper.startsWith("APP-")
            ? "Mobile App"
            : orderWithRelations.customerType === "WALK_IN" ||
                meta?.channel === "WALK_IN" ||
                ordNumUpper.startsWith("POS-") ||
                ordNumUpper.startsWith("WI-")
              ? "Walk-in Store"
              : "Website";
        const resolvedExec = meta?.salesExecutiveName || meta?.staffName || null;

        if (orderWithRelations.invoice) {
          invoiceData = {
            ...orderWithRelations.invoice,
            channel: resolvedChannel,
            storeCode: resolvedStoreCode,
            salesExecutiveName: resolvedExec,
          };
        } else {
          const order = orderWithRelations;
          const year = new Date().getFullYear();
          let count = 0;
          try {
            count = await db.invoice.count();
          } catch {}
          const invoiceNumber = `INV-${year}-${String(count + 1).padStart(5, "0")}`;

          const invoiceItems = order.items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            sku: item.productSku,
            quantity: item.quantity,
            unitPrice: item.price,
            lineTotal: item.price * item.quantity,
            imageUrl: item.product.images[0]?.imageUrl || null,
          }));

          const createdInvoice = await db.invoice.create({
            data: {
              invoiceNumber,
              orderId: order.id,
              userId: order.userId,
              customerName: order.user?.name || order.shippingAddress?.split(",")?.[0]?.trim() || "",
              customerEmail: order.user?.email || "customer@prayogindia.com",
              customerPhone: order.user?.phone || "+91 8709789641",
              customerGstin: order.user?.gstin || null,
              companyName: order.user?.companyName || null,
              billingAddress: order.shippingAddress,
              shippingAddress: order.shippingAddress,
              items: invoiceItems,
              subtotal: order.subtotal,
              discountAmount: order.discountAmount,
              couponCode: order.couponCode || null,
              couponDiscount: order.couponDiscount,
              gstBreakup: { igst: order.gstAmount, cgst: 0, sgst: 0 },
              gstAmount: order.gstAmount,
              shippingCost: order.shippingCost,
              totalAmount: order.totalAmount,
              paymentMethod: order.paymentMethod || "cod",
              paymentRef: order.payment?.gatewayPaymentId || "PENDING",
            },
          });

          invoiceData = {
            ...createdInvoice,
            channel: resolvedChannel,
            storeCode: resolvedStoreCode,
            salesExecutiveName: resolvedExec,
          };
        }
      }
    } catch (dbErr) {
      console.warn("Invoice DB fetch failed, falling back to mock/demo data:", dbErr);
    }
  }

  // 2. Fallback to mock / demo order data if database record was not found
  if (!invoiceData) {
    const mockOrder = MOCK_CUSTOMER_ORDERS.find(
      (o) => o.id === orderId || o.orderNumber === orderId
    );

    if (mockOrder) {
      const invNum = `INV-2024-${mockOrder.orderNumber.replace(/[^0-9]/g, "").slice(-4) || "8841"}`;
      const subtotal = mockOrder.subtotal || Math.round(mockOrder.totalAmount / 1.18);
      const gstAmount = mockOrder.gstAmount || Math.round(mockOrder.totalAmount - subtotal);

      invoiceData = {
        invoiceNumber: invNum,
        invoiceDate: new Date(),
        orderId: mockOrder.id,
        customerName: user?.name || "",
        customerEmail: user?.email || "tuxgaming003@gmail.com",
        customerPhone: user?.phone || "+91 87097 89641",
        customerGstin: "20AAECP1234F1Z5",
        companyName: "Prayog Robotics Lab",
        shippingAddress: mockOrder.shippingAddress || "88XM+QV6, Gosaintola, Ranchi, Jharkhand 834001",
        billingAddress: mockOrder.shippingAddress || "88XM+QV6, Gosaintola, Ranchi, Jharkhand 834001",
        items: mockOrder.items.map((it) => ({
          productName: it.name,
          sku: it.sku,
          quantity: it.quantity,
          unitPrice: it.price,
          lineTotal: it.price * it.quantity,
          imageUrl: it.image,
        })),
        subtotal,
        discountAmount: mockOrder.discountAmount || 0,
        gstAmount,
        shippingCost: 0,
        totalAmount: mockOrder.totalAmount,
        paymentMethod: "UPI (Verified)",
        paymentRef: `PAY-PRG-${mockOrder.id.slice(-6).toUpperCase()}`,
      };
    } else {
      // General fallback for placed orders or direct lookup
      invoiceData = {
        invoiceNumber: `INV-2026-${orderId.slice(-4).toUpperCase()}`,
        invoiceDate: new Date(),
        orderId,
        customerName: user?.name || "",
        customerEmail: user?.email || "tuxgaming003@gmail.com",
        customerPhone: user?.phone || "+91 87097 89641",
        customerGstin: "20AAECP1234F1Z5",
        companyName: "Prayog Robotics Lab",
        shippingAddress: "88XM+QV6, Gosaintola, Ranchi, Jharkhand 834001",
        billingAddress: "88XM+QV6, Gosaintola, Ranchi, Jharkhand 834001",
        items: [
          {
            productName: "Arduino UNO R3 Official Rev3 Board (ATmega328P)",
            sku: "PRG-ARD-001-STD",
            quantity: 1,
            unitPrice: 1499,
            lineTotal: 1499,
          },
        ],
        subtotal: 1270,
        discountAmount: 0,
        gstAmount: 229,
        shippingCost: 0,
        totalAmount: 1499,
        paymentMethod: "Online / UPI",
        paymentRef: "PAY-PRG-VERIFIED",
      };
    }
  }

  // 3. Render HTML or JSON response
  if (format === "html" || format === "print") {
    const itemsList = Array.isArray(invoiceData.items)
      ? (invoiceData.items as InvoiceLineItem[])
      : [];
    const logoSrc = getLogoDataUri();
    const storeCodeLower = (invoiceData.storeCode || "ranchi").toLowerCase() as StoreId;
    const storeMeta = STORES[storeCodeLower] || STORES.ranchi;
    const displayChannel = invoiceData.channel || "Website";
    const totalQty = itemsList.reduce((sum, it) => sum + (it.quantity || 1), 0);
    const itemsSubtotal = itemsList.reduce((sum, it) => sum + (it.lineTotal || it.unitPrice * it.quantity), 0);
    const discountAmt = invoiceData.discountAmount || 0;
    const discountPct = discountAmt > 0 && itemsSubtotal > 0 ? Number(((discountAmt / itemsSubtotal) * 100).toFixed(2)) : 0;
    const taxableVal = Math.round(invoiceData.totalAmount / 1.18);
    const gstVal = invoiceData.gstAmount || Math.max(0, invoiceData.totalAmount - taxableVal);
    const cgstVal = Number((gstVal / 2).toFixed(2));
    const sgstVal = Number((gstVal - cgstVal).toFixed(2));
    const amountWords = numberToIndianWords(invoiceData.totalAmount);
    const formattedInvDate = new Date(invoiceData.invoiceDate).toLocaleString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const cleanAddr =
      invoiceData.shippingAddress &&
      !invoiceData.shippingAddress.startsWith("[") &&
      !invoiceData.shippingAddress.toLowerCase().includes("walk-in counter")
        ? invoiceData.shippingAddress
        : "";
    const placeOfSupplyMap: Record<string, string> = {
      patna: "Bihar (10)",
      ranchi: "Jharkhand (20)",
      delhi: "Delhi (07)",
      mumbai: "Maharashtra (27)",
    };
    const placeOfSupply = placeOfSupplyMap[storeCodeLower] || "India";
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Tax Invoice - ${invoiceData.invoiceNumber}</title>
  <style>
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 28px auto; max-width: 820px; padding: 0 20px; color: #1e293b; line-height: 1.45; font-size: 12px; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; gap: 16px; }
    .logo-container { position: relative; display: inline-block; height: 44px; margin-bottom: 6px; }
    .logo-container .pill-bg { position: absolute; background: #0F172A; border-radius: 9999px; left: 17.0%; top: 68.2%; width: 67.2%; height: 23.9%; pointer-events: none; }
    .logo-container img { height: 44px; width: auto; position: relative; z-index: 2; display: block; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 18px 0; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; }
    .meta-title { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.6px; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; border: 1px solid #cbd5e1; }
    th { background: #0f172a; color: #fff; text-align: left; padding: 8px 10px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; border-right: 1px solid rgba(255,255,255,0.15); }
    td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; }
    .bottom-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 16px; padding-top: 14px; border-top: 1px solid #e2e8f0; }
    .totals-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; }
    .totals-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 12px; }
    .totals-row.sub { font-size: 11px; color: #475569; }
    .totals-row.grand { font-size: 15px; font-weight: 900; border-top: 2px solid #cbd5e1; margin-top: 6px; padding-top: 8px; color: #0f172a; }
    @media print { .no-print { display: none !important; } body { margin: 0; padding: 10px; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 18px; display: flex; gap: 10px;">
    <button onclick="window.print()" style="background: #0f172a; color: white; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12px;">Print / Download Invoice</button>
    <button onclick="window.close()" style="background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12px;">Close</button>
  </div>
  <div class="header">
    <div>
      <div class="logo-container">
        <div class="pill-bg" aria-hidden="true"></div>
        <img src="${logoSrc}" alt="Prayog India - The World of Robotics" />
      </div>
      <div style="font-size: 11px; color: #475569; max-width: 380px; text-transform: uppercase;">${storeMeta.address || "Prayog India Mechatronics Pvt Ltd, Ranchi, Jharkhand"}</div>
      <div style="font-size: 11px; color: #1e293b; font-family: monospace; margin-top: 3px;"><strong>Phone:</strong> +91 ${storeMeta.phone || "8709789641"} &nbsp;&nbsp; <strong>GSTIN:</strong> 20ALEPH2363L1ZE</div>
    </div>
    <div style="text-align: right;">
      <div style="font-size: 20px; font-weight: 900; color: #0f172a; letter-spacing: -0.3px;">TAX INVOICE</div>
      <div style="font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #64748b;">Original for Recipient</div>
      <div style="margin-top: 8px;"><strong>Invoice No:</strong> <span style="font-family: monospace;">${invoiceData.invoiceNumber}</span></div>
      <div><strong>Date:</strong> <span style="font-family: monospace;">${formattedInvDate}</span></div>
    </div>
  </div>

  <div class="meta-grid">
    <div>
      <div class="meta-title">Bill To</div>
      <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${invoiceData.customerName}</div>
      ${invoiceData.companyName ? `<div style="font-weight: 600; color: #1e293b;">${invoiceData.companyName}</div>` : ""}
      ${invoiceData.customerPhone ? `<div style="font-family: monospace;">Mobile: ${invoiceData.customerPhone}</div>` : ""}
      ${invoiceData.customerEmail ? `<div style="color: #475569;">Email: ${invoiceData.customerEmail}</div>` : ""}
      ${invoiceData.customerGstin ? `<div style="font-family: monospace; font-weight: 600;">GSTIN: ${invoiceData.customerGstin}</div>` : ""}
      ${cleanAddr ? `<div style="color: #475569; margin-top: 3px;">${cleanAddr}</div>` : ""}
    </div>
    <div style="text-align: right;">
      <div class="meta-title">Store &amp; Supply Details</div>
      <div><strong>Channel:</strong> ${displayChannel}</div>
      <div><strong>Store:</strong> ${storeMeta.name} (${storeCodeLower.toUpperCase()})</div>
      <div><strong>Place of Supply:</strong> ${placeOfSupply}</div>
      ${invoiceData.salesExecutiveName ? `<div><strong>Sales Executive:</strong> ${invoiceData.salesExecutiveName}</div>` : ""}
      <div><strong>Order Ref:</strong> <span style="font-family: monospace;">${invoiceData.orderId}</span></div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="text-align: center; width: 34px;">#</th>
        <th>Item Description</th>
        <th style="text-align: center; width: 65px;">HSN</th>
        <th style="text-align: center; width: 70px;">Qty</th>
        <th style="text-align: right; width: 85px;">Rate</th>
        <th style="text-align: right; width: 85px;">Discount</th>
        <th style="text-align: right; width: 95px;">Total</th>
      </tr>
    </thead>
    <tbody>
      ${itemsList
        .map((item, idx) => {
          const qty = item.quantity || 1;
          const total = item.lineTotal || item.unitPrice * qty;
          const propDisc = discountAmt > 0 && itemsSubtotal > 0 ? Number(((total / itemsSubtotal) * discountAmt).toFixed(2)) : 0;
          return `<tr>
        <td style="text-align: center; color: #64748b; font-family: monospace;">${idx + 1}</td>
        <td><strong>${item.productName}</strong>${item.sku ? `<div style="font-size: 10px; color: #64748b; font-family: monospace;">SKU: ${item.sku}</div>` : ""}</td>
        <td style="text-align: center; font-family: monospace; color: #475569;">8542</td>
        <td style="text-align: center; font-family: monospace;">${qty} NOS</td>
        <td style="text-align: right; font-family: monospace;">₹${item.unitPrice.toLocaleString("en-IN")}</td>
        <td style="text-align: right; font-family: monospace; color: ${propDisc > 0 ? "#047857" : "#64748b"};">${propDisc > 0 ? `-₹${propDisc.toLocaleString("en-IN")}` : "₹0.00"}</td>
        <td style="text-align: right; font-family: monospace; font-weight: 700;">₹${total.toLocaleString("en-IN")}</td>
      </tr>`;
        })
        .join("")}
      <tr style="background: #f8fafc; font-weight: 700; border-top: 2px solid #cbd5e1;">
        <td></td>
        <td>Total</td>
        <td></td>
        <td style="text-align: center; font-family: monospace;">${totalQty} NOS</td>
        <td></td>
        <td style="text-align: right; font-family: monospace; color: #047857;">${discountAmt > 0 ? `-₹${discountAmt.toLocaleString("en-IN")}` : "₹0"}</td>
        <td style="text-align: right; font-family: monospace;">₹${itemsSubtotal.toLocaleString("en-IN")}</td>
      </tr>
    </tbody>
  </table>

  <div class="bottom-grid">
    <div>
      <div class="meta-title">Invoice Amount In Words</div>
      <div style="font-weight: 700; color: #0f172a; text-transform: capitalize; margin-bottom: 14px;">${amountWords}</div>
      <div class="meta-title" style="padding-top: 10px; border-top: 1px solid #f1f5f9;">Terms &amp; Declaration</div>
      <ul style="margin: 4px 0 14px 16px; padding: 0; font-size: 10px; color: #64748b; line-height: 1.5;">
        <li>Goods once sold can be exchanged within 7 days in original sealed condition.</li>
        <li>All hardware components carry standard manufacturer / store warranty as applicable.</li>
        <li>This is an official computer-generated GST tax invoice.</li>
      </ul>
      <div style="padding-top: 10px; border-top: 1px solid #f1f5f9;">
        <div class="meta-title">For Prayog India Mechatronics Pvt Ltd</div>
        <div style="font-weight: 600; color: #334155; margin-top: 12px;">Authorized Signatory</div>
      </div>
    </div>
    <div class="totals-box">
      <div class="totals-row"><span>Items Subtotal</span><span style="font-family: monospace; font-weight: 600;">₹${itemsSubtotal.toLocaleString("en-IN")}</span></div>
      ${invoiceData.shippingCost > 0 ? `<div class="totals-row"><span>Shipping &amp; Delivery</span><span style="font-family: monospace; font-weight: 600;">₹${invoiceData.shippingCost.toLocaleString("en-IN")}</span></div>` : ""}
      <div class="totals-row"><span>Discount ${discountPct > 0 ? `(${discountPct}%)` : ""}</span><span style="font-family: monospace; font-weight: 600; color: ${discountAmt > 0 ? "#047857" : "#64748b"};">${discountAmt > 0 ? `-₹${discountAmt.toLocaleString("en-IN")}` : "₹0.00"}</span></div>
      <div style="border-top: 1px solid #e2e8f0; margin: 6px 0; padding-top: 6px;">
        <div class="totals-row sub"><span>Taxable Value</span><span style="font-family: monospace;">₹${taxableVal.toLocaleString("en-IN")}</span></div>
        <div class="totals-row sub"><span>CGST (9%)</span><span style="font-family: monospace;">₹${cgstVal.toLocaleString("en-IN")}</span></div>
        <div class="totals-row sub"><span>SGST (9%)</span><span style="font-family: monospace;">₹${sgstVal.toLocaleString("en-IN")}</span></div>
      </div>
      <div class="totals-row grand"><span>GRAND TOTAL</span><span style="font-family: monospace;">₹${invoiceData.totalAmount.toLocaleString("en-IN")}</span></div>
      <div style="border-top: 1px solid #e2e8f0; margin-top: 8px; padding-top: 8px;">
        <div class="totals-row"><span>Payment Method</span><span style="font-family: monospace; font-weight: 700;">${(invoiceData.paymentMethod || "Online").toUpperCase()}</span></div>
        <div class="totals-row"><span>Payment Ref</span><span style="font-family: monospace;">${invoiceData.paymentRef || "N/A"}</span></div>
      </div>
    </div>
  </div>
  <script>
    if (window.location.search.includes('print=true')) {
      window.onload = () => window.print();
    }
  </script>
</body>
</html>`;
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  return NextResponse.json({ success: true, data: invoiceData });
}
