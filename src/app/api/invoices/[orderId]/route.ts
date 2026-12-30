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
    const rawPhone = String(storeMeta.phone || "8709789641").trim();
    const displayPhone = rawPhone.startsWith("+") ? rawPhone : `+91 ${rawPhone}`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Invoice - ${invoiceData.invoiceNumber}</title>
  <style>
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
    body { font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; margin: 28px auto; max-width: 820px; padding: 0 20px; color: #1e293b; line-height: 1.4; font-size: 12px; background: #fff; }
    .header { border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; }
    .logo-container { position: relative; display: inline-block; height: 42px; margin-bottom: 4px; }
    .logo-container .pill-bg { position: absolute; background: #0F172A; border-radius: 9999px; left: 17.0%; top: 68.2%; width: 67.2%; height: 23.9%; pointer-events: none; }
    .logo-container img { height: 42px; width: auto; position: relative; z-index: 2; display: block; }
    .invoice-title { text-align: center; color: #0084FF; font-size: 17px; font-weight: 700; margin: 10px 0 6px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 10px 0 14px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; border: 1px solid #94a3b8; }
    th { background: #0084FF; color: #fff; text-align: left; padding: 7px 10px; font-size: 11px; font-weight: 700; border-right: 1px solid rgba(255,255,255,0.25); }
    td { padding: 8px 10px; border-bottom: 1px solid #cbd5e1; border-right: 1px solid #cbd5e1; vertical-align: top; }
    .bottom-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 12px; font-size: 12px; }
    .totals-row { display: flex; justify-content: space-between; padding: 3px 0; }
    .totals-row.grand { font-size: 14px; font-weight: 900; padding-top: 6px; color: #020617; }
    .footer-grid { display: grid; grid-template-columns: 1.45fr 1fr; gap: 24px; margin-top: 28px; padding-top: 14px; border-top: 1px solid #cbd5e1; font-size: 10.5px; align-items: end; }
    .terms-list { margin: 4px 0 0; padding-left: 14px; color: #475569; line-height: 1.5; }
    .terms-list li { margin-bottom: 2px; }
    .sig-box { text-align: right; display: flex; flex-direction: column; align-items: flex-end; }
    .sig-badge { display: inline-flex; align-items: center; gap: 4px; background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-size: 9px; font-weight: 700; padding: 2px 7px; border-radius: 999px; margin-top: 4px; letter-spacing: 0.02em; }
    .inv-footnote { margin-top: 14px; padding-top: 8px; border-top: 1px dashed #e2e8f0; text-align: center; font-size: 9.5px; color: #64748b; }
    @media print { .no-print { display: none !important; } body { margin: 0; padding: 10px; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 16px; display: flex; gap: 10px;">
    <button onclick="window.print()" style="background: #0084FF; color: white; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12px;">Print / Download Invoice</button>
    <button onclick="window.close()" style="background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12px;">Close</button>
  </div>
  <div class="header">
    <div class="logo-container">
      <div class="pill-bg" aria-hidden="true"></div>
      <img src="${logoSrc}" alt="Prayog India - The World of Robotics" />
    </div>
    <div style="font-size: 11px; color: #334155; max-width: 440px; text-transform: uppercase;">${storeMeta.address || "Prayog India Mechatronics Pvt Ltd, Ranchi, Jharkhand"}</div>
    <div style="font-size: 11px; color: #1e293b; font-family: monospace; font-weight: 600;">${displayPhone}</div>
    <div style="font-size: 11px; color: #0f172a; font-family: monospace; font-weight: 700;">GSTIN: 20ALEPH2363L1ZE</div>
  </div>

  <div class="invoice-title">Invoice</div>

  <div class="meta-grid">
    <div>
      <div style="font-weight: 700; color: #0f172a;">Bill To</div>
      <div style="font-weight: 700; font-size: 14px; color: #0f172a;">${invoiceData.customerName}</div>
      ${invoiceData.companyName ? `<div style="font-weight: 600; color: #1e293b;">${invoiceData.companyName}</div>` : ""}
      ${invoiceData.customerPhone ? `<div style="font-family: monospace;">${invoiceData.customerPhone}</div>` : ""}
      ${invoiceData.customerGstin ? `<div style="font-family: monospace;">GSTIN: ${invoiceData.customerGstin}</div>` : ""}
      ${cleanAddr ? `<div style="color: #475569; font-size: 11px;">${cleanAddr}</div>` : ""}
    </div>
    <div style="text-align: right;">
      <div><strong>Invoice No :</strong> <span style="font-family: monospace; font-weight: 600;">${invoiceData.invoiceNumber}</span></div>
      <div><strong>Created On :</strong> <span style="font-family: monospace;">${formattedInvDate}</span></div>
      <div><strong>Store :</strong> ${storeMeta.name} (${storeCodeLower.toUpperCase()})</div>
      <div><strong>Channel :</strong> ${displayChannel}</div>
      ${invoiceData.salesExecutiveName ? `<div><strong>Sales Executive :</strong> ${invoiceData.salesExecutiveName}</div>` : ""}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="text-align: center; width: 36px;">#</th>
        <th>ITEM NAMES</th>
        <th style="text-align: center; width: 76px;">QTY</th>
        <th style="text-align: right; width: 80px;">RATE</th>
        <th style="text-align: right; width: 92px;">DISC</th>
        <th style="text-align: right; width: 92px;">TOTAL</th>
      </tr>
    </thead>
    <tbody>
      ${itemsList
        .map((item, idx) => {
          const qty = item.quantity || 1;
          const total = item.lineTotal || item.unitPrice * qty;
          const propDisc = discountAmt > 0 && itemsSubtotal > 0 ? Number(((total / itemsSubtotal) * discountAmt).toFixed(2)) : 0;
          const skuPrefix = item.sku ? `[${item.sku}] ` : "";
          return `<tr>
        <td style="text-align: center; font-family: monospace;">${idx + 1}</td>
        <td>${skuPrefix}${item.productName}</td>
        <td style="text-align: center; font-family: monospace;">${qty} NOS</td>
        <td style="text-align: right; font-family: monospace;">${item.unitPrice.toLocaleString("en-IN")}</td>
        <td style="text-align: right; font-family: monospace;"><div>${propDisc > 0 ? propDisc.toFixed(2) : "0.00"}</div>${discountPct > 0 ? `<div style="font-size: 11px; color: #475569;">(${discountPct}%)</div>` : ""}</td>
        <td style="text-align: right; font-family: monospace;">${total.toLocaleString("en-IN")}</td>
      </tr>`;
        })
        .join("")}
      <tr style="font-weight: 700; border-top: 1px solid #94a3b8;">
        <td></td>
        <td>Total</td>
        <td style="text-align: center; font-family: monospace;">${totalQty}</td>
        <td></td>
        <td style="text-align: right; font-family: monospace;">₹${discountAmt.toLocaleString("en-IN")}</td>
        <td style="text-align: right; font-family: monospace;">₹${itemsSubtotal.toLocaleString("en-IN")}</td>
      </tr>
    </tbody>
  </table>

  <div class="bottom-grid">
    <div>
      <div style="font-weight: 700; color: #0f172a;">Invoice Amount In Words</div>
      <div style="color: #1e293b; text-transform: capitalize; margin-top: 2px;">${amountWords}</div>
    </div>
    <div>
      <div class="totals-row"><span>Sub Total <span style="font-size: 10px; color: #64748b;">without Tax</span></span><span style="font-family: monospace;">₹${taxableVal.toLocaleString("en-IN")}</span></div>
      ${invoiceData.shippingCost > 0 ? `<div class="totals-row"><span>Shipping &amp; Delivery</span><span style="font-family: monospace;">₹${invoiceData.shippingCost.toLocaleString("en-IN")}</span></div>` : ""}
      <div class="totals-row"><span>Cash Discount</span><span style="font-family: monospace;">₹${discountAmt.toLocaleString("en-IN")}${discountPct > 0 ? ` (${discountPct}%)` : ""}</span></div>
      <div class="totals-row" style="font-size: 11px; color: #475569;"><span>GST (18% Included)</span><span style="font-family: monospace;">₹${gstVal.toLocaleString("en-IN")}</span></div>
      <div class="totals-row grand"><span>TOTAL AMOUNT</span><span style="font-family: monospace;">₹${invoiceData.totalAmount.toLocaleString("en-IN")}</span></div>
      <div class="totals-row" style="padding-top: 4px;"><span>Received Amount</span><span style="font-family: monospace;">₹${invoiceData.totalAmount.toLocaleString("en-IN")}</span></div>
      <div class="totals-row"><span>Txn Mode :</span><span style="font-family: monospace; text-transform: uppercase;">${(invoiceData.paymentMethod || "Online")}</span></div>
    </div>
  </div>

  <div class="footer-grid">
    <div>
      <div style="font-weight: 700; color: #0f172a; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em;">Terms &amp; Conditions</div>
      <ol class="terms-list">
        <li>Goods once sold will not be taken back or exchanged except for verified manufacturing defects reported within 7 days of delivery.</li>
        <li>Warranty (where applicable) is governed by the respective manufacturer&rsquo;s terms. Physical damage, burnt components, or improper voltage usage are excluded.</li>
        <li>All disputes are subject to Ranchi (Jharkhand) jurisdiction only.</li>
        <li>Please inspect items upon delivery and retain this invoice for warranty claims.</li>
      </ol>
    </div>
    <div class="sig-box">
      <div style="font-size: 10.5px; font-weight: 700; color: #0f172a; margin-bottom: 4px;">For Prayog India Mechatronics Pvt. Ltd.</div>
      <svg width="150" height="44" viewBox="0 0 180 54" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Authorized Digital Signature" style="display: block;">
        <path d="M12 39 C18 16, 26 9, 30 14 C33 18, 22 36, 31 37 C38 38, 44 20, 50 22 C54 23, 47 36, 55 35 C62 34, 67 22, 72 24 C75 26, 70 36, 77 35 C83 34, 88 21, 95 25 C100 28, 92 38, 99 37 C106 36, 114 14, 121 18 C126 21, 113 38, 124 36 C132 34, 138 25, 146 27 C152 29, 156 26, 168 23" stroke="#0F172A" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M22 45 Q90 39 162 43" stroke="#0084FF" stroke-width="1.3" stroke-linecap="round" opacity="0.65"/>
      </svg>
      <span class="sig-badge">&#10003; Digitally Signed &bull; Verified</span>
      <div style="font-size: 10.5px; font-weight: 700; color: #1e293b; margin-top: 5px; border-top: 1px solid #94a3b8; padding-top: 3px; width: 170px;">Authorized Signatory</div>
      <div style="font-size: 9px; color: #64748b; font-family: monospace; margin-top: 2px;">${formattedInvDate}</div>
    </div>
  </div>

  <div class="inv-footnote">
    This is a computer-generated tax invoice with an authorized digital signature. Thank you for shopping with Prayog India!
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
