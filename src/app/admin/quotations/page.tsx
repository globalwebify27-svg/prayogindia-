"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  FileText,
  Plus,
  Printer,
  Send,
  CheckCircle2,
  Trash2,
  Search,
  Eye,
  RefreshCw,
  ShoppingBag,
  ExternalLink,
  Pencil,
  Save,
  X,
  History,
  GitCompare,
  ShieldCheck,
  MoreHorizontal,
  ArrowLeft,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { PRODUCTS, Product } from "@/data/mockData";
import {
  RequestStockFreezeModal,
  type StockFreezeQuotationInput,
} from "@/components/b2b/RequestStockFreezeModal";
import { PrayogLogo } from "@/components/PrayogLogo";
import { numberToIndianWords } from "@/lib/numberToWords";
import { STORES, StoreId } from "@/data/storeConfig";
import {
  useQuotationStream,
  type QuotationStreamEvent,
} from "@/hooks/useQuotationStream";

export type DocStage =
  | "DRAFT"
  | "REQUESTED"
  | "UNDER_REVIEW"
  | "SENT"
  | "VIEWED"
  | "NEGOTIATION"
  | "REVISED"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "CONVERTED"
  | "CANCELLED";

export type DocumentPhase = "QUOTE" | "PROFORMA" | "INVOICE";

export interface QuotationItem {
  id?: string;
  productId?: string;
  productName: string;
  productSku: string;
  description?: string;
  productLink?: string;
  unitPrice: number;
  quantity: number;
  discountPct: number;
  taxRate?: number;
  total?: number;
}

export interface QuotationRevisionRecord {
  id: string;
  revisionNumber: number;
  snapshotJson: string;
  changedByRole: string;
  changedById?: string | null;
  changedByName?: string | null;
  changeNotes?: string | null;
  isApproved?: boolean;
  subtotal?: number | null;
  discountAmount?: number | null;
  taxAmount?: number | null;
  grandTotal?: number | null;
  createdAt: string;
}

export interface ProformaInvoiceRecord {
  id: string;
  proformaNumber: string;
  quotationId: string;
  revisionId?: string | null;
  revisionNumber?: number | null;
  status: "DRAFT" | "ISSUED" | "SENT" | "PAID" | "CANCELLED";
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  shippingCharge: number;
  grandTotal: number;
  validUntil?: string | null;
  terms?: string | null;
  issuedAt?: string;
  sentAt?: string | null;
  paidAt?: string | null;
  createdByName?: string | null;
  createdAt: string;
}

export interface TaxInvoiceRecord {
  id: string;
  invoiceNumber: string;
  quotationId?: string | null;
  revisionId?: string | null;
  proformaInvoiceId?: string | null;
  status: "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED";
  paidAmount?: number;
  totalAmount: number;
  createdByName?: string | null;
  createdAt: string;
}

export interface QuotationDoc {
  id: string;
  quoteNumber: string;
  salesExecutive?: {
    id: string;
    name: string;
    username: string;
    role: string;
  } | null;
  storeId?: string;
  store?: { id: string; name: string; code: string; city: string };
  institutionType: string;
  companyName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  gstin?: string;
  billingAddress?: string;
  shippingAddress?: string;
  status: DocStage;
  createdAt: string;
  updatedAt?: string;
  validUntil: string;
  items: QuotationItem[];
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  shippingCharge: number;
  grandTotal: number;
  notes?: string;
  terms?: string;
  adminNotes?: string;
  customerFeedback?: string;
  convertedAt?: string;
  approvedRevisionId?: string | null;
  order?: {
    id: string;
    orderNumber: string;
    status: string;
    totalAmount: number;
    invoice?: {
      id?: string;
      invoiceNumber: string;
      status?: string;
      paidAmount?: number;
      totalAmount?: number;
      createdAt?: string;
    } | null;
  };
  revisions?: QuotationRevisionRecord[];
  proformaInvoices?: ProformaInvoiceRecord[];
  invoices?: TaxInvoiceRecord[];
}

function getActiveProforma(doc: QuotationDoc): ProformaInvoiceRecord | null {
  if (!Array.isArray(doc.proformaInvoices) || doc.proformaInvoices.length === 0) {
    return null;
  }
  return (
    doc.proformaInvoices.find((pi) => pi.status !== "CANCELLED") ||
    doc.proformaInvoices[0]
  );
}

function getActiveTaxInvoice(doc: QuotationDoc): TaxInvoiceRecord | null {
  if (Array.isArray(doc.invoices) && doc.invoices.length > 0) {
    return (
      doc.invoices.find((inv) => inv.status !== "CANCELLED") || doc.invoices[0]
    );
  }
  if (doc.order?.invoice?.invoiceNumber) {
    return {
      id: doc.order.invoice.id || doc.order.id,
      invoiceNumber: doc.order.invoice.invoiceNumber,
      status:
        (doc.order.invoice.status as TaxInvoiceRecord["status"]) || "ISSUED",
      paidAmount: doc.order.invoice.paidAmount ?? 0,
      totalAmount: doc.order.invoice.totalAmount ?? doc.grandTotal,
      createdAt: doc.order.invoice.createdAt || doc.convertedAt || doc.createdAt,
    };
  }
  return null;
}

function getDefaultPhaseForStatus(
  status: DocStage,
  doc?: QuotationDoc,
): DocumentPhase {
  if (status === "CONVERTED" || (doc && getActiveTaxInvoice(doc))) {
    return "INVOICE";
  }
  if (status === "ACCEPTED" || (doc && getActiveProforma(doc))) {
    return "PROFORMA";
  }
  return "QUOTE";
}

function getProformaNumber(quoteNumber: string, doc?: QuotationDoc): string {
  const activePi = doc ? getActiveProforma(doc) : null;
  if (activePi?.proformaNumber) return activePi.proformaNumber;
  if (quoteNumber.includes("-QT-")) {
    return quoteNumber.replace("-QT-", "-PI-");
  }
  return `PI-${quoteNumber}`;
}

function getInvoiceNumberDisplay(doc: QuotationDoc): string {
  const activeInv = getActiveTaxInvoice(doc);
  if (activeInv?.invoiceNumber) {
    return activeInv.invoiceNumber;
  }
  if (doc.order?.orderNumber) {
    return `INV-${doc.order.orderNumber}`;
  }
  return "PENDING CONVERSION";
}

function getPhaseLabel(status: DocStage): {
  label: string;
  classes: string;
} {
  if (status === "CONVERTED") {
    return {
      label: "Phase 3 · Tax Invoice",
      classes: "bg-purple-50 text-purple-700 border-purple-200/80",
    };
  }
  if (status === "ACCEPTED") {
    return {
      label: "Phase 2 · Proforma Invoice",
      classes: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    };
  }
  return {
    label: "Phase 1 · Quotation",
    classes: "bg-slate-50 text-slate-600 border-slate-200/80",
  };
}

function buildSharePayload(doc: QuotationDoc, phase: DocumentPhase) {
  const docLabel =
    phase === "QUOTE"
      ? "Official Quotation"
      : phase === "PROFORMA"
        ? "Proforma Invoice"
        : "Tax Invoice";
  const docRef =
    phase === "QUOTE"
      ? doc.quoteNumber
      : phase === "PROFORMA"
        ? getProformaNumber(doc.quoteNumber, doc)
        : getInvoiceNumberDisplay(doc);

  const itemsText = (doc.items || [])
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.productName}${it.productSku ? ` (${it.productSku})` : ""} — ${it.quantity} NOS x ₹${(it.unitPrice || 0).toLocaleString("en-IN")} = ₹${(it.total || it.unitPrice * it.quantity).toLocaleString("en-IN")}`,
    )
    .join("\n");

  const lines = [
    `Hello ${doc.customerName},`,
    ``,
    `Please find your *${docLabel}* from *Prayog India* for *${doc.companyName}*:`,
    `• Document No: ${docRef}`,
    ...(phase !== "QUOTE" ? [`• Ref Quote: ${doc.quoteNumber}`] : []),
    ...(phase === "INVOICE" && doc.order?.orderNumber
      ? [`• Order No: ${doc.order.orderNumber}`]
      : []),
    `• Valid Until: ${new Date(doc.validUntil).toLocaleDateString("en-IN")}`,
    ``,
    `*Items Summary:*`,
    itemsText,
    ``,
    `• Sub Total: ₹${(doc.subtotal || 0).toLocaleString("en-IN")}`,
    ...(doc.discountAmount > 0
      ? [`• Discount: -₹${doc.discountAmount.toLocaleString("en-IN")}`]
      : []),
    `• GST (${doc.taxRate || 18}%): ₹${(doc.taxAmount || 0).toLocaleString("en-IN")}`,
    ...(doc.shippingCharge > 0
      ? [`• Shipping: ₹${doc.shippingCharge.toLocaleString("en-IN")}`]
      : []),
    `*Total Amount: ₹${(doc.grandTotal || 0).toLocaleString("en-IN")}*`,
    ...(phase === "PROFORMA"
      ? [
        ``,
        `*Bank Transfer / NEFT / RTGS Details:*`,
        `Beneficiary: Prayog India Robotics Pvt. Ltd.`,
        `A/C: 50200048192044 | IFSC: HDFC0000412`,
      ]
      : []),
    ``,
    `Regards,`,
    `Prayog India B2B Team`,
  ];

  const body = lines.join("\n");
  const subject = `Prayog India ${docLabel} - ${docRef} (${doc.companyName})`;
  const digits = (doc.customerPhone || "").replace(/\D/g, "");
  const waPhone =
    digits.length === 10 ? `91${digits}` : digits;

  return {
    waUrl: waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(body)}`
      : null,
    mailUrl: doc.customerEmail
      ? `mailto:${doc.customerEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
      : null,
  };
}

const ITEM_DESCS_MARKER_RE = /\n?<!--ITEM_DESCS:([\s\S]*?)-->/g;

function stripItemDescsMeta(docNotes?: string | null): string {
  if (!docNotes) return "";
  return docNotes.replace(ITEM_DESCS_MARKER_RE, "").trim();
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

function encodeItemDescsMeta(
  cleanNotes: string,
  itemsList: QuotationItem[],
  include: boolean,
): string {
  const base = stripItemDescsMeta(cleanNotes);
  if (!include) return base;
  const map: Record<string, string> = {};
  for (const it of itemsList) {
    const d = (it.description || "").trim();
    if (!d) continue;
    const key = (it.productSku && it.productSku !== "PRG-CUSTOM"
      ? it.productSku
      : it.productName
    )
      .trim()
      .toLowerCase();
    if (key) map[key] = d;
  }
  if (Object.keys(map).length === 0) return base;
  const tag = `<!--ITEM_DESCS:${JSON.stringify(map)}-->`;
  return base ? `${base}\n${tag}` : tag;
}

function getItemDescription(
  item: QuotationItem,
  docNotes?: string | null,
): string {
  if (item.description && item.description.trim()) {
    return item.description.trim();
  }
  const map = parseItemDescsMeta(docNotes);
  const skuKey = (item.productSku || "").trim().toLowerCase();
  const nameKey = (item.productName || "").trim().toLowerCase();
  return (
    (skuKey && skuKey !== "prg-custom" ? map[skuKey] : "") ||
    (nameKey ? map[nameKey] : "") ||
    ""
  );
}

function getItemProductLink(
  item: QuotationItem,
  docNotes?: string | null,
): string | undefined {
  if (item.productLink && item.productLink.trim()) {
    return item.productLink.trim();
  }
  if (!docNotes) return undefined;

  // 1. Check formatted links in notes: "1. test (10x): http://..." or "test: http://..."
  const escapedName = item.productName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?:${escapedName}[^:\\n]*:\\s*)(https?:\\/\\/[^\\s\\n]+)`,
    "i",
  );
  const match = docNotes.match(pattern);
  if (match && match[1]) {
    return match[1].trim();
  }

  // 2. Check line by line
  const lines = docNotes.split("\n");
  for (const line of lines) {
    if (line.toLowerCase().includes(item.productName.toLowerCase())) {
      const urlMatch = line.match(/(https?:\/\/[^\s]+)/i);
      if (urlMatch && urlMatch[1]) {
        return urlMatch[1].trim();
      }
    }
  }

  return undefined;
}

