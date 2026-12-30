import { numberToIndianWords } from "@/lib/numberToWords";

export interface PrintableQuotation {
  quoteNumber: string;
  institutionType?: string;
  companyName: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  gstin?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  status: string;
  subtotal: number;
  discountAmount?: number;
  taxRate?: number;
  taxAmount?: number;
  shippingCharge?: number;
  grandTotal: number;
  notes?: string | null;
  terms?: string | null;
  createdAt: string;
  validUntil: string;
  store?: {
    name?: string;
    code?: string;
    city?: string;
  } | null;
  items: Array<{
    productName: string;
    productSku: string;
    description?: string;
    quantity: number;
    unitPrice: number;
    discountPct?: number;
    total: number;
  }>;
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseItemDescsMeta(docNotes?: string | null): Record<string, string> {
  if (!docNotes) return {};
  const m = docNotes.match(/<!--ITEM_DESCS:([\s\S]*?)-->/);
  if (!m || !m[1]) return {};
  try {
    const parsed = JSON.parse(m[1]);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function stripQuotationMetaNotes(docNotes?: string | null): string {
  if (!docNotes) return "";
  return docNotes.replace(/\n?<!--ITEM_DESCS:[\s\S]*?-->/g, "").trim();
}

export function openPrintableQuotationPdf(q: PrintableQuotation): void {
  const descMap = parseItemDescsMeta(q.notes);
  const cleanNotes = stripQuotationMetaNotes(q.notes);
  const totalQty = (q.items || []).reduce((s, it) => s + (it.quantity || 1), 0);
  const discountAmt = Number(q.discountAmount || 0);
  const itemsSubtotal = (q.items || []).reduce(
    (s, it) => s + Number(it.total ?? it.unitPrice * (it.quantity || 1)),
    0,
  );
  const taxRate = Number(q.taxRate ?? 18);
  const taxAmount = Number(q.taxAmount || 0);
  const shippingCharge = Number(q.shippingCharge || 0);
  const grandTotal = Number(q.grandTotal || 0);
  const amountWords = numberToIndianWords(Math.round(grandTotal));
  const createdStr = new Date(q.createdAt).toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const validStr = new Date(q.validUntil).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const logoSrc = `${origin}/images/prayog-logo.png`;
  const addressLine = q.shippingAddress || q.billingAddress || "";
  const storeName = q.store?.name || "Prayog India";
  const storeCode = (q.store?.code || "").toUpperCase();

  const rowsHtml = (q.items || [])
    .map((it, idx) => {
      const qty = it.quantity || 1;
      const lineRaw = Number(it.unitPrice || 0) * qty;
      const lineTotal = Number(it.total ?? lineRaw);
      const lineDisc = Math.max(0, lineRaw - lineTotal);
      const skuKey = (it.productSku || "").trim().toLowerCase();
      const nameKey = (it.productName || "").trim().toLowerCase();
      const desc =
        (it.description || "").trim() ||
        (skuKey && skuKey !== "prg-custom" ? descMap[skuKey] : "") ||
        descMap[nameKey] ||
        "";

      return `<tr>
        <td style="text-align:center;font-family:monospace;">${idx + 1}</td>
        <td>
          <div>${it.productSku ? `[${escapeHtml(it.productSku)}] ` : ""}${escapeHtml(it.productName)}</div>
          ${desc ? `<div style="font-size:10px;color:#64748b;margin-top:3px;line-height:1.35;">${escapeHtml(desc)}</div>` : ""}
        </td>
        <td style="text-align:center;font-family:monospace;">${qty} NOS</td>
        <td style="text-align:right;font-family:monospace;">${Number(it.unitPrice || 0).toLocaleString("en-IN")}</td>
        <td style="text-align:right;font-family:monospace;">
          <div>${lineDisc > 0 ? lineDisc.toFixed(2) : "0.00"}</div>
          ${(it.discountPct || 0) > 0 ? `<div style="font-size:9.5px;color:#64748b;">(${it.discountPct}%)</div>` : ""}
        </td>
        <td style="text-align:right;font-family:monospace;">${lineTotal.toLocaleString("en-IN")}</td>
      </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quotation - ${escapeHtml(q.quoteNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1e293b; font-size: 12px; line-height: 1.45; margin: 0 auto; max-width: 820px; padding: 24px 20px; background: #fff; }
    .no-print { display: flex; gap: 10px; margin-bottom: 16px; }
    .header { border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; }
    .logo-container { position: relative; display: inline-block; height: 42px; margin-bottom: 4px; }
    .logo-container .pill-bg { position: absolute; background: #0F172A; border-radius: 9999px; left: 17.0%; top: 68.2%; width: 67.2%; height: 23.9%; pointer-events: none; }
    .logo-container img { height: 42px; width: auto; position: relative; z-index: 2; display: block; }
    .title { text-align: center; color: #0084FF; font-size: 17px; font-weight: 700; margin: 12px 0; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 12px 0 16px; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #94a3b8; page-break-inside: auto; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th { background: #0084FF; color: #fff; padding: 7px 9px; font-size: 11px; text-align: left; border-right: 1px solid rgba(255,255,255,0.25); }
    td { padding: 8px 9px; border-bottom: 1px solid #cbd5e1; border-right: 1px solid #cbd5e1; vertical-align: top; }
    .bottom { display: grid; grid-template-columns: 1.2fr 1fr; gap: 24px; margin-top: 16px; break-inside: avoid; page-break-inside: avoid; }
    .row { display: flex; justify-content: space-between; padding: 3px 0; }
    .grand { font-size: 14px; font-weight: 900; color: #020617; margin-top: 6px; padding-top: 4px; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; font-size: 10.5px; color: #64748b; break-inside: avoid; }
    @media print { .no-print { display: none !important; } body { padding: 0; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()" style="background:#003E7E;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;font-size:12px;cursor:pointer;">Print / Save PDF</button>
    <button onclick="window.close()" style="background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;padding:8px 16px;border-radius:8px;font-weight:600;font-size:12px;cursor:pointer;">Close</button>
  </div>
  <div class="header">
    <div class="logo-container">
      <div class="pill-bg" aria-hidden="true"></div>
      <img src="${logoSrc}" alt="Prayog India - The World of Robotics" />
    </div>
    <div style="font-size:11px;color:#334155;max-width:460px;text-transform:uppercase;">PLOT 42, TECH INNOVATION CORRIDOR, MAIN ROAD, RANCHI, JH - 834001</div>
    <div style="font-size:11px;color:#1e293b;font-family:monospace;font-weight:600;">+91 98765 43210</div>
    <div style="font-size:11px;font-family:monospace;font-weight:700;color:#0f172a;">GSTIN: 20ALEPH2363L1ZE</div>
  </div>
  <div class="title">Quotation</div>
  <div class="meta">
    <div>
      <div style="font-weight:700;">Bill To</div>
      <div style="font-size:14px;font-weight:700;">${escapeHtml(q.companyName)}</div>
      ${q.customerName ? `<div>Attn: ${escapeHtml(q.customerName)}</div>` : ""}
      ${q.customerPhone ? `<div style="font-family:monospace;">${escapeHtml(q.customerPhone)}</div>` : ""}
      ${q.customerEmail ? `<div style="color:#475569;">${escapeHtml(q.customerEmail)}</div>` : ""}
      ${q.gstin ? `<div style="font-family:monospace;">GSTIN: ${escapeHtml(q.gstin)}</div>` : ""}
      ${addressLine ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(addressLine)}</div>` : ""}
    </div>
    <div style="text-align:right;">
      <div><strong>Quotation No :</strong> <span style="font-family:monospace;font-weight:600;">${escapeHtml(q.quoteNumber)}</span></div>
      <div><strong>Created On :</strong> <span style="font-family:monospace;">${escapeHtml(createdStr)}</span></div>
      <div><strong>Valid Until :</strong> <span style="font-family:monospace;">${escapeHtml(validStr)}</span></div>
      <div><strong>Store :</strong> ${escapeHtml(storeName)}${storeCode ? ` (${escapeHtml(storeCode)})` : ""}</div>
      <div><strong>Channel :</strong> B2B Institutional</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:36px;text-align:center;">#</th>
        <th>ITEM NAMES</th>
        <th style="width:76px;text-align:center;">QTY</th>
        <th style="width:82px;text-align:right;">RATE</th>
        <th style="width:84px;text-align:right;">DISC</th>
        <th style="width:92px;text-align:right;">TOTAL</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr style="font-weight:700;border-top:1px solid #94a3b8;">
        <td></td>
        <td>Total</td>
        <td style="text-align:center;font-family:monospace;">${totalQty}</td>
        <td></td>
        <td style="text-align:right;font-family:monospace;">₹${discountAmt.toLocaleString("en-IN")}</td>
        <td style="text-align:right;font-family:monospace;">₹${itemsSubtotal.toLocaleString("en-IN")}</td>
      </tr>
    </tbody>
  </table>
  <div class="bottom">
    <div>
      <div style="font-weight:700;">Quotation Amount In Words</div>
      <div style="text-transform:capitalize;margin-top:2px;">${escapeHtml(amountWords)}</div>
      ${cleanNotes ? `<div style="margin-top:10px;font-size:11px;color:#475569;"><strong>Notes:</strong> ${escapeHtml(cleanNotes)}</div>` : ""}
      ${q.terms ? `<div style="margin-top:10px;font-size:11px;color:#475569;"><strong>Terms &amp; Conditions</strong><div style="white-space:pre-line;margin-top:2px;">${escapeHtml(q.terms)}</div></div>` : ""}
    </div>
    <div>
      <div class="row"><span>Sub Total <span style="font-size:10px;color:#64748b;">without Tax</span></span><span style="font-family:monospace;">₹${Number(q.subtotal || 0).toLocaleString("en-IN")}</span></div>
      <div class="row"><span>Cash Discount</span><span style="font-family:monospace;">₹${discountAmt.toLocaleString("en-IN")}</span></div>
      <div class="row" style="font-size:11px;color:#475569;"><span>GST (${taxRate}%)</span><span style="font-family:monospace;">₹${taxAmount.toLocaleString("en-IN")}</span></div>
      ${shippingCharge > 0 ? `<div class="row"><span>Freight / Shipping</span><span style="font-family:monospace;">₹${shippingCharge.toLocaleString("en-IN")}</span></div>` : ""}
      <div class="row grand"><span>TOTAL AMOUNT</span><span style="font-family:monospace;">₹${grandTotal.toLocaleString("en-IN")}</span></div>
    </div>
  </div>
  <div class="footer">
    <div>
      <div style="font-weight:600;color:#334155;">Prayog India — ${escapeHtml(storeName)}</div>
      <div>This is a computer-generated quotation.</div>
    </div>
    <div style="text-align:right;">
      <div style="font-weight:700;color:#0f172a;">For Prayog India</div>
      <div style="margin-top:22px;">Authorized Signatory</div>
    </div>
  </div>
</body>
</html>`;

  const win = window.open("", "_blank", "width=920,height=780");
  if (!win) {
    alert("Please allow pop-ups in your browser to print or save the PDF.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