export default function QuotationsPage() {
  const [quotations, setQuotations] = useState<QuotationDoc[]>([]);
  const [availableStores, setAvailableStores] = useState<
    Array<{ id: string; code: string; name: string; city?: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<QuotationDoc | null>(null);
  const [docPhase, setDocPhase] = useState<DocumentPhase>("QUOTE");
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [isEditingDoc, setIsEditingDoc] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [syncCursor, setSyncCursor] = useState(0);
  const [remoteUpdatePending, setRemoteUpdatePending] = useState<{
    type: "UPDATED" | "DELETED";
    quoteNumber?: string | null;
    quotation?: QuotationDoc | null;
  } | null>(null);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogResults, setCatalogResults] = useState<
    Array<{ id: string; name: string; sku: string; price: number }>
  >([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [isEditingBank, setIsEditingBank] = useState(false);
  const [bankDetails, setBankDetails] = useState({
    beneficiary: "Prayog India Robotics Pvt. Ltd.",
    accountNumber: "50200048192044",
    ifsc: "HDFC0000412",
    bankName: "",
  });
  const [bankDraft, setBankDraft] = useState(bankDetails);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("prayog_b2b_bank_details");
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<typeof bankDetails>;
      if (parsed && typeof parsed === "object") {
        const loaded = {
          beneficiary:
            typeof parsed.beneficiary === "string" && parsed.beneficiary.trim()
              ? parsed.beneficiary
              : "Prayog India Robotics Pvt. Ltd.",
          accountNumber:
            typeof parsed.accountNumber === "string" && parsed.accountNumber.trim()
              ? parsed.accountNumber
              : "50200048192044",
          ifsc:
            typeof parsed.ifsc === "string" && parsed.ifsc.trim()
              ? parsed.ifsc
              : "HDFC0000412",
          bankName: typeof parsed.bankName === "string" ? parsed.bankName : "",
        };
        setBankDetails(loaded);
        setBankDraft(loaded);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSaveBankDetails = () => {
    const cleaned = {
      beneficiary: bankDraft.beneficiary.trim() || "Prayog India Robotics Pvt. Ltd.",
      accountNumber: bankDraft.accountNumber.trim() || "50200048192044",
      ifsc: bankDraft.ifsc.trim().toUpperCase() || "HDFC0000412",
      bankName: bankDraft.bankName.trim(),
    };
    setBankDetails(cleaned);
    setBankDraft(cleaned);
    setIsEditingBank(false);
    try {
      window.localStorage.setItem("prayog_b2b_bank_details", JSON.stringify(cleaned));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!catalogOpen) return;
    let active = true;
    const timer = setTimeout(async () => {
      setCatalogLoading(true);
      try {
        const qs = new URLSearchParams({ lite: "1", limit: "15" });
        if (catalogQuery.trim()) qs.set("q", catalogQuery.trim());
        const res = await fetch(`/api/products?${qs.toString()}`);
        const json = await res.json();
        const rawItems = Array.isArray(json?.data?.items)
          ? json.data.items
          : Array.isArray(json?.data)
            ? json.data
            : [];
        if (active && rawItems.length > 0) {
          setCatalogResults(
            rawItems.map((p: { id?: string; name?: string; sku?: string; price?: number }) => ({
              id: String(p.id || ""),
              name: String(p.name || ""),
              sku: String(p.sku || "PRG-ITEM"),
              price: Number(p.price || 0),
            })),
          );
          return;
        }
      } catch {
        // Fallback to local list
      } finally {
        if (active) setCatalogLoading(false);
      }

      if (!active) return;
      const q = catalogQuery.trim().toLowerCase();
      setCatalogResults(
        PRODUCTS.filter(
          (p) =>
            !q ||
            p.name.toLowerCase().includes(q) ||
            (p.sku || "").toLowerCase().includes(q),
        )
          .slice(0, 15)
          .map((p) => ({
            id: p.id,
            name: p.name,
            sku: p.sku || "PRG-ITEM",
            price: Number(p.price || 0),
          })),
      );
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [catalogQuery, catalogOpen]);
  const [editForm, setEditForm] = useState({
    institutionType: "Corporate",
    storeId: "ranchi",
    companyName: "",
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    gstin: "",
    billingAddress: "",
    shippingAddress: "",
    validUntil: "",
    taxRate: 18,
    shippingCharge: 0,
    terms: "",
  });
  const [editItems, setEditItems] = useState<QuotationItem[]>([]);

  const [showProformaModal, setShowProformaModal] = useState(false);
  const [generatingProforma, setGeneratingProforma] = useState(false);
  const [proformaAdjustments, setProformaAdjustments] = useState({
    shippingCharge: 0,
    validUntil: "",
    terms: "",
  });
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [compareRevA, setCompareRevA] = useState<string>("");
  const [compareRevB, setCompareRevB] = useState<string>("");

  const openDoc = (doc: QuotationDoc, forcedPhase?: DocumentPhase) => {
    setSelectedDoc(doc);
    setDocPhase(forcedPhase ?? getDefaultPhaseForStatus(doc.status, doc));
    setIsEditingDoc(false);
    setShowProformaModal(false);
    setShowRevisionModal(false);
  };

  const handleOpenProformaModal = () => {
    if (!selectedDoc) return;
    const existingPi = getActiveProforma(selectedDoc);
    if (existingPi) {
      setDocPhase("PROFORMA");
      return;
    }
    setProformaAdjustments({
      shippingCharge: selectedDoc.shippingCharge ?? 0,
      validUntil: selectedDoc.validUntil
        ? new Date(selectedDoc.validUntil).toISOString().split("T")[0]
        : "",
      terms: selectedDoc.terms || "",
    });
    setShowProformaModal(true);
  };

  const handleGenerateProforma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc) return;
    setGeneratingProforma(true);
    try {
      const latestRev =
        selectedDoc.revisions?.find((r) => r.isApproved) ||
        selectedDoc.revisions?.[0];
      const res = await fetch(
        `/api/admin/quotations/${selectedDoc.id}/proforma`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shippingCharge: Number(proformaAdjustments.shippingCharge) || 0,
            validUntil: proformaAdjustments.validUntil || undefined,
            terms: proformaAdjustments.terms,
            revisionId: latestRev?.id,
          }),
        },
      );
      const data = await res.json();
      if (data.success && data.data) {
        const pi = data.data as ProformaInvoiceRecord;
        setSelectedDoc((prev) =>
          prev
            ? {
              ...prev,
              status: prev.status === "CONVERTED" ? "CONVERTED" : "ACCEPTED",
              shippingCharge: pi.shippingCharge ?? prev.shippingCharge,
              grandTotal: pi.grandTotal ?? prev.grandTotal,
              terms: pi.terms ?? prev.terms,
              proformaInvoices: data.alreadyExists
                ? prev.proformaInvoices
                : [pi, ...(prev.proformaInvoices || [])],
            }
            : prev,
        );
        setShowProformaModal(false);
        setDocPhase("PROFORMA");
        fetchQuotations();
      } else {
        alert(data.message || "Failed to generate Proforma Invoice");
      }
    } catch {
      alert("Network error generating Proforma Invoice");
    } finally {
      setGeneratingProforma(false);
    }
  };

  const handleProformaStatusUpdate = async (
    proformaId: string,
    status: ProformaInvoiceRecord["status"],
  ) => {
    if (!selectedDoc) return;
    try {
      const res = await fetch(
        `/api/admin/quotations/${selectedDoc.id}/proforma`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proformaId, status }),
        },
      );
      const data = await res.json();
      if (data.success && data.data) {
        const updatedPi = data.data as ProformaInvoiceRecord;
        setSelectedDoc((prev) =>
          prev
            ? {
              ...prev,
              proformaInvoices: (prev.proformaInvoices || []).map((p) =>
                p.id === updatedPi.id ? updatedPi : p,
              ),
            }
            : prev,
        );
        fetchQuotations();
      } else {
        alert(data.message || "Failed to update Proforma status");
      }
    } catch {
      alert("Error updating Proforma status");
    }
  };

  const handleTaxInvoiceStatusUpdate = async (
    invoiceId: string,
    status: TaxInvoiceRecord["status"],
  ) => {
    if (!selectedDoc) return;
    try {
      const res = await fetch(
        `/api/admin/quotations/${selectedDoc.id}/invoice`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invoiceId, status }),
        },
      );
      const data = await res.json();
      if (data.success && data.data) {
        const updatedInv = data.data as TaxInvoiceRecord;
        setSelectedDoc((prev) =>
          prev
            ? {
              ...prev,
              invoices: (prev.invoices || []).map((inv) =>
                inv.id === updatedInv.id ? updatedInv : inv,
              ),
            }
            : prev,
        );
        fetchQuotations();
      } else {
        alert(data.message || "Failed to update Tax Invoice status");
      }
    } catch {
      alert("Error updating Tax Invoice status");
    }
  };

  const startEditingDoc = () => {
    if (!selectedDoc) return;
    setEditForm({
      institutionType: selectedDoc.institutionType || "Corporate",
      storeId: selectedDoc.storeId || "ranchi",
      companyName: selectedDoc.companyName || "",
      customerName: selectedDoc.customerName || "",
      customerPhone: selectedDoc.customerPhone || "",
      customerEmail: selectedDoc.customerEmail || "",
      gstin: selectedDoc.gstin || "",
      billingAddress: selectedDoc.billingAddress || "",
      shippingAddress: selectedDoc.shippingAddress || "",
      validUntil: selectedDoc.validUntil
        ? new Date(selectedDoc.validUntil).toISOString().split("T")[0]
        : "",
      taxRate: selectedDoc.taxRate ?? 18,
      shippingCharge: selectedDoc.shippingCharge ?? 0,
      terms: selectedDoc.terms || "",
    });
    setEditItems(
      (selectedDoc.items || []).map((it) => ({
        productId: it.productId,
        productName: it.productName || "",
        productSku: it.productSku || "",
        unitPrice: it.unitPrice ?? 0,
        quantity: it.quantity ?? 1,
        discountPct: it.discountPct ?? 0,
        taxRate: it.taxRate ?? selectedDoc.taxRate ?? 18,
      })),
    );
    setIsEditingDoc(true);
  };

  const editTotals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    for (const item of editItems) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const price = Number(item.unitPrice) || 0;
      const discPct = Math.max(0, Math.min(100, Number(item.discountPct) || 0));
      const gross = qty * price;
      const disc = Math.round(gross * (discPct / 100) * 100) / 100;
      subtotal += gross;
      totalDiscount += disc;
    }
    const netTaxable = subtotal - totalDiscount;
    const taxRateNum = Number(editForm.taxRate) || 0;
    const taxAmount = Math.round(netTaxable * (taxRateNum / 100) * 100) / 100;
    const ship = Number(editForm.shippingCharge) || 0;
    const grandTotal = Math.round((netTaxable + taxAmount + ship) * 100) / 100;
    return { subtotal, totalDiscount, taxAmount, grandTotal };
  }, [editItems, editForm.taxRate, editForm.shippingCharge]);

  const handleSaveEditedDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc) return;
    if (editItems.length === 0) {
      alert("Please add at least one product item.");
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/quotations/${selectedDoc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editForm,
          taxRate: Number(editForm.taxRate) || 0,
          shippingCharge: Number(editForm.shippingCharge) || 0,
          items: editItems,
          revisionReason: "Updated customer details, products & pricing",
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setSelectedDoc(data.data);
        setIsEditingDoc(false);
        fetchQuotations();
      } else {
        alert(data.message || "Failed to save changes");
      }
    } catch {
      alert("Error saving quotation changes");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleViewPhase = (phase: "QUOTE" | "PROFORMA" | "INVOICE") => {
    setIsEditingDoc(false);
    setDocPhase(phase);
  };

  const handlePrintPhase = (phase: "QUOTE" | "PROFORMA" | "INVOICE") => {
    setIsEditingDoc(false);
    setDocPhase(phase);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 150);
    });
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [storeFilter, setStoreFilter] = useState("all");
  const [convertingLoading, setConvertingLoading] = useState(false);

  // Form State for creating new quotation
  const [instType, setInstType] = useState("Corporate");
  const [selectedStoreId, setSelectedStoreId] = useState("ranchi");
  const [compName, setCompName] = useState("");
  const [custName, setCustName] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [custMobile, setCustMobile] = useState("");
  const [gstinInput, setGstinInput] = useState("");
  const [billingAddr, setBillingAddr] = useState("");
  const [shippingAddr, setShippingAddr] = useState("");
  const validDays = 30;
  const [shippingFee, setShippingFee] = useState(0);
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(
    "1. 100% Advance payment against Proforma Invoice.\n2. Delivery within 3-5 days via Surface / Air Express.\n3. Standard 1-Year OEM warranty with dedicated engineer support.",
  );
  const [gstRate, setGstRate] = useState(18);
  const [items, setItems] = useState<QuotationItem[]>([]);

  const fetchQuotations = React.useCallback(async () => {
    setLoading(true);
    try {
      const url = `/api/admin/quotations?status=all&storeId=${storeFilter}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && data.data?.items) {
        setQuotations(data.data.items);
        if (typeof data.data.cursor === "number") {
          setSyncCursor((prev) =>
            data.data.cursor > prev ? data.data.cursor : prev,
          );
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [storeFilter]);

  const handleQuotationStreamEvent = React.useCallback(
    (ev: QuotationStreamEvent<QuotationDoc>) => {
      if (ev.type === "CREATED" && ev.quotation) {
        const incoming = ev.quotation;
        if (
          storeFilter !== "all" &&
          incoming.storeId !== storeFilter &&
          incoming.store?.code !== storeFilter
        ) {
          return;
        }
        setQuotations((prev) => {
          if (prev.some((q) => q.id === incoming.id)) {
            return prev.map((q) => (q.id === incoming.id ? incoming : q));
          }
          return [incoming, ...prev];
        });
        return;
      }

      if (ev.type === "UPDATED" && ev.quotation) {
        const incoming = ev.quotation;
        setQuotations((prev) => {
          const exists = prev.some((q) => q.id === incoming.id);
          if (!exists) {
            if (
              storeFilter !== "all" &&
              incoming.storeId !== storeFilter &&
              incoming.store?.code !== storeFilter
            ) {
              return prev;
            }
            return [incoming, ...prev];
          }
          return prev.map((q) => (q.id === incoming.id ? incoming : q));
        });

        setSelectedDoc((curr) => {
          if (!curr || curr.id !== incoming.id) return curr;
          if (isEditingDoc) {
            setRemoteUpdatePending({
              type: "UPDATED",
              quoteNumber: incoming.quoteNumber,
              quotation: incoming,
            });
            return curr;
          }
          return incoming;
        });
        return;
      }

      if (ev.type === "DELETED") {
        setQuotations((prev) => prev.filter((q) => q.id !== ev.quotationId));
        setSelectedDoc((curr) => {
          if (!curr || curr.id !== ev.quotationId) return curr;
          if (isEditingDoc) {
            setRemoteUpdatePending({
              type: "DELETED",
              quoteNumber: ev.quoteNumber,
              quotation: null,
            });
            return curr;
          }
          return null;
        });
      }
    },
    [storeFilter, isEditingDoc],
  );

  const { status: streamStatus } = useQuotationStream<QuotationDoc>({
    enabled: true,
    initialCursor: syncCursor,
    onEvent: handleQuotationStreamEvent,
  });

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      void fetchQuotations();
    });
    return () => cancelAnimationFrame(rafId);
  }, [fetchQuotations]);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/stores")
      .then((res) => res.json())
      .then((json) => {
        if (!active || !json?.success || !Array.isArray(json.data)) return;
        const realStores = (
          json.data as Array<{ id?: string; code?: string; name?: string; city?: string }>
        )
          .filter((s) => Boolean(s?.code || s?.id))
          .map((s) => ({
            id: String(s.id || s.code),
            code: String(s.code || s.id).toLowerCase(),
            name: String(s.name || s.code || "Store"),
            city: s.city,
          }));
        setAvailableStores(realStores);
        if (realStores.length > 0) {
          setSelectedStoreId((prev) =>
            realStores.some((s) => s.code === prev.toLowerCase() || s.id === prev)
              ? prev
              : realStores[0].code,
          );
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  const [duplicateInfo, setDuplicateInfo] = useState<{
    index: number;
    productName: string;
    sku: string;
  } | null>(null);
  const [editDuplicateInfo, setEditDuplicateInfo] = useState<{
    index: number;
    productName: string;
  } | null>(null);
  const [highlightedRowIdx, setHighlightedRowIdx] = useState<number | null>(null);
  const [editHighlightedRowIdx, setEditHighlightedRowIdx] = useState<number | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: "danger" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const focusDuplicateRow = (mode: "create" | "edit", index: number) => {
    if (mode === "create") {
      setHighlightedRowIdx(index);
      setTimeout(() => setHighlightedRowIdx((cur) => (cur === index ? null : cur)), 3000);
    } else {
      setEditHighlightedRowIdx(index);
      setTimeout(() => setEditHighlightedRowIdx((cur) => (cur === index ? null : cur)), 3000);
    }
    requestAnimationFrame(() => {
      const elId =
        mode === "create" ? `quote-item-row-${index}` : `edit-quote-item-row-${index}`;
      const row = document.getElementById(elId);
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  };
  // Once-per-quotation permission: null = not asked yet, true = include, false = names only
  const [includeDescriptions, setIncludeDescriptions] = useState<boolean | null>(null);
  const [descPermissionProduct, setDescPermissionProduct] = useState<Product | null>(null);
  const [liveStockMap, setLiveStockMap] = useState<
    Record<string, { physicalStock: number; reservedStock: number; availableStock: number }>
  >({});
  const [freezeModalQuote, setFreezeModalQuote] =
    useState<StockFreezeQuotationInput | null>(null);
  const [savingDraftForFreeze, setSavingDraftForFreeze] = useState(false);

  const createItemIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          items
            .map((it) => it.productId)
            .filter((id): id is string => Boolean(id && id.trim() !== "")),
        ),
      )
        .sort()
        .join(","),
    [items],
  );

  useEffect(() => {
    if (!createItemIdsKey || !selectedStoreId) return;
    let ignore = false;
    fetch(
      `/api/stock-freeze/availability?storeId=${encodeURIComponent(
        selectedStoreId,
      )}&productIds=${encodeURIComponent(createItemIdsKey)}`,
      { cache: "no-store" },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ignore && json?.success && json.data) {
          setLiveStockMap(json.data);
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [createItemIdsKey, selectedStoreId]);

  const getCreateItemStockInfo = (item: { productId?: string; productSku?: string }) => {
    if (item.productId && liveStockMap[item.productId]) {
      return liveStockMap[item.productId];
    }
    const matched = PRODUCTS.find(
      (p) =>
        (item.productId && p.id === item.productId) ||
        (item.productSku &&
          item.productSku !== "PRG-CUSTOM" &&
          p.sku?.toLowerCase() === item.productSku.toLowerCase()),
    );
    if (matched && typeof matched.stock === "number") {
      return {
        physicalStock: matched.stock,
        reservedStock: 0,
        availableStock: matched.stock,
      };
    }
    return null;
  };

  const handleSaveDraftAndFreeze = async () => {
    if (!compName.trim() || !custMobile.trim() || !custEmail.trim()) {
      alert("Please fill Company / Organization, Mobile, and Email first.");
      return;
    }
    if (items.length === 0) {
      alert("Please add at least one product first.");
      return;
    }
    setSavingDraftForFreeze(true);
    try {
      const res = await fetch("/api/admin/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: selectedStoreId,
          institutionType: instType,
          companyName: compName,
          customerName: custName,
          customerEmail: custEmail,
          customerPhone: custMobile,
          gstin: gstinInput,
          billingAddress: billingAddr,
          shippingAddress: shippingAddr,
          validUntil: new Date(Date.now() + validDays * 86400000).toISOString(),
          taxRate: gstRate,
          shippingCharge: shippingFee,
          notes: encodeItemDescsMeta(notes, items, includeDescriptions === true),
          terms,
          status: "DRAFT",
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.data) {
        alert(data?.message || "Failed to save quotation before requesting stock freeze.");
        return;
      }
      const saved = data.data;
      fetchQuotations();
      setFreezeModalQuote({
        id: saved.id,
        quoteNumber: saved.quoteNumber,
        companyName: saved.companyName,
        storeId: saved.storeId || selectedStoreId,
        items: (saved.items || items).map(
          (it: {
            id?: string;
            productId?: string | null;
            productName: string;
            productSku: string;
            quantity: number;
          }) => ({
            id: it.id,
            productId: it.productId,
            productName: it.productName,
            productSku: it.productSku,
            quantity: it.quantity,
          }),
        ),
      });
    } catch {
      alert("Network error while saving quotation.");
    } finally {
      setSavingDraftForFreeze(false);
    }
  };

  const resolveProductDescription = (product: { id?: string; sku?: string; name?: string; description?: string; shortDescription?: string[] }) => {
    if (product.description && product.description.trim()) {
      return product.description.trim();
    }
    if (Array.isArray(product.shortDescription) && product.shortDescription.length > 0) {
      return product.shortDescription.map((s) => s.trim()).filter(Boolean).join(" • ");
    }
    const matched = PRODUCTS.find(
      (p) =>
        (product.id && p.id === product.id) ||
        (product.sku && p.sku && p.sku.toLowerCase() === product.sku.toLowerCase()) ||
        (product.name && p.name.toLowerCase() === product.name.toLowerCase()),
    );
    if (!matched) return "";
    if (matched.description && matched.description.trim()) return matched.description.trim();
    return "";
  };

  const commitAddItem = (product: Product, withDescription: boolean) => {
    const desc = withDescription ? resolveProductDescription(product) : "";
    setDuplicateInfo(null);
    setItems((prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        description: desc,
        unitPrice: product.price,
        quantity: 1,
        discountPct: 0,
      },
    ]);
  };

  const findProductIndexInList = (
    list: QuotationItem[],
    product: { id?: string; sku?: string; name?: string },
  ) => {
    const skuNorm = (product.sku || "").trim().toLowerCase();
    const nameNorm = (product.name || "").trim().toLowerCase();
    return list.findIndex((item) => {
      if (product.id && item.productId && item.productId === product.id) return true;
      if (
        skuNorm &&
        skuNorm !== "prg-custom" &&
        (item.productSku || "").trim().toLowerCase() === skuNorm
      ) {
        return true;
      }
      if (nameNorm && (item.productName || "").trim().toLowerCase() === nameNorm) return true;
      return false;
    });
  };

  const isProductAlreadyAdded = (product: { id?: string; sku?: string; name?: string }) =>
    findProductIndexInList(items, product);

  const handleAddItem = (product: Product) => {
    const existingIdx = isProductAlreadyAdded(product);
    if (existingIdx !== -1) {
      setDuplicateInfo({
        index: existingIdx,
        productName: product.name,
        sku: product.sku || "",
      });
      focusDuplicateRow("create", existingIdx);
      return;
    }

    // Ask once per quotation before adding the first product
    if (includeDescriptions === null) {
      setDescPermissionProduct(product);
      return;
    }

    commitAddItem(product, includeDescriptions);
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateItem = (
    index: number,
    field: keyof QuotationItem,
    val: string | number,
  ) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: val };
      return next;
    });
  };

  const handleCreateQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: selectedStoreId,
          institutionType: instType,
          companyName: compName,
          customerName: custName,
          customerEmail: custEmail,
          customerPhone: custMobile,
          gstin: gstinInput,
          billingAddress: billingAddr,
          shippingAddress: shippingAddr,
          validUntil: new Date(Date.now() + validDays * 86400000).toISOString(),
          taxRate: gstRate,
          shippingCharge: shippingFee,
          notes: encodeItemDescsMeta(notes, items, includeDescriptions === true),
          terms,
          status: "DRAFT",
          items,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setIsCreatingNew(false);
        fetchQuotations();
        if (data.data) {
          openDoc(data.data, "QUOTE");
        }
      } else {
        alert(data.message || "Failed to create quotation");
      }
    } catch {
      alert("Error creating quotation");
    }
  };

  const handleStatusUpdate = async (
    id: string,
    newStatus: DocStage,
    revisionReason?: string,
  ) => {
    try {
      const res = await fetch(`/api/admin/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, revisionReason }),
      });
      const data = await res.json();
      if (data.success) {
        if (selectedDoc?.id === id) {
          setSelectedDoc(data.data);
          if (newStatus === "ACCEPTED") {
            setDocPhase("PROFORMA");
          } else if (newStatus === "CONVERTED") {
            setDocPhase("INVOICE");
          }
        }
        fetchQuotations();
      } else {
        alert(data.message || "Failed to update status");
      }
    } catch {
      alert("Error updating quotation");
    }
  };

  const handleConvertToOrder = (id: string) => {
    setConfirmDialog({
      title: "Convert to customer order?",
      message:
        "This quotation will be converted into an active customer order and a tax invoice will be generated.",
      confirmLabel: "Convert to Order",
      tone: "primary",
      onConfirm: async () => {
        setConvertingLoading(true);
        try {
          const res = await fetch(`/api/admin/quotations/${id}/convert-to-order`, {
            method: "POST",
          });
          const data = await res.json();
          if (data.success) {
            fetchQuotations();
            if (selectedDoc?.id === id) {
              const createdInv = data.data?.invoice as TaxInvoiceRecord | undefined;
              setSelectedDoc({
                ...selectedDoc,
                status: "CONVERTED",
                invoices: createdInv
                  ? [createdInv, ...(selectedDoc.invoices || [])]
                  : selectedDoc.invoices,
                order: data.data?.order
                  ? {
                    ...data.data.order,
                    invoice: data.data?.invoice || null,
                  }
                  : selectedDoc.order,
              });
              setDocPhase("INVOICE");
            }
          } else {
            alert(data.message || "Failed to convert to order");
          }
        } catch {
          alert("Network error converting to order");
        } finally {
          setConvertingLoading(false);
        }
      },
    });
  };

  const handleDeleteQuotation = (id: string, quoteNumber: string) => {
    setConfirmDialog({
      title: `Delete #${quoteNumber}?`,
      message:
        "This quotation and its revisions will be permanently removed. This action cannot be undone.",
      confirmLabel: "Delete",
      tone: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/admin/quotations/${id}`, {
            method: "DELETE",
          });
          const data = await res.json();
          if (data.success) {
            if (selectedDoc?.id === id) {
              setSelectedDoc(null);
            }
            fetchQuotations();
          } else {
            alert(data.message || "Failed to delete quotation");
          }
        } catch {
          alert("Error deleting quotation");
        }
      },
    });
  };

  const handleDeleteAllQuotations = () => {
    setConfirmDialog({
      title: "Delete all B2B quotations?",
      message:
        "All quotations will be permanently deleted from the database. This action cannot be undone.",
      confirmLabel: "Delete All",
      tone: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch("/api/admin/quotations", {
            method: "DELETE",
          });
          const data = await res.json();
          if (data.success) {
            setSelectedDoc(null);
            fetchQuotations();
          } else {
            alert(data.message || "Failed to clear quotations");
          }
        } catch {
          alert("Error clearing quotations");
        }
      },
    });
  };

  const formSubtotal = items.reduce((sum, item) => {
    const discountedUnit = item.unitPrice * (1 - item.discountPct / 100);
    return sum + discountedUnit * item.quantity;
  }, 0);
  const formTax = Math.round(formSubtotal * (gstRate / 100));
  const formGrandTotal = formSubtotal + formTax + Number(shippingFee);

  const totalCount = quotations.length;
  const requestedCount = useMemo(
    () => quotations.filter((q) => q.status === "REQUESTED").length,
    [quotations],
  );
  const sentCount = useMemo(
    () => quotations.filter((q) => q.status === "SENT").length,
    [quotations],
  );
  const acceptedCount = useMemo(
    () =>
      quotations.filter(
        (q) => q.status === "ACCEPTED" || q.status === "CONVERTED",
      ).length,
    [quotations],
  );
  const convertedCount = useMemo(
    () => quotations.filter((q) => q.status === "CONVERTED").length,
    [quotations],
  );

  const filteredQuotes = useMemo(() => {
    return quotations.filter((q) => {
      if (statusFilter !== "all") {
        if (statusFilter === "ACCEPTED") {
          if (q.status !== "ACCEPTED" && q.status !== "CONVERTED") return false;
        } else if (q.status !== statusFilter) {
          return false;
        }
      }
      if (!searchQuery.trim()) return true;
      const s = searchQuery.toLowerCase().trim();
      return (
        q.quoteNumber?.toLowerCase().includes(s) ||
        q.companyName?.toLowerCase().includes(s) ||
        q.customerName?.toLowerCase().includes(s) ||
        q.customerEmail?.toLowerCase().includes(s) ||
        q.customerPhone?.includes(s)
      );
    });
  }, [quotations, statusFilter, searchQuery]);

  const handleKpiSelect = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    setIsCreatingNew(false);
    setSelectedDoc(null);
  };

  const kpiCards = [
    {
      id: "all",
      label: "Total B2B Enquiries",
      count: totalCount,
      valueClass: "text-slate-900",
      isActive: !isCreatingNew && !selectedDoc && statusFilter === "all",
    },
    {
      id: "REQUESTED",
      label: "New User Inquiries",
      count: requestedCount,
      valueClass: "text-amber-600",
      isActive: !isCreatingNew && !selectedDoc && statusFilter === "REQUESTED",
    },
    {
      id: "SENT",
      label: "Proposals Sent",
      count: sentCount,
      valueClass: "text-blue-600",
      isActive: !isCreatingNew && !selectedDoc && statusFilter === "SENT",
    },
    {
      id: "CONVERTED",
      label: "Converted Orders",
      count: convertedCount,
      valueClass: "text-emerald-600",
      isActive: !isCreatingNew && !selectedDoc && statusFilter === "CONVERTED",
    },
  ];

  return (
    <div className="space-y-6">
      <style>{`
        @page {
          size: A4 portrait;
          margin: 12mm;
        }
        @media print {
          html, body {
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
          }
          body * { visibility: hidden !important; }
          #quotation-print-sheet, #quotation-print-sheet * { visibility: visible !important; }
          #quotation-print-sheet {
            position: static !important;
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
          }
          #quotation-print-sheet .a4-sheet {
            display: block !important;
            width: 100% !important;
            min-height: 0 !important;
            height: auto !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
            page-break-after: always !important;
            break-after: page !important;
          }
          #quotation-print-sheet .a4-sheet:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          #quotation-print-sheet .overflow-x-auto {
            overflow: visible !important;
          }
          #quotation-print-sheet table {
            width: 100% !important;
            border-collapse: collapse !important;
            page-break-inside: auto !important;
          }
          #quotation-print-sheet thead {
            display: table-header-group !important;
          }
          #quotation-print-sheet tfoot {
            display: table-footer-group !important;
          }
          #quotation-print-sheet tr,
          #quotation-print-sheet .print-avoid-break {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              B2B Enquiries &amp; Quotations
            </h1>
            <span
              title={
                streamStatus === "live"
                  ? "Real-time sync active"
                  : streamStatus === "connecting"
                    ? "Connecting to live updates"
                    : "Reconnecting to live updates"
              }
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${streamStatus === "live"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  : streamStatus === "connecting"
                    ? "bg-blue-50 text-blue-700 border-blue-200/80"
                    : "bg-amber-50 text-amber-700 border-amber-200/80"
                }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${streamStatus === "live"
                    ? "bg-emerald-500 animate-pulse"
                    : streamStatus === "connecting"
                      ? "bg-blue-500 animate-pulse"
                      : "bg-amber-500"
                  }`}
              />
              {streamStatus === "live"
                ? "Live"
                : streamStatus === "connecting"
                  ? "Syncing"
                  : "Reconnecting"}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage institutional enquiries, quotes, and order conversions.
          </p>
        </div>

        <button
          onClick={() => {
            setIsCreatingNew(true);
            setSelectedDoc(null);
          }}
          className="bg-[#003E7E] hover:bg-[#002D5C] text-white text-xs font-semibold px-4 py-2.5 rounded-lg flex items-center gap-2 cursor-pointer transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Quotation</span>
        </button>
      </div>

      {/* Non-blocking remote edit conflict banner */}
      {remoteUpdatePending && (
        <div className="print:hidden px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center justify-between gap-3">
          <span>
            {remoteUpdatePending.type === "DELETED"
              ? `Quotation ${remoteUpdatePending.quoteNumber || ""} was deleted in another window.`
              : `Quotation ${remoteUpdatePending.quoteNumber || ""} was updated in another window. Your unsaved edits are protected.`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {remoteUpdatePending.type === "UPDATED" &&
              remoteUpdatePending.quotation && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDoc(remoteUpdatePending.quotation || null);
                    setIsEditingDoc(false);
                    setRemoteUpdatePending(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                >
                  Load Latest
                </button>
              )}
            <button
              type="button"
              onClick={() => setRemoteUpdatePending(null)}
              className="px-2 py-1 rounded-lg hover:bg-amber-100 text-amber-800 font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
        {kpiCards.map((card) => (
          <button
            key={card.id}
            type="button"
            aria-pressed={card.isActive}
            onClick={() => handleKpiSelect(card.id)}
            className={`px-4 py-3 rounded-xl border transition-all cursor-pointer text-left w-full ${card.isActive
                ? "bg-slate-50 border-slate-300 shadow-2xs"
                : "bg-white border-slate-200/80 hover:border-slate-300"
              }`}
          >
            <span className="text-[11px] font-medium text-slate-500 block">
              {card.label}
            </span>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${card.valueClass}`}>
              {card.count}
            </div>
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      {isCreatingNew ? (
        /* Create New Quotation Form */
        <form
          onSubmit={handleCreateQuotation}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          {/* Form Header */}
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                New Quotation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter client details, line items, and commercial terms.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreatingNew(false)}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </div>

          <div className="p-6 space-y-6">
            {/* Section 1: Client & Store Details */}
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Client &amp; Store Details
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Organization Type
                  </label>
                  <input
                    type="text"
                    list="institution-type-options"
                    value={instType}
                    onChange={(e) => setInstType(e.target.value)}
                    placeholder="Select or type..."
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                  <datalist id="institution-type-options">
                    <option value="School / ATL Lab" />
                    <option value="College / Polytechnic" />
                    <option value="University Research Lab" />
                    <option value="Corporate / Enterprise" />
                    <option value="STEM / Robotics Lab" />
                    <option value="Government / Tender" />
                  </datalist>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Servicing Store
                  </label>
                  <select
                    value={selectedStoreId}
                    onChange={(e) => setSelectedStoreId(e.target.value)}
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 focus:outline-none transition-all cursor-pointer"
                  >
                    {availableStores.length === 0 ? (
                      <option value="">Loading stores...</option>
                    ) : (
                      availableStores.map((s) => (
                        <option key={s.id} value={s.code}>
                          {s.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Company / Organization <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    placeholder="e.g. IIT Delhi Robotics Lab"
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Contact Name{" "}
                    <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="Full name"
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Mobile (+91) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="tel"
                    value={custMobile}
                    onChange={(e) => setCustMobile(e.target.value)}
                    placeholder="9876543210"
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="email"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    placeholder="name@organization.com"
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    GSTIN <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={gstinInput}
                    onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                    placeholder="07AAAAI0000A1Z5"
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 rounded-lg text-xs font-medium uppercase text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Billing Address
                  </label>
                  <textarea
                    rows={2}
                    value={billingAddr}
                    onChange={(e) => setBillingAddr(e.target.value)}
                    placeholder="Street, building, city, state, PIN"
                    className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-all resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Shipping Address
                  </label>
                  <textarea
                    rows={2}
                    value={shippingAddr}
                    onChange={(e) => setShippingAddr(e.target.value)}
                    placeholder="Lab / delivery location, city, state, PIN"
                    className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#003E7E] focus:ring-2 focus:ring-blue-50 px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-all resize-none"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100" />

            {/* Section 2: Line Items */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Line Items
                </h3>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeDescriptions === true}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIncludeDescriptions(checked);
                        if (checked) {
                          setItems((prev) =>
                            prev.map((it) =>
                              it.description
                                ? it
                                : {
                                  ...it,
                                  description: resolveProductDescription({
                                    id: it.productId,
                                    sku: it.productSku,
                                    name: it.productName,
                                  }),
                                },
                            ),
                          );
                        }
                      }}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-[#003E7E] focus:ring-[#003E7E] cursor-pointer"
                    />
                    <span>Include descriptions</span>
                  </label>
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {items.length} {items.length === 1 ? "item" : "items"}
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-[10.5px] uppercase tracking-wider font-semibold text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3 w-32">SKU</th>
                      <th className="py-2.5 px-3 w-28">Unit Price (₹)</th>
                      <th className="py-2.5 px-3 w-20 text-center">Qty</th>
                      <th className="py-2.5 px-3 w-20 text-center">Disc %</th>
                      <th className="py-2.5 px-3 w-28 text-right">Total</th>
                      <th className="py-2.5 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.length === 0 ? (
                      <tr className="bg-white">
                        <td
                          colSpan={7}
                          className="py-6 px-3 text-center text-xs text-slate-400"
                        >
                          No line items added yet. Search and add a product below.
                        </td>
                      </tr>
                    ) : items.map((item, idx) => {
                      const discounted =
                        item.unitPrice * (1 - item.discountPct / 100);
                      const lineTot = Math.round(discounted * item.quantity * 100) / 100;
                      const stockInfo = getCreateItemStockInfo(item);
                      const exceedsStock =
                        Boolean(stockInfo) &&
                        item.productSku !== "PRG-CUSTOM" &&
                        item.quantity > (stockInfo?.availableStock ?? Infinity);
                      return (
                        <tr
                          id={`quote-item-row-${idx}`}
                          key={idx}
                          className={`transition-colors duration-300 ${highlightedRowIdx === idx
                              ? "bg-amber-50/90 ring-2 ring-inset ring-amber-400/70"
                              : exceedsStock
                                ? "bg-amber-50/30"
                                : "bg-white"
                            }`}
                        >
                          <td className="py-2 px-3 align-top">
                            <input
                              type="text"
                              value={item.productName}
                              onChange={(e) =>
                                handleUpdateItem(
                                  idx,
                                  "productName",
                                  e.target.value,
                                )
                              }
                              className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs font-medium text-slate-900 focus:outline-none"
                            />
                            {includeDescriptions && (
                              <textarea
                                rows={2}
                                value={item.description || ""}
                                onChange={(e) =>
                                  handleUpdateItem(
                                    idx,
                                    "description",
                                    e.target.value,
                                  )
                                }
                                placeholder="Optional product description..."
                                className="w-full mt-1.5 bg-white border border-slate-200/80 focus:border-[#003E7E] px-2.5 py-1.5 rounded-md text-[11px] leading-relaxed text-slate-600 placeholder:text-slate-400 focus:outline-none resize-y"
                              />
                            )}
                            {stockInfo && item.productSku !== "PRG-CUSTOM" && (
                              exceedsStock ? (
                                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    Only <strong>{stockInfo.availableStock}</strong> available
                                    {stockInfo.reservedStock > 0
                                      ? ` (${stockInfo.physicalStock} physical · ${stockInfo.reservedStock} reserved)`
                                      : ` (${stockInfo.physicalStock} in stock)`}
                                    {" "}— {item.quantity} requested.
                                  </span>
                                  <button
                                    type="button"
                                    disabled={savingDraftForFreeze}
                                    onClick={handleSaveDraftAndFreeze}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[#2563EB] hover:bg-blue-50 font-semibold text-[10.5px] cursor-pointer whitespace-nowrap disabled:opacity-60"
                                  >
                                    <Lock className="w-3 h-3" />
                                    <span>{savingDraftForFreeze ? "Saving..." : "Request Stock Freeze"}</span>
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-1 flex items-center gap-1.5 text-[10.5px] font-medium text-slate-500">
                                  <span className={`w-1.5 h-1.5 rounded-full ${stockInfo.availableStock > 5 ? "bg-emerald-500" : stockInfo.availableStock > 0 ? "bg-amber-500" : "bg-rose-500"}`} />
                                  <span>
                                    Available: <strong className="text-slate-700 tabular-nums">{stockInfo.availableStock}</strong>
                                    {stockInfo.reservedStock > 0
                                      ? ` · ${stockInfo.reservedStock} reserved`
                                      : ` of ${stockInfo.physicalStock}`}
                                  </span>
                                </div>
                              )
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={item.productSku}
                              onChange={(e) =>
                                handleUpdateItem(
                                  idx,
                                  "productSku",
                                  e.target.value,
                                )
                              }
                              className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs text-slate-600 focus:outline-none"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={0}
                              value={item.unitPrice}
                              onChange={(e) =>
                                handleUpdateItem(
                                  idx,
                                  "unitPrice",
                                  Number(e.target.value),
                                )
                              }
                              className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 rounded-lg text-xs font-semibold text-slate-900 tabular-nums focus:outline-none"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) =>
                                handleUpdateItem(
                                  idx,
                                  "quantity",
                                  Number(e.target.value),
                                )
                              }
                              className={`w-full h-8 px-2 rounded-lg text-xs font-semibold text-center tabular-nums focus:outline-none border ${
                                exceedsStock
                                  ? "bg-amber-50 border-amber-400 text-amber-900 focus:border-amber-500"
                                  : "bg-slate-50/70 focus:bg-white border-slate-200 focus:border-[#003E7E] text-slate-900"
                              }`}
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={item.discountPct}
                              onChange={(e) =>
                                handleUpdateItem(
                                  idx,
                                  "discountPct",
                                  Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                )
                              }
                              className="w-full h-8 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2 rounded-lg text-xs font-semibold text-slate-900 text-center tabular-nums focus:outline-none"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            ₹{lineTot.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Remove item"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Once-per-quotation description permission modal */}
              {descPermissionProduct && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="desc-perm-title"
                >
                  <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl p-5 space-y-4">
                    <div className="space-y-1.5">
                      <h4
                        id="desc-perm-title"
                        className="text-sm font-semibold text-slate-900"
                      >
                        Include product descriptions?
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Show product descriptions under each line item in this quotation? This applies to all products you add here, and you can toggle it anytime.
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const target = descPermissionProduct;
                          setIncludeDescriptions(false);
                          setDescPermissionProduct(null);
                          if (target) commitAddItem(target, false);
                        }}
                        className="h-8 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
                      >
                        Names only
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = descPermissionProduct;
                          setIncludeDescriptions(true);
                          setDescPermissionProduct(null);
                          if (target) commitAddItem(target, true);
                        }}
                        className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002E5E] text-xs font-medium text-white cursor-pointer transition-colors"
                      >
                        Include descriptions
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Duplicate Product Notice */}
              {duplicateInfo && items[duplicateInfo.index] && (() => {
                const existingItem = items[duplicateInfo.index];
                const currentQty = existingItem.quantity || 1;
                return (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                  >
                    <p className="min-w-0 truncate">
                      <span className="font-medium text-slate-900">
                        {duplicateInfo.productName}
                      </span>{" "}
                      is already on line {duplicateInfo.index + 1} (qty {currentQty}).
                    </p>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => focusDuplicateRow("create", duplicateInfo.index)}
                        className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Show line {duplicateInfo.index + 1}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateItem(duplicateInfo.index, "quantity", currentQty + 1);
                          focusDuplicateRow("create", duplicateInfo.index);
                          setDuplicateInfo(null);
                        }}
                        className="font-semibold text-[#003E7E] hover:text-[#002B57] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Increase qty to {currentQty + 1}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateInfo(null)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Add Item Toolbar — Bottom of Line Items */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-slate-50/70 border border-dashed border-slate-300/90 rounded-xl p-2.5 sm:px-3">
                <div className="relative flex-1 max-w-full sm:max-w-md">
                  <div className="flex items-center gap-2 h-9 bg-white border border-slate-200 focus-within:border-[#003E7E] focus-within:ring-2 focus-within:ring-blue-500/10 rounded-lg px-3 transition-all shadow-2xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={catalogQuery}
                      onFocus={() => setCatalogOpen(true)}
                      onBlur={() => setTimeout(() => setCatalogOpen(false), 180)}
                      onChange={(e) => {
                        setCatalogQuery(e.target.value);
                        setCatalogOpen(true);
                      }}
                      placeholder="Search product by name or SKU to add..."
                      className="w-full bg-transparent text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />
                    {catalogQuery && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setCatalogQuery("");
                        }}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Clear product search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {catalogOpen && (
                    <div className="absolute left-0 bottom-full mb-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden">
                      <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {catalogLoading ? (
                          <div className="px-3 py-3 text-xs text-slate-400 text-center">
                            Searching catalog...
                          </div>
                        ) : catalogResults.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-slate-400 text-center">
                            No matching products found.
                          </div>
                        ) : (
                          catalogResults.map((p) => {
                            const alreadyInList = isProductAlreadyAdded(p) !== -1;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleAddItem({
                                    id: p.id,
                                    name: p.name,
                                    sku: p.sku,
                                    price: p.price,
                                  } as Product);
                                  setCatalogQuery("");
                                  setCatalogOpen(false);
                                }}
                                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${alreadyInList ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50"
                                  }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-semibold text-slate-800 truncate">
                                      {p.name}
                                    </p>
                                    {alreadyInList && (
                                      <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                                        Added
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10.5px] font-mono text-slate-400">
                                    {p.sku}
                                  </p>
                                </div>
                                <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                                  ₹{p.price.toLocaleString("en-IN")}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setItems((prev) => [
                            ...prev,
                            {
                              productName: catalogQuery.trim() || "Custom Item",
                              productSku: "PRG-CUSTOM",
                              unitPrice: 0,
                              quantity: 1,
                              discountPct: 0,
                            },
                          ]);
                          setCatalogQuery("");
                          setCatalogOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold text-[#003E7E] bg-slate-50/80 hover:bg-slate-100 border-t border-slate-100 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          Add custom item{catalogQuery.trim() ? `: "${catalogQuery.trim()}"` : ""}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  <select
                    onChange={(e) => {
                      const found = PRODUCTS.find((p) => p.id === e.target.value);
                      if (found) handleAddItem(found);
                      e.target.value = "";
                    }}
                    defaultValue=""
                    className="h-9 flex-1 sm:flex-none bg-white hover:bg-slate-50 border border-slate-200 text-xs font-medium px-3 rounded-lg text-slate-700 focus:outline-none focus:border-[#003E7E] cursor-pointer sm:w-[210px] shadow-2xs"
                  >
                    <option value="" disabled>
                      + Select from catalog...
                    </option>
                    {PRODUCTS.map((p) => {
                      const alreadyInList = isProductAlreadyAdded(p) !== -1;
                      return (
                        <option key={p.id} value={p.id}>
                          {alreadyInList ? `✓ ${p.name} (Already added)` : `${p.name} (₹${p.price})`}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        {
                          productName: catalogQuery.trim() || "Custom Item",
                          productSku: "PRG-CUSTOM",
                          description: "",
                          unitPrice: 0,
                          quantity: 1,
                          discountPct: 0,
                        },
                      ])
                    }
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#003E7E] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs transition-colors shrink-0"
                    title="Add a custom product not in inventory"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Custom Item</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Section 3: Notes & Totals */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 bg-slate-50/70 p-5 rounded-xl border border-slate-200/80">
              <div className="lg:col-span-7 space-y-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Notes / Scope
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional project scope or delivery instructions"
                    className="w-full bg-white border border-slate-200 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Commercial Terms
                  </label>
                  <textarea
                    rows={3}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    className="w-full bg-white border border-slate-200 focus:border-[#003E7E] px-3 py-2 rounded-lg text-xs text-slate-700 leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-4 space-y-2.5 text-xs text-slate-600 self-end">
                <div className="flex justify-between items-center">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    ₹{formSubtotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span>GST Rate (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={gstRate}
                    onChange={(e) =>
                      setGstRate(Math.min(28, Math.max(0, Number(e.target.value) || 0)))
                    }
                    className="w-24 h-8 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 text-right rounded-lg font-semibold text-slate-900 tabular-nums focus:outline-none"
                  />
                </div>
                <div className="flex justify-between items-center">
                  <span>GST Amount</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    ₹{formTax.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span>Freight / Shipping (₹)</span>
                  <input
                    type="number"
                    min={0}
                    value={shippingFee}
                    onChange={(e) => setShippingFee(Math.max(0, Number(e.target.value) || 0))}
                    className="w-24 h-8 bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#003E7E] px-2.5 text-right rounded-lg font-semibold text-slate-900 tabular-nums focus:outline-none"
                  />
                </div>
                <div className="flex justify-between items-center border-t border-slate-100 pt-3 text-sm font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span className="text-base font-extrabold text-[#003E7E] tabular-nums">
                    ₹{formGrandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-4 bg-slate-50/60 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsCreatingNew(false)}
              className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingDraftForFreeze || items.filter((i) => i.productId).length === 0}
              onClick={handleSaveDraftAndFreeze}
              className="h-9 px-4 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-[#2563EB] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
              title="Save this quotation and send one stock freeze request for all selected products"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {savingDraftForFreeze
                  ? "Saving..."
                  : `Request Stock Freeze (${items.filter((i) => i.productId).length})`}
              </span>
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-lg bg-[#003E7E] hover:bg-[#002D5C] text-white text-xs font-semibold cursor-pointer transition-colors shadow-xs"
            >
              Save Quotation Draft
            </button>
          </div>
        </form>
      ) : selectedDoc ? (
        /* Document Viewer & Printable Sheet */
        <div className="space-y-6">
          <div className="bg-white px-4 py-3 rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3 print:hidden">
            {/* Left: Back + Quote # + Status */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setMoreActionsOpen(false);
                  setSelectedDoc(null);
                }}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <span className="font-mono font-bold text-sm text-slate-900 truncate">
                {selectedDoc.quoteNumber}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md ${selectedDoc.status === "ACCEPTED" || selectedDoc.status === "CONVERTED"
                    ? "bg-emerald-50 text-emerald-700"
                    : selectedDoc.status === "SENT"
                      ? "bg-sky-50 text-sky-700"
                      : selectedDoc.status === "REQUESTED" || selectedDoc.status === "NEGOTIATION"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-slate-100 text-slate-700"
                  }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${selectedDoc.status === "ACCEPTED" || selectedDoc.status === "CONVERTED"
                      ? "bg-emerald-500"
                      : selectedDoc.status === "SENT"
                        ? "bg-sky-500"
                        : selectedDoc.status === "REQUESTED" || selectedDoc.status === "NEGOTIATION"
                          ? "bg-amber-500"
                          : "bg-slate-400"
                    }`}
                />
                {selectedDoc.status === "REQUESTED"
                  ? "New Enquiry"
                  : selectedDoc.status.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
              </span>
              {selectedDoc.status === "CONVERTED" && selectedDoc.order && (
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                  <CheckCircle2 className="w-3 h-3" />
                  {getInvoiceNumberDisplay(selectedDoc)} · {selectedDoc.order.orderNumber}
                </span>
              )}
            </div>

            {/* Right: Edit + Print + 1 Stage Primary Action + More Menu */}
            <div className="flex items-center gap-2">
              {selectedDoc.status !== "CONVERTED" && !isEditingDoc && (
                <button
                  type="button"
                  onClick={startEditingDoc}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handlePrintPhase(docPhase)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>

              {/* Single Stage-Aware Primary Action */}
              {["DRAFT", "REQUESTED", "UNDER_REVIEW", "NEGOTIATION"].includes(
                selectedDoc.status,
              ) ? (
                <button
                  type="button"
                  onClick={() =>
                    handleStatusUpdate(
                      selectedDoc.id,
                      "SENT",
                      "Sent official quote to customer",
                    )
                  }
                  className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002D5C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Quote</span>
                </button>
              ) : selectedDoc.status === "SENT" && !getActiveProforma(selectedDoc) ? (
                <button
                  type="button"
                  onClick={handleOpenProformaModal}
                  className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002D5C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Generate Proforma</span>
                </button>
              ) : !["CONVERTED", "REJECTED", "CANCELLED", "EXPIRED"].includes(
                selectedDoc.status,
              ) ? (
                <button
                  type="button"
                  onClick={() => handleConvertToOrder(selectedDoc.id)}
                  disabled={convertingLoading}
                  className="h-8 px-3.5 rounded-lg bg-[#003E7E] hover:bg-[#002D5C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>
                    {convertingLoading ? "Generating..." : "Generate Tax Invoice"}
                  </span>
                </button>
              ) : null}

              {/* Overflow More Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreActionsOpen((v) => !v)}
                  onBlur={() => setTimeout(() => setMoreActionsOpen(false), 160)}
                  aria-label="More actions"
                  className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {moreActionsOpen && (() => {
                  const { waUrl, mailUrl } = buildSharePayload(selectedDoc, docPhase);
                  const canProforma =
                    !["REJECTED", "CANCELLED", "EXPIRED"].includes(selectedDoc.status) &&
                    !getActiveProforma(selectedDoc) &&
                    selectedDoc.status !== "SENT";
                  const canInvoice =
                    !["CONVERTED", "REJECTED", "CANCELLED", "EXPIRED"].includes(selectedDoc.status) &&
                    ["DRAFT", "REQUESTED", "UNDER_REVIEW", "NEGOTIATION", "SENT"].includes(selectedDoc.status) &&
                    !(selectedDoc.status === "SENT" && getActiveProforma(selectedDoc));

                  return (
                    <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-40 text-xs">
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const revs = selectedDoc.revisions || [];
                          setCompareRevA(revs[0]?.id || "");
                          setCompareRevB(revs[1]?.id || revs[0]?.id || "");
                          setShowRevisionModal(true);
                          setMoreActionsOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-slate-400" />
                        <span>Document History ({selectedDoc.revisions?.length || 1})</span>
                      </button>

                      {(canProforma || canInvoice) && (
                        <div className="my-1 border-t border-slate-100" />
                      )}

                      {canProforma && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setMoreActionsOpen(false);
                            handleOpenProformaModal();
                          }}
                          className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Generate Proforma</span>
                        </button>
                      )}

                      {canInvoice && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setMoreActionsOpen(false);
                            handleConvertToOrder(selectedDoc.id);
                          }}
                          className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-purple-600" />
                          <span>Generate Tax Invoice</span>
                        </button>
                      )}

                      <div className="my-1 border-t border-slate-100" />

                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setMoreActionsOpen(false);
                          handleDeleteQuotation(selectedDoc.id, selectedDoc.quoteNumber);
                        }}
                        className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Quote</span>
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Document Journey — Interconnected Lifecycle */}
          {(() => {
            const activePi = getActiveProforma(selectedDoc);
            const activeInv = getActiveTaxInvoice(selectedDoc);
            const revs = selectedDoc.revisions || [];
            const latestRev =
              revs.find((r) => r.id === selectedDoc.approvedRevisionId) ||
              revs.find((r) => r.isApproved) ||
              revs[0] ||
              null;

            return (
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3 print:hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#003E7E]" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Document Journey
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Quotation → Revisions → Proforma Invoice → Tax Invoice
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {/* 1. Original Quotation */}
                  <div
                    className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${docPhase === "QUOTE"
                        ? "border-[#003E7E] bg-[#003E7E]/5 ring-1 ring-[#003E7E]/20"
                        : "border-slate-200 bg-white"
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          1. Original Quotation
                        </span>
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {selectedDoc.status}
                        </span>
                      </div>
                      <p className="font-mono text-xs font-bold text-slate-900 mt-1">
                        {selectedDoc.quoteNumber}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {new Date(selectedDoc.createdAt).toLocaleDateString(
                          "en-IN",
                        )}{" "}
                        •{" "}
                        <span className="font-mono font-semibold text-slate-800">
                          ₹
                          {(selectedDoc.grandTotal || 0).toLocaleString(
                            "en-IN",
                          )}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleViewPhase("QUOTE")}
                        className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintPhase("QUOTE")}
                        className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        PDF
                      </button>
                    </div>
                  </div>

                  {/* 2. Latest Revision */}
                  <div className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          2. Latest Revision
                        </span>
                        {latestRev?.isApproved ? (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                            Approved
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                            {revs.length || 1} Revs
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs font-bold text-slate-900 mt-1">
                        Revision #{latestRev?.revisionNumber || 1}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {latestRev?.createdAt
                          ? new Date(latestRev.createdAt).toLocaleDateString(
                            "en-IN",
                          )
                          : new Date(selectedDoc.updatedAt || selectedDoc.createdAt).toLocaleDateString(
                            "en-IN",
                          )}{" "}
                        •{" "}
                        <span className="font-mono font-semibold text-slate-800">
                          ₹
                          {(
                            latestRev?.grandTotal ?? selectedDoc.grandTotal ?? 0
                          ).toLocaleString("en-IN")}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCompareRevA(revs[0]?.id || "");
                          setCompareRevB(revs[1]?.id || revs[0]?.id || "");
                          setShowRevisionModal(true);
                        }}
                        className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer flex items-center gap-1"
                      >
                        <GitCompare className="w-3 h-3" /> History &amp; Compare
                      </button>
                    </div>
                  </div>

                  {/* 3. Proforma Invoice */}
                  <div
                    className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${docPhase === "PROFORMA"
                        ? "border-[#003E7E] bg-[#003E7E]/5 ring-1 ring-[#003E7E]/20"
                        : activePi
                          ? "border-slate-200 bg-white"
                          : "border-dashed border-slate-200 bg-slate-50/60"
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          3. Proforma Invoice
                        </span>
                        {activePi ? (
                          <select
                            value={activePi.status}
                            onChange={(e) =>
                              handleProformaStatusUpdate(
                                activePi.id,
                                e.target
                                  .value as ProformaInvoiceRecord["status"],
                              )
                            }
                            className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer"
                          >
                            <option value="DRAFT">DRAFT</option>
                            <option value="ISSUED">ISSUED</option>
                            <option value="SENT">SENT</option>
                            <option value="PAID">PAID</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        ) : (
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                            Not Issued
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs font-bold text-slate-900 mt-1 truncate">
                        {activePi
                          ? activePi.proformaNumber
                          : "Pending Generation"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {activePi ? (
                          <>
                            {new Date(activePi.createdAt).toLocaleDateString(
                              "en-IN",
                            )}{" "}
                            •{" "}
                            <span className="font-mono font-semibold text-slate-800">
                              ₹{(activePi.grandTotal || 0).toLocaleString("en-IN")}
                            </span>
                          </>
                        ) : (
                          "Generate from approved quote"
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      {activePi ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleViewPhase("PROFORMA")}
                            className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintPhase("PROFORMA")}
                            className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            PDF
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenProformaModal}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                        >
                          Generate Proforma
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 4. Tax Invoice */}
                  <div
                    className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${docPhase === "INVOICE"
                        ? "border-[#003E7E] bg-[#003E7E]/5 ring-1 ring-[#003E7E]/20"
                        : activeInv
                          ? "border-slate-200 bg-white"
                          : "border-dashed border-slate-200 bg-slate-50/60"
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          4. Tax Invoice
                        </span>
                        {activeInv ? (
                          <select
                            value={activeInv.status || "ISSUED"}
                            onChange={(e) =>
                              handleTaxInvoiceStatusUpdate(
                                activeInv.id,
                                e.target.value as TaxInvoiceRecord["status"],
                              )
                            }
                            className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 cursor-pointer"
                          >
                            <option value="DRAFT">DRAFT</option>
                            <option value="ISSUED">ISSUED</option>
                            <option value="PARTIALLY_PAID">
                              PARTIALLY PAID
                            </option>
                            <option value="PAID">PAID</option>
                            <option value="OVERDUE">OVERDUE</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        ) : (
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                            Not Issued
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs font-bold text-slate-900 mt-1 truncate">
                        {activeInv
                          ? activeInv.invoiceNumber
                          : "Pending Conversion"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {activeInv ? (
                          <>
                            {new Date(activeInv.createdAt).toLocaleDateString(
                              "en-IN",
                            )}{" "}
                            •{" "}
                            <span className="font-mono font-semibold text-slate-800">
                              ₹
                              {(
                                activeInv.totalAmount ||
                                selectedDoc.grandTotal ||
                                0
                              ).toLocaleString("en-IN")}
                            </span>
                          </>
                        ) : (
                          "Generate directly or after Proforma"
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      {activeInv ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleViewPhase("INVOICE")}
                            className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintPhase("INVOICE")}
                            className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            PDF
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleConvertToOrder(selectedDoc.id)}
                          disabled={
                            convertingLoading ||
                            ["REJECTED", "CANCELLED", "EXPIRED"].includes(
                              selectedDoc.status,
                            )
                          }
                          className="text-[11px] font-semibold px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white cursor-pointer disabled:opacity-60"
                        >
                          {convertingLoading
                            ? "Generating..."
                            : "Generate Tax Invoice"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Generate Proforma Invoice Confirmation Modal */}
          {showProformaModal && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print:hidden">
              <form
                onSubmit={handleGenerateProforma}
                className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-xl w-full p-6 space-y-4"
              >
                <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Generate Proforma Invoice
                    </h3>
                    <p className="text-xs text-slate-500">
                      From Quotation{" "}
                      <span className="font-mono font-semibold text-slate-700">
                        {selectedDoc.quoteNumber}
                      </span>{" "}
                      (Rev #
                      {selectedDoc.revisions?.[0]?.revisionNumber || 1}) •{" "}
                      {selectedDoc.companyName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProformaModal(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer:</span>
                    <span className="font-semibold text-slate-900">
                      {selectedDoc.customerName} ({selectedDoc.customerPhone})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Line Items:</span>
                    <span className="font-semibold text-slate-900">
                      {selectedDoc.items?.length || 0} items (Subtotal ₹
                      {(selectedDoc.subtotal || 0).toLocaleString("en-IN")})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      GST ({selectedDoc.taxRate || 18}%):
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      ₹{(selectedDoc.taxAmount || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Shipping / Freight Adjustment (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={proformaAdjustments.shippingCharge}
                      onChange={(e) =>
                        setProformaAdjustments((p) => ({
                          ...p,
                          shippingCharge: parseFloat(e.target.value) || 0,
                        }))
                      }
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Proforma Valid Until
                    </label>
                    <input
                      type="date"
                      value={proformaAdjustments.validUntil}
                      onChange={(e) =>
                        setProformaAdjustments((p) => ({
                          ...p,
                          validUntil: e.target.value,
                        }))
                      }
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Payment &amp; Proforma Terms
                  </label>
                  <textarea
                    rows={3}
                    value={proformaAdjustments.terms}
                    onChange={(e) =>
                      setProformaAdjustments((p) => ({
                        ...p,
                        terms: e.target.value,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <div className="text-xs">
                    <span className="text-slate-500">Proforma Total: </span>
                    <span className="font-mono font-black text-sm text-[#003E7E]">
                      ₹
                      {(
                        (selectedDoc.subtotal || 0) -
                        (selectedDoc.discountAmount || 0) +
                        (selectedDoc.taxAmount || 0) +
                        (Number(proformaAdjustments.shippingCharge) || 0)
                      ).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProformaModal(false)}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={generatingProforma}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {generatingProforma
                        ? "Generating..."
                        : "Confirm & Generate Proforma"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* Revision History & Comparison Modal */}
          {showRevisionModal && (() => {
            const revs = selectedDoc.revisions || [];
            const activeRevId = compareRevA || revs[0]?.id || "";
            const selectedRev =
              revs.find((r) => r.id === activeRevId) || revs[0] || null;
            const isComparing = revs.length >= 2 && compareRevB && compareRevB !== activeRevId;

            const parseSnap = (rev: QuotationRevisionRecord | null) => {
              if (!rev?.snapshotJson) return {} as Record<string, unknown>;
              try {
                return JSON.parse(rev.snapshotJson) as Record<string, unknown>;
              } catch {
                return {} as Record<string, unknown>;
              }
            };

            const fmtCurrency = (val: unknown) =>
              `₹${Number(val || 0).toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`;

            const selectedSnap = parseSnap(selectedRev);
            const selectedSnapItems = Array.isArray(selectedSnap.items)
              ? (selectedSnap.items as QuotationItem[])
              : selectedDoc.items || [];

            return (
              <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 print:hidden">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[88vh] flex flex-col overflow-hidden">
                  {/* Modal Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50/70">
                    <div>
                      <div className="flex items-center gap-2">
                        <History className="w-4 h-4 text-[#003E7E]" />
                        <h3 className="text-base font-bold text-slate-900">
                          Revision History &amp; Audit Trail
                        </h3>
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-200/80 text-slate-800">
                          {selectedDoc.quoteNumber}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-[#003E7E] border border-blue-200">
                          {revs.length || 1}{" "}
                          {(revs.length || 1) === 1 ? "Revision" : "Revisions"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Every edit &amp; status transition is preserved as an
                        immutable snapshot under the same Quotation ID.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRevisionModal(false)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* 2-Pane Body: Left Timeline, Right Snapshot / Comparison */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
                    {/* Left Pane: Vertical Revision Timeline */}
                    <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                        <span>Timeline (Newest First)</span>
                        {revs.length >= 2 && (
                          <span className="text-[#003E7E]">
                            Click to inspect
                          </span>
                        )}
                      </div>

                      {revs.length === 0 ? (
                        <div className="p-4 rounded-xl border border-[#003E7E]/30 bg-white space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-xs text-slate-900">
                              Revision #1 · Original
                            </span>
                            <span className="font-mono font-bold text-xs text-slate-900">
                              {fmtCurrency(selectedDoc.grandTotal)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Initial quotation created on{" "}
                            {new Date(selectedDoc.createdAt).toLocaleString(
                              "en-IN",
                            )}
                          </p>
                        </div>
                      ) : (
                        <div className="relative pl-4 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
                          {revs.map((rev, idx) => {
                            const isSelected = rev.id === activeRevId;
                            const prevRev = revs[idx + 1];
                            const revTotal =
                              typeof rev.grandTotal === "number"
                                ? rev.grandTotal
                                : Number(parseSnap(rev).grandTotal ?? selectedDoc.grandTotal ?? 0);
                            const prevTotal = prevRev
                              ? typeof prevRev.grandTotal === "number"
                                ? prevRev.grandTotal
                                : Number(parseSnap(prevRev).grandTotal ?? 0)
                              : null;
                            const delta =
                              prevTotal !== null ? revTotal - prevTotal : null;

                            return (
                              <div key={rev.id} className="relative">
                                <span
                                  className={`absolute -left-4 top-4 w-3.5 h-3.5 rounded-full border-2 ${isSelected
                                      ? "bg-[#003E7E] border-white ring-2 ring-[#003E7E]/30"
                                      : rev.isApproved
                                        ? "bg-emerald-500 border-white"
                                        : "bg-slate-300 border-white"
                                    }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setCompareRevA(rev.id)}
                                  className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${isSelected
                                      ? "bg-white border-[#003E7E] ring-1 ring-[#003E7E]/20 shadow-xs"
                                      : "bg-white/80 border-slate-200 hover:border-slate-300 hover:bg-white"
                                    }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-bold text-xs text-slate-900">
                                        Revision #{rev.revisionNumber}
                                      </span>
                                      {idx === 0 && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-50 text-[#003E7E]">
                                          Latest
                                        </span>
                                      )}
                                      {rev.isApproved && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                                          Approved
                                        </span>
                                      )}
                                    </div>
                                    <span className="font-mono font-bold text-xs text-slate-900">
                                      {fmtCurrency(revTotal)}
                                    </span>
                                  </div>

                                  <p className="text-xs text-slate-700 leading-snug">
                                    {rev.changeNotes || "Quotation updated"}
                                  </p>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                                    <span className="font-medium">
                                      By{" "}
                                      <strong className="text-slate-700">
                                        {rev.changedByName || rev.changedByRole}
                                      </strong>
                                    </span>
                                    <div className="flex items-center gap-2">
                                      {delta !== null && Math.abs(delta) > 0.01 && (
                                        <span
                                          className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded ${delta > 0
                                              ? "bg-amber-50 text-amber-700"
                                              : "bg-emerald-50 text-emerald-700"
                                            }`}
                                        >
                                          {delta > 0 ? "+" : ""}
                                          {fmtCurrency(delta)}
                                        </span>
                                      )}
                                      <span>
                                        {new Date(rev.createdAt).toLocaleString(
                                          "en-IN",
                                          {
                                            day: "2-digit",
                                            month: "short",
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          },
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right Pane: Snapshot Inspector & Side-by-Side Comparison */}
                    <div className="lg:col-span-7 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
                      {revs.length >= 2 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <GitCompare className="w-3.5 h-3.5 text-[#003E7E]" />
                            Compare with another revision:
                          </span>
                          <select
                            value={compareRevB}
                            onChange={(e) => setCompareRevB(e.target.value)}
                            className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono bg-slate-50"
                          >
                            <option value="">Inspect Selected Only</option>
                            {revs
                              .filter((r) => r.id !== activeRevId)
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  Compare vs Rev #{r.revisionNumber}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}

                      {isComparing ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {[activeRevId, compareRevB].map((revId, colIdx) => {
                            const rev = revs.find((r) => r.id === revId) || null;
                            const snap = parseSnap(rev);
                            const snapItems = Array.isArray(snap.items)
                              ? (snap.items as QuotationItem[])
                              : [];
                            return (
                              <div
                                key={`${revId}-${colIdx}`}
                                className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3"
                              >
                                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                                  <div>
                                    <span className="font-mono font-bold text-slate-900 block">
                                      Revision #{rev?.revisionNumber || "-"}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      {String(
                                        snap.status || selectedDoc.status,
                                      )}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-sm text-[#003E7E]">
                                    {fmtCurrency(
                                      rev?.grandTotal ?? snap.grandTotal ?? 0,
                                    )}
                                  </span>
                                </div>
                                <div className="space-y-1 text-[11px] text-slate-600">
                                  <div className="flex justify-between">
                                    <span>Subtotal:</span>
                                    <span className="font-mono font-semibold text-slate-900">
                                      {fmtCurrency(
                                        rev?.subtotal ?? snap.subtotal ?? 0,
                                      )}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Discount:</span>
                                    <span className="font-mono font-semibold text-emerald-700">
                                      -
                                      {fmtCurrency(
                                        rev?.discountAmount ??
                                        snap.discountAmount ??
                                        0,
                                      )}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>GST:</span>
                                    <span className="font-mono font-semibold text-slate-900">
                                      {fmtCurrency(
                                        rev?.taxAmount ?? snap.taxAmount ?? 0,
                                      )}
                                    </span>
                                  </div>
                                </div>
                                {snapItems.length > 0 && (
                                  <div className="border-t border-slate-200 pt-2 space-y-1.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                      Line Items ({snapItems.length})
                                    </span>
                                    {snapItems.map((it, idx) => (
                                      <div
                                        key={idx}
                                        className="flex justify-between text-[11px] text-slate-700"
                                      >
                                        <span className="truncate pr-2">
                                          {it.productName} ({it.quantity}x)
                                        </span>
                                        <span className="font-mono shrink-0">
                                          {fmtCurrency(it.unitPrice)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                Snapshot Details
                              </span>
                              <h4 className="text-sm font-bold text-slate-900 mt-0.5">
                                Revision #{selectedRev?.revisionNumber || 1} —{" "}
                                {String(
                                  selectedSnap.companyName ||
                                  selectedDoc.companyName,
                                )}
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                Status:{" "}
                                <strong className="text-slate-800">
                                  {String(
                                    selectedSnap.status || selectedDoc.status,
                                  )}
                                </strong>{" "}
                                • Attn:{" "}
                                {String(
                                  selectedSnap.customerName ||
                                  selectedDoc.customerName,
                                )}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                Snapshot Total
                              </span>
                              <span className="font-mono text-base font-black text-[#003E7E]">
                                {fmtCurrency(
                                  selectedRev?.grandTotal ??
                                  selectedSnap.grandTotal ??
                                  selectedDoc.grandTotal,
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="border border-slate-200 rounded-xl overflow-hidden">
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                <tr>
                                  <th className="py-2 px-3">Item</th>
                                  <th className="py-2 px-3 text-center">Qty</th>
                                  <th className="py-2 px-3 text-right">Rate</th>
                                  <th className="py-2 px-3 text-right">
                                    Disc %
                                  </th>
                                  <th className="py-2 px-3 text-right">
                                    Total
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {selectedSnapItems.map((it, idx) => {
                                  const qty = it.quantity || 1;
                                  const lineTotal =
                                    it.total ??
                                    qty *
                                    (it.unitPrice || 0) *
                                    (1 - (it.discountPct || 0) / 100);
                                  return (
                                    <tr
                                      id={`edit-quote-item-row-${idx}`}
                                      key={idx}
                                      className={`transition-colors duration-300 ${editHighlightedRowIdx === idx
                                          ? "bg-amber-50/90 ring-2 ring-inset ring-amber-400/70"
                                          : "bg-white"
                                        }`}
                                    >
                                      <td className="py-2 px-3 font-medium text-slate-900">
                                        {it.productName}
                                      </td>
                                      <td className="py-2 px-3 text-center font-mono">
                                        {qty}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono">
                                        {fmtCurrency(it.unitPrice)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono text-emerald-700">
                                        {it.discountPct || 0}%
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                                        {fmtCurrency(lineTotal)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          <div className="flex justify-end">
                            <div className="w-64 space-y-1 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3">
                              <div className="flex justify-between text-slate-600">
                                <span>Subtotal:</span>
                                <span className="font-mono font-semibold text-slate-900">
                                  {fmtCurrency(
                                    selectedRev?.subtotal ??
                                    selectedSnap.subtotal ??
                                    selectedDoc.subtotal,
                                  )}
                                </span>
                              </div>
                              <div className="flex justify-between text-emerald-700">
                                <span>Discount:</span>
                                <span className="font-mono font-semibold">
                                  -
                                  {fmtCurrency(
                                    selectedRev?.discountAmount ??
                                    selectedSnap.discountAmount ??
                                    selectedDoc.discountAmount,
                                  )}
                                </span>
                              </div>
                              <div className="flex justify-between text-slate-600">
                                <span>GST:</span>
                                <span className="font-mono font-semibold text-slate-900">
                                  {fmtCurrency(
                                    selectedRev?.taxAmount ??
                                    selectedSnap.taxAmount ??
                                    selectedDoc.taxAmount,
                                  )}
                                </span>
                              </div>
                              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-xs font-bold text-slate-900">
                                <span>Grand Total:</span>
                                <span className="font-mono text-[#003E7E]">
                                  {fmtCurrency(
                                    selectedRev?.grandTotal ??
                                    selectedSnap.grandTotal ??
                                    selectedDoc.grandTotal,
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Printable Letterhead — Official Prayog India Invoice Template (or Edit Mode) */}
          {isEditingDoc ? (
            <form
              onSubmit={handleSaveEditedDoc}
              className="max-w-5xl mx-auto bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Edit Quotation / Proforma Details &amp; Pricing
                  </h2>
                  <p className="text-xs text-slate-500">
                    Update customer details, products, unit rates, discounts,
                    GST, and terms for {selectedDoc.quoteNumber}.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingDoc(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-1.5 rounded-lg bg-[#0084FF] hover:bg-[#0070DB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingEdit ? "Saving..." : "Save Changes"}</span>
                  </button>
                </div>
              </div>

              {/* Customer & Institution Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company / Institution Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={editForm.companyName}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, companyName: e.target.value }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Person{" "}
                    <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={editForm.customerName}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        customerName: e.target.value,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Phone *
                  </label>
                  <input
                    required
                    type="text"
                    value={editForm.customerPhone}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        customerPhone: e.target.value,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email *
                  </label>
                  <input
                    required
                    type="email"
                    value={editForm.customerEmail}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        customerEmail: e.target.value,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Customer GSTIN
                  </label>
                  <input
                    type="text"
                    value={editForm.gstin}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, gstin: e.target.value }))
                    }
                    placeholder="Optional"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={editForm.validUntil}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, validUntil: e.target.value }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Shipping / Billing Address
                  </label>
                  <input
                    type="text"
                    value={editForm.shippingAddress}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        shippingAddress: e.target.value,
                        billingAddress: e.target.value,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#0084FF]"
                  />
                </div>
              </div>

              {/* Editable Products & Pricing Table */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Products, Unit Rates &amp; Discounts
                  </h3>
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {editItems.length} {editItems.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <tr>
                        <th className="p-2.5">Product Description</th>
                        <th className="p-2.5 w-32">SKU</th>
                        <th className="p-2.5 w-28">Rate (₹)</th>
                        <th className="p-2.5 w-20">Qty</th>
                        <th className="p-2.5 w-24">Disc %</th>
                        <th className="p-2.5 w-28 text-right">Line Total</th>
                        <th className="p-2.5 w-12 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {editItems.map((item, idx) => {
                        const qty = Math.max(1, Number(item.quantity) || 1);
                        const rate = Number(item.unitPrice) || 0;
                        const disc = Math.max(
                          0,
                          Math.min(100, Number(item.discountPct) || 0),
                        );
                        const lineTotal =
                          qty * rate * (1 - disc / 100);
                        return (
                          <tr
                            id={`edit-quote-item-row-${idx}`}
                            key={idx}
                            className={`transition-colors duration-300 ${editHighlightedRowIdx === idx
                                ? "bg-amber-50/90 ring-2 ring-inset ring-amber-400/70"
                                : "bg-white"
                              }`}
                          >
                            <td className="p-2">
                              <input
                                type="text"
                                required
                                value={item.productName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, productName: val }
                                        : it,
                                    ),
                                  );
                                }}
                                className="w-full border border-slate-200 rounded px-2 py-1.5 text-slate-900 font-medium"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={item.productSku}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, productSku: val }
                                        : it,
                                    ),
                                  );
                                }}
                                className="w-full border border-slate-200 rounded px-2 py-1.5 font-mono text-slate-700"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.unitPrice}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setEditItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, unitPrice: val } : it,
                                    ),
                                  );
                                }}
                                className="w-full border border-slate-200 rounded px-2 py-1.5 font-mono font-bold text-slate-900"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    parseInt(e.target.value, 10) || 1,
                                  );
                                  setEditItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, quantity: val } : it,
                                    ),
                                  );
                                }}
                                className="w-full border border-slate-200 rounded px-2 py-1.5 font-mono font-bold text-center text-slate-900"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="any"
                                value={item.discountPct}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    Math.min(100, parseFloat(e.target.value) || 0),
                                  );
                                  setEditItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, discountPct: val }
                                        : it,
                                    ),
                                  );
                                }}
                                className="w-full border border-slate-200 rounded px-2 py-1.5 font-mono text-center text-emerald-700 font-semibold"
                              />
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-slate-900">
                              ₹{Math.round(lineTotal).toLocaleString("en-IN")}
                            </td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditItems((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                title="Remove Item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Duplicate Product Notice (Edit Form) */}
                {editDuplicateInfo && editItems[editDuplicateInfo.index] && (() => {
                  const existingItem = editItems[editDuplicateInfo.index];
                  const currentQty = existingItem.quantity || 1;
                  return (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                    >
                      <p className="min-w-0 truncate">
                        <span className="font-medium text-slate-900">
                          {editDuplicateInfo.productName}
                        </span>{" "}
                        is already on line {editDuplicateInfo.index + 1} (qty {currentQty}).
                      </p>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => focusDuplicateRow("edit", editDuplicateInfo.index)}
                          className="font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Show line {editDuplicateInfo.index + 1}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const targetIdx = editDuplicateInfo.index;
                            setEditItems((prev) =>
                              prev.map((it, i) =>
                                i === targetIdx
                                  ? { ...it, quantity: currentQty + 1 }
                                  : it,
                              ),
                            );
                            focusDuplicateRow("edit", targetIdx);
                            setEditDuplicateInfo(null);
                          }}
                          className="font-semibold text-[#003E7E] hover:text-[#002B57] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Increase qty to {currentQty + 1}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditDuplicateInfo(null)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          aria-label="Dismiss"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Add Product Toolbar — Bottom of Edit Line Items */}
                <div className="flex flex-wrap items-center justify-end gap-2 bg-slate-50/70 border border-dashed border-slate-300/90 rounded-xl p-2.5 sm:px-3">
                  <select
                    onChange={(e) => {
                      const prod = PRODUCTS.find(
                        (p: Product) => p.id === e.target.value,
                      );
                      if (prod) {
                        const existingIdx = findProductIndexInList(editItems, prod);
                        if (existingIdx !== -1) {
                          setEditDuplicateInfo({
                            index: existingIdx,
                            productName: prod.name,
                          });
                          focusDuplicateRow("edit", existingIdx);
                        } else {
                          setEditDuplicateInfo(null);
                          setEditItems((prev) => [
                            ...prev,
                            {
                              productId: prod.id,
                              productName: prod.name,
                              productSku: prod.sku,
                              unitPrice: prod.price,
                              quantity: 1,
                              discountPct: 0,
                            },
                          ]);
                        }
                        e.target.value = "";
                      }
                    }}
                    className="h-9 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg px-3 text-xs font-medium text-[#003E7E] focus:outline-none focus:border-[#003E7E] cursor-pointer shadow-2xs"
                    defaultValue=""
                  >
                    <option value="">+ Add Catalog Product...</option>
                    {PRODUCTS.map((p: Product) => {
                      const alreadyInList = findProductIndexInList(editItems, p) !== -1;
                      return (
                        <option key={p.id} value={p.id}>
                          {alreadyInList
                            ? `✓ ${p.name} (Already added)`
                            : `${p.name} (₹${p.price})`}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setEditItems((prev) => [
                        ...prev,
                        {
                          productName: "Custom Hardware / Kit",
                          productSku: "PRG-CUSTOM",
                          unitPrice: 0,
                          quantity: 1,
                          discountPct: 0,
                        },
                      ])
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shadow-2xs transition-colors"
                  >
                    + Custom Item
                  </button>
                </div>
              </div>

              {/* Tax, Shipping, Terms & Live Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 text-xs">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        GST Rate (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="28"
                        step="any"
                        value={editForm.taxRate}
                        onChange={(e) =>
                          setEditForm((p) => ({
                            ...p,
                            taxRate: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Shipping / Freight (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={editForm.shippingCharge}
                        onChange={(e) =>
                          setEditForm((p) => ({
                            ...p,
                            shippingCharge: parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 font-mono text-slate-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Terms &amp; Conditions
                    </label>
                    <textarea
                      rows={3}
                      value={editForm.terms}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, terms: e.target.value }))
                      }
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 h-fit">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal:</span>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{editTotals.subtotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount:</span>
                    <span className="font-mono font-bold">
                      -₹{editTotals.totalDiscount.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST ({editForm.taxRate}%):</span>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{editTotals.taxAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Shipping:</span>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{Number(editForm.shippingCharge || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-black text-slate-900">
                    <span>Grand Total:</span>
                    <span className="font-mono text-[#0084FF]">
                      ₹{editTotals.grandTotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>
            </form>
          ) : (() => {
            const storeCodeLower = (
              selectedDoc.store?.code || "ranchi"
            ).toLowerCase() as StoreId;
            const storeMeta = STORES[storeCodeLower] || STORES.ranchi;
            const totalQty = (selectedDoc.items || []).reduce(
              (sum, it) => sum + (it.quantity || 1),
              0,
            );
            const itemsSubtotal = (selectedDoc.items || []).reduce(
              (sum, it) => sum + (it.total || it.unitPrice * it.quantity),
              0,
            );
            const discountAmt = selectedDoc.discountAmount || 0;
            const discountPct =
              discountAmt > 0 && itemsSubtotal > 0
                ? Number(((discountAmt / itemsSubtotal) * 100).toFixed(2))
                : 0;
            const docTitle =
              docPhase === "QUOTE"
                ? "Quotation"
                : docPhase === "PROFORMA"
                  ? "Proforma Invoice"
                  : "Tax Invoice";
            const docNumberLabel =
              docPhase === "QUOTE"
                ? "Quotation No"
                : docPhase === "PROFORMA"
                  ? "Proforma No"
                  : "Invoice No";
            const docNumberValue =
              docPhase === "QUOTE"
                ? selectedDoc.quoteNumber
                : docPhase === "PROFORMA"
                  ? getProformaNumber(selectedDoc.quoteNumber, selectedDoc)
                  : getInvoiceNumberDisplay(selectedDoc);
            const formattedDocDate = new Date(
              docPhase === "INVOICE" && selectedDoc.convertedAt
                ? selectedDoc.convertedAt
                : selectedDoc.createdAt,
            ).toLocaleString("en-GB", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            });
            const formattedValidUntil = new Date(
              selectedDoc.validUntil,
            ).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            });
            const amountWords = numberToIndianWords(
              Math.round(selectedDoc.grandTotal || 0),
            );
            const addressLine =
              selectedDoc.shippingAddress || selectedDoc.billingAddress || "";

            // ── Paginate line items cleanly into discrete A4 sheets ──
            const allItems = selectedDoc.items || [];
            const estimateRowHeight = (it: QuotationItem) => {
              const titleText = `${it.productSku ? `[${it.productSku}] ` : ""}${it.productName || ""}`;
              const titleLines = Math.max(1, Math.ceil(titleText.length / 44));
              const descText = getItemDescription(it, selectedDoc.notes);
              const descLines = descText ? Math.ceil(descText.length / 54) : 0;
              return 18 + titleLines * 17 + (descLines > 0 ? 4 + descLines * 14.5 : 0);
            };

            const FIRST_PAGE_TABLE_MAX = 560;
            const NEXT_PAGE_TABLE_MAX = 790;
            const FOOTER_RESERVE = docPhase === "PROFORMA" ? 280 : 225;

            const pages: Array<{ items: Array<{ item: QuotationItem; globalIdx: number }>; hasFooter: boolean }> = [];
            let cursor = 0;
            let pageIndex = 0;

            while (cursor < allItems.length || pages.length === 0) {
              const isFirst = pageIndex === 0;
              const pageBudget = isFirst ? FIRST_PAGE_TABLE_MAX : NEXT_PAGE_TABLE_MAX;
              const chunk: Array<{ item: QuotationItem; globalIdx: number }> = [];
              let usedHeight = 0;

              while (cursor < allItems.length) {
                const nextH = estimateRowHeight(allItems[cursor]);
                if (chunk.length > 0 && usedHeight + nextH > pageBudget) {
                  break;
                }
                chunk.push({ item: allItems[cursor], globalIdx: cursor });
                usedHeight += nextH;
                cursor++;
              }

              const isLastItemsChunk = cursor >= allItems.length;
              const footerFitsHere = isLastItemsChunk && usedHeight + FOOTER_RESERVE <= pageBudget + 120;

              pages.push({ items: chunk, hasFooter: footerFitsHere });

              if (isLastItemsChunk && !footerFitsHere) {
                pages.push({ items: [], hasFooter: true });
              }
              pageIndex++;
              if (pageIndex > 50) break;
            }

            const totalPages = pages.length;

            return (
              <div id="quotation-print-sheet" className="space-y-6 print:space-y-0">
                {pages.map((pageData, pIdx) => {
                  const isFirstPage = pIdx === 0;
                  const isLastPage = pIdx === totalPages - 1;
                  return (
                    <div
                      key={pIdx}
                      className="a4-sheet w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white border border-slate-200 shadow-sm p-8 sm:p-[14mm] flex flex-col text-[12px] text-slate-800 leading-[1.45]"
                    >
                      {isFirstPage ? (
                        <>
                          {/* Header */}
                          <div className="border-b border-slate-200 pb-3">
                            <div className="mb-1">
                              <PrayogLogo size="md" />
                            </div>
                            <div className="text-[11px] text-slate-700 max-w-[460px] uppercase">
                              {storeMeta.address ||
                                "PLOT 42, TECH INNOVATION CORRIDOR, MAIN ROAD, RANCHI, JH - 834001"}
                            </div>
                            <div className="text-[11px] text-slate-800 font-mono font-semibold">
                              {storeMeta.phone?.trim().startsWith("+")
                                ? storeMeta.phone.trim()
                                : `+91 ${storeMeta.phone || "8709789641"}`}
                            </div>
                            <div className="text-[11px] text-slate-900 font-mono font-bold">
                              GSTIN: 20ALEPH2363L1ZE
                            </div>
                          </div>

                          {/* Centered Document Title */}
                          <div className="text-center text-[#0084FF] text-[17px] font-bold my-2.5">
                            {docTitle}
                          </div>

                          {/* Meta Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-3 text-[12px]">
                            <div>
                              <div className="font-bold text-slate-900">Bill To</div>
                              <div className="font-bold text-[14px] text-slate-900">
                                {selectedDoc.companyName}
                              </div>
                              {selectedDoc.customerName && (
                                <div className="font-semibold text-slate-800">
                                  Attn: {selectedDoc.customerName}
                                </div>
                              )}
                              {selectedDoc.customerPhone && (
                                <div className="font-mono">
                                  {selectedDoc.customerPhone}
                                </div>
                              )}
                              {selectedDoc.customerEmail && (
                                <div className="text-slate-600">
                                  {selectedDoc.customerEmail}
                                </div>
                              )}
                              {selectedDoc.gstin && (
                                <div className="font-mono">
                                  GSTIN: {selectedDoc.gstin}
                                </div>
                              )}
                              {addressLine && (
                                <div className="text-slate-600 text-[11px] mt-0.5">
                                  {addressLine}
                                </div>
                              )}
                            </div>

                            <div className="sm:text-right space-y-0.5">
                              <div>
                                <strong>{docNumberLabel} :</strong>{" "}
                                <span className="font-mono font-semibold">
                                  {docNumberValue}
                                </span>
                              </div>
                              {docPhase !== "QUOTE" && (
                                <div>
                                  <strong>Ref Quote :</strong>{" "}
                                  <span className="font-mono">
                                    {selectedDoc.quoteNumber}
                                  </span>
                                </div>
                              )}
                              {docPhase === "INVOICE" &&
                                selectedDoc.order?.orderNumber && (
                                  <div>
                                    <strong>Order No :</strong>{" "}
                                    <span className="font-mono font-semibold">
                                      {selectedDoc.order.orderNumber}
                                    </span>
                                  </div>
                                )}
                              <div>
                                <strong>Created On :</strong>{" "}
                                <span className="font-mono">{formattedDocDate}</span>
                              </div>
                              {docPhase !== "INVOICE" && (
                                <div>
                                  <strong>Valid Until :</strong>{" "}
                                  <span className="font-mono">{formattedValidUntil}</span>
                                </div>
                              )}
                              <div>
                                <strong>Store :</strong>{" "}
                                {storeMeta.name || "Ranchi Central Hub"} (
                                {storeCodeLower.toUpperCase()})
                              </div>
                              <div>
                                <strong>Channel :</strong> B2B Institutional
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        /* Compact Continuation Header for Page 2+ */
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 mb-3 text-[11px]">
                          <div className="flex items-center gap-2.5">
                            <span className="font-bold text-[#0084FF]">{docTitle}</span>
                            <span className="text-slate-300">|</span>
                            <span className="font-mono font-semibold text-slate-700">
                              {docNumberValue}
                            </span>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-600 font-medium">
                              {selectedDoc.companyName}
                            </span>
                          </div>
                          <span className="font-mono text-slate-500">
                            Page {pIdx + 1} of {totalPages}
                          </span>
                        </div>
                      )}

                      {/* Items Table (only render when page has items) */}
                      {pageData.items.length > 0 && (
                        <div className="overflow-x-auto my-3">
                          <table className="w-full border-collapse border border-slate-400">
                            <thead>
                              <tr className="bg-[#0084FF] text-white text-[11px] font-bold">
                                <th className="py-1.5 px-2.5 text-center w-9 border-r border-white/25">
                                  #
                                </th>
                                <th className="py-1.5 px-2.5 text-left border-r border-white/25">
                                  ITEM NAMES
                                </th>
                                <th className="py-1.5 px-2.5 text-center w-20 border-r border-white/25">
                                  QTY
                                </th>
                                <th className="py-1.5 px-2.5 text-right w-22 border-r border-white/25">
                                  RATE
                                </th>
                                <th className="py-1.5 px-2.5 text-right w-24 border-r border-white/25">
                                  DISC
                                </th>
                                <th className="py-1.5 px-2.5 text-right w-24">TOTAL</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pageData.items.map(({ item, globalIdx }) => {
                                const qty = item.quantity || 1;
                                const lineRaw = item.unitPrice * qty;
                                const lineTotal = item.total || lineRaw;
                                const lineDiscAmt = Math.max(0, lineRaw - lineTotal);
                                const link = getItemProductLink(
                                  item,
                                  selectedDoc.notes,
                                );
                                return (
                                  <tr key={globalIdx} className="bg-white">
                                    <td className="py-2 px-2.5 text-center font-mono border-b border-r border-slate-300 align-top">
                                      {globalIdx + 1}
                                    </td>
                                    <td className="py-2 px-2.5 border-b border-r border-slate-300 align-top">
                                      <div>
                                        {item.productSku
                                          ? `[${item.productSku}] `
                                          : ""}
                                        {item.productName}
                                      </div>
                                      {(() => {
                                        const itemDesc = getItemDescription(item, selectedDoc.notes);
                                        return itemDesc ? (
                                          <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                                            {itemDesc}
                                          </div>
                                        ) : null;
                                      })()}
                                      {link && (
                                        <a
                                          href={link}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[10px] text-[#0084FF] hover:underline mt-0.5 print:hidden"
                                        >
                                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                          <span className="max-w-[240px] truncate">
                                            {link}
                                          </span>
                                        </a>
                                      )}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-mono border-b border-r border-slate-300 align-top">
                                      {qty} NOS
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono border-b border-r border-slate-300 align-top">
                                      {item.unitPrice?.toLocaleString("en-IN")}
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono border-b border-r border-slate-300 align-top">
                                      <div>
                                        {lineDiscAmt > 0
                                          ? lineDiscAmt.toFixed(2)
                                          : "0.00"}
                                      </div>
                                      {(item.discountPct || 0) > 0 && (
                                        <div className="text-[10px] text-slate-500">
                                          ({item.discountPct}%)
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono border-b border-slate-300 align-top">
                                      {lineTotal.toLocaleString("en-IN")}
                                    </td>
                                  </tr>
                                );
                              })}
                              {isLastPage && (
                                <tr className="font-bold border-t border-slate-400">
                                  <td className="py-2 px-2.5 border-r border-slate-300" />
                                  <td className="py-2 px-2.5 border-r border-slate-300">
                                    Total
                                  </td>
                                  <td className="py-2 px-2.5 text-center font-mono border-r border-slate-300">
                                    {totalQty}
                                  </td>
                                  <td className="py-2 px-2.5 border-r border-slate-300" />
                                  <td className="py-2 px-2.5 text-right font-mono border-r border-slate-300">
                                    ₹{discountAmt.toLocaleString("en-IN")}
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono">
                                    ₹{itemsSubtotal.toLocaleString("en-IN")}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Continued Notice on non-final pages */}
                      {!isLastPage && (
                        <div className="mt-auto pt-4 border-t border-slate-200 flex items-center justify-between text-[10.5px] text-slate-500">
                          <span className="font-medium">
                            {docNumberValue} • Continued on next page...
                          </span>
                          <span className="font-mono font-semibold text-slate-600">
                            Page {pIdx + 1} of {totalPages}
                          </span>
                        </div>
                      )}

                      {/* Bottom Grid + Signature Footer (Final Page Only) */}
                      {isLastPage && (
                        <>
                          {/* Bottom Grid */}
                          <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 gap-6 mt-3 text-[12px]">
                            <div className="space-y-3">
                              <div>
                                <div className="font-bold text-slate-900">
                                  {docPhase === "QUOTE"
                                    ? "Quotation Amount In Words"
                                    : docPhase === "PROFORMA"
                                      ? "Proforma Amount In Words"
                                      : "Invoice Amount In Words"}
                                </div>
                                <div className="text-slate-800 capitalize mt-0.5">
                                  {amountWords}
                                </div>
                              </div>

                              {docPhase === "PROFORMA" && (
                                <div className="border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] space-y-1">
                                  <div className="font-bold text-slate-900">
                                    Bank Transfer / NEFT / RTGS Details
                                  </div>
                                  <div>
                                    Beneficiary:{" "}
                                    <strong>{bankDetails.beneficiary}</strong>
                                  </div>
                                  {bankDetails.bankName && (
                                    <div className="text-slate-600">
                                      Bank: {bankDetails.bankName}
                                    </div>
                                  )}
                                  <div className="font-mono">
                                    A/C: {bankDetails.accountNumber} • IFSC:{" "}
                                    {bankDetails.ifsc}
                                  </div>
                                  <div className="text-slate-600">
                                    Remark: Quote{" "}
                                    <span className="font-mono font-semibold">
                                      {getProformaNumber(selectedDoc.quoteNumber, selectedDoc)}
                                    </span>
                                  </div>
                                </div>
                              )}

                              {selectedDoc.terms && (
                                <div className="text-[11px] text-slate-600">
                                  <div className="font-bold text-slate-900 mb-0.5">
                                    Terms &amp; Conditions
                                  </div>
                                  <div className="whitespace-pre-line leading-relaxed">
                                    {selectedDoc.terms}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div>
                              <div className="flex justify-between py-0.5">
                                <span>
                                  Sub Total{" "}
                                  <span className="text-[10px] text-slate-500">
                                    without Tax
                                  </span>
                                </span>
                                <span className="font-mono">
                                  ₹{selectedDoc.subtotal?.toLocaleString("en-IN")}
                                </span>
                              </div>
                              <div className="flex justify-between py-0.5">
                                <span>Cash Discount</span>
                                <span className="font-mono">
                                  ₹{discountAmt.toLocaleString("en-IN")}
                                  {discountPct > 0 ? ` (${discountPct}%)` : ""}
                                </span>
                              </div>
                              <div className="flex justify-between py-0.5 text-[11px] text-slate-600">
                                <span>GST ({selectedDoc.taxRate || 18}%)</span>
                                <span className="font-mono">
                                  ₹{selectedDoc.taxAmount?.toLocaleString("en-IN")}
                                </span>
                              </div>
                              {docPhase === "INVOICE" && (
                                <div className="flex justify-between py-0.5 text-[10px] text-slate-500">
                                  <span>
                                    CGST {(selectedDoc.taxRate || 18) / 2}% + SGST{" "}
                                    {(selectedDoc.taxRate || 18) / 2}%
                                  </span>
                                  <span className="font-mono">
                                    ₹
                                    {Math.round(
                                      (selectedDoc.taxAmount || 0) / 2,
                                    ).toLocaleString("en-IN")}{" "}
                                    + ₹
                                    {Math.round(
                                      (selectedDoc.taxAmount || 0) / 2,
                                    ).toLocaleString("en-IN")}
                                  </span>
                                </div>
                              )}
                              {selectedDoc.shippingCharge > 0 && (
                                <div className="flex justify-between py-0.5">
                                  <span>Shipping &amp; Delivery</span>
                                  <span className="font-mono">
                                    ₹
                                    {selectedDoc.shippingCharge?.toLocaleString("en-IN")}
                                  </span>
                                </div>
                              )}
                              <div className="flex justify-between pt-1.5 text-[14px] font-black text-slate-950">
                                <span>TOTAL AMOUNT</span>
                                <span className="font-mono">
                                  ₹{selectedDoc.grandTotal?.toLocaleString("en-IN")}
                                </span>
                              </div>
                              {docPhase === "INVOICE" && (
                                <div className="mt-6 text-right text-[11px]">
                                  <div className="font-bold text-slate-900">
                                    For Prayog India
                                  </div>
                                  <div className="text-slate-600 mt-4">
                                    Authorized Signatory
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* A4 Bottom Footer */}
                          <div className="print-avoid-break mt-auto pt-6 border-t border-slate-200 flex items-end justify-between text-[10.5px] text-slate-500">
                            <div>
                              <div className="font-semibold text-slate-700">
                                Prayog India — {storeMeta.name || "Ranchi Central Hub"}
                              </div>
                              <div>
                                This is a computer-generated{" "}
                                {docPhase === "QUOTE"
                                  ? "quotation"
                                  : docPhase === "PROFORMA"
                                    ? "proforma invoice"
                                    : "tax invoice"}
                                .
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-slate-800">
                                For Prayog India
                              </div>
                              <div className="mt-6 text-slate-500">
                                Authorized Signatory
                              </div>
                              {totalPages > 1 && (
                                <div className="mt-1 text-[9.5px] font-mono text-slate-400">
                                  Page {pIdx + 1} of {totalPages}
                                </div>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      ) : (
        /* Clean Unified Quotations Table Card */
        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Underline Status Tabs */}
          <div className="px-4 flex items-center justify-between gap-4 border-b border-slate-100 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-5">
              {[
                { id: "all", label: "All", count: totalCount },
                { id: "REQUESTED", label: "New Enquiries", count: requestedCount },
                { id: "SENT", label: "Sent", count: sentCount },
                { id: "ACCEPTED", label: "Accepted", count: acceptedCount },
                { id: "CONVERTED", label: "Converted", count: convertedCount },
              ].map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`relative py-3 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 ${active ? "text-slate-900" : "text-slate-500 hover:text-slate-800"
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span className="text-[10.5px] text-slate-400 tabular-nums">
                      {tab.count}
                    </span>
                    {active && (
                      <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#003E7E] rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single Compact Search & Store Toolbar */}
          <div className="px-4 py-2.5 bg-slate-50/40 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search quote #, company, or contact..."
                className="w-full h-8 bg-white border border-slate-200 pl-8 pr-3 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="h-8 bg-white border border-slate-200 px-2.5 rounded-lg text-xs font-medium text-slate-700 focus:outline-none"
              >
                <option value="all">All Stores</option>
                {availableStores.map((s) => (
                  <option key={s.id} value={s.code}>
                    {s.city || s.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={fetchQuotations}
                title="Refresh"
                aria-label="Refresh quotations"
                className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              {filteredQuotes.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeleteAllQuotations}
                  className="h-8 text-xs font-medium text-rose-600 hover:bg-rose-50 px-2.5 rounded-lg border border-transparent hover:border-rose-200 transition cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Clear All</span>
                </button>
              )}
            </div>
          </div>

          {/* Clean Scannable Table */}
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-14 text-center text-xs font-medium text-slate-400">
                Loading quotations...
              </div>
            ) : filteredQuotes.length === 0 ? (
              <div className="p-14 text-center space-y-2">
                <FileText className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-xs font-medium text-slate-500">
                  No quotations found
                </div>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10.5px] uppercase tracking-wider font-semibold text-slate-400 bg-white">
                    <th className="py-2.5 px-4 whitespace-nowrap">Quote #</th>
                    <th className="py-2.5 px-4">Company &amp; Contact</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Valid Until</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQuotes.map((doc) => {
                    const isGreen = doc.status === "ACCEPTED" || doc.status === "CONVERTED";
                    const isAmber = doc.status === "REQUESTED" || doc.status === "NEGOTIATION";
                    const isBlue = doc.status === "SENT";
                    const dotColor = isGreen
                      ? "bg-emerald-500"
                      : isAmber
                        ? "bg-amber-500"
                        : isBlue
                          ? "bg-sky-500"
                          : "bg-slate-400";
                    const pillStyle = isGreen
                      ? "bg-emerald-50 text-emerald-700"
                      : isAmber
                        ? "bg-amber-50 text-amber-700"
                        : isBlue
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-100 text-slate-700";
                    const statusLabel =
                      doc.status === "REQUESTED"
                        ? "New Enquiry"
                        : doc.status
                          .toLowerCase()
                          .replace(/\b\w/g, (c) => c.toUpperCase());

                    return (
                      <tr
                        key={doc.id}
                        onClick={() => openDoc(doc)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">
                            {doc.quoteNumber}
                          </div>
                          <div className="text-[10.5px] text-slate-400 mt-0.5">
                            {doc.items?.length || 0} item{(doc.items?.length || 0) === 1 ? "" : "s"}
                          </div>
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-semibold text-slate-900 truncate">
                            {doc.companyName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {doc.customerName} · {doc.customerPhone}
                            {doc.salesExecutive?.name && (
                              <span className="ml-1.5 text-blue-700 font-medium">
                                · By {doc.salesExecutive.name}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium ${pillStyle}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                            {statusLabel}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                          {doc.grandTotal
                            ? `₹${doc.grandTotal.toLocaleString("en-IN")}`
                            : "Pending"}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-slate-500 tabular-nums">
                          {new Date(doc.validUntil).toLocaleDateString("en-IN")}
                        </td>

                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDoc(doc)}
                              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>{doc.status === "REQUESTED" ? "Review" : "View"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuotation(doc.id, doc.quoteNumber)}
                              title="Delete"
                              className="w-7 h-7 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={() => {
            if (!confirmBusy) setConfirmDialog(null);
          }}
        >
          <div
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-dialog-title"
                className="text-sm font-semibold text-slate-900"
              >
                {confirmDialog.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {confirmDialog.message}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="h-8 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmDialog(null);
                  }
                }}
                className={`h-8 px-3.5 rounded-lg text-xs font-medium text-white disabled:opacity-60 cursor-pointer transition-colors ${confirmDialog.tone === "danger"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#003E7E] hover:bg-[#002E5E]"
                  }`}
              >
                {confirmBusy ? "Please wait..." : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {freezeModalQuote && (
        <RequestStockFreezeModal
          quotation={freezeModalQuote}
          onClose={() => {
            setFreezeModalQuote(null);
            setIsCreatingNew(false);
            fetchQuotations();
          }}
        />
      )}
    </div>
  );
}
