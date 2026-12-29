"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Plus,
  Trash2,
  Link2,
  CheckCircle2,
  AlertCircle,
  Building2,
  Loader2,
  Copy,
  Check,
  Mail,
  FileText,
  Clock,
} from "lucide-react";
import { useAuth } from "@/store";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { EmailOtpVerifier } from "@/components/common/EmailOtpVerifier";

export { QuickViewModal } from "@/components/products/QuickViewModal";

interface QuotationProductItem {
  id: string;
  name: string;
  link: string;
  quantity: string;
  targetPrice: string;
}

interface B2BModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialProduct?: {
    name?: string;
    link?: string;
    quantity?: string;
    targetPrice?: string;
  };
}

const B2B_DRAFT_STORAGE_KEY = "prayog_b2b_quote_draft";

interface B2BDraft {
  institutionType: string;
  companyName: string;
  customerName: string;
  phone: string;
  email: string;
  notes: string;
  products: QuotationProductItem[];
  scrollTop?: number;
}

function readB2BDraft(): B2BDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(B2B_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<B2BDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      institutionType:
        typeof parsed.institutionType === "string"
          ? parsed.institutionType
          : "ATL School",
      companyName:
        typeof parsed.companyName === "string" ? parsed.companyName : "",
      customerName:
        typeof parsed.customerName === "string" ? parsed.customerName : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
      products:
        Array.isArray(parsed.products) && parsed.products.length > 0
          ? parsed.products
          : [{ id: "1", name: "", link: "", quantity: "1", targetPrice: "" }],
      scrollTop:
        typeof parsed.scrollTop === "number" ? parsed.scrollTop : 0,
    };
  } catch {
    return null;
  }
}

function hasAnyDraftContent(draft: {
  companyName: string;
  customerName: string;
  phone: string;
  email: string;
  notes: string;
  products: QuotationProductItem[];
}): boolean {
  if (
    draft.companyName.trim() ||
    draft.customerName.trim() ||
    draft.phone.trim() ||
    draft.email.trim() ||
    draft.notes.trim()
  ) {
    return true;
  }
  return draft.products.some(
    (p) =>
      p.name.trim() ||
      p.link.trim() ||
      p.targetPrice.trim() ||
      (p.quantity && p.quantity !== "1"),
  );
}

function extractProductSlugFromUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith("http")
      ? new URL(trimmed)
      : new URL(trimmed, "https://prayogindia.com");
    const match = parsed.pathname.match(/\/products\/([^/?#]+)/i);
    if (match && match[1]) {
      return decodeURIComponent(match[1]).trim();
    }
  } catch {
    const fallbackMatch = trimmed.match(/\/products\/([^/?#\s]+)/i);
    if (fallbackMatch && fallbackMatch[1]) {
      return decodeURIComponent(fallbackMatch[1]).trim();
    }
  }
  return null;
}

export const B2BModal: React.FC<B2BModalProps> = ({
  isOpen,
  onClose,
  initialProduct,
}) => {
  const user = useAuth((s) => s.user);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quoteNumber, setQuoteNumber] = useState("");
  const [copiedRef, setCopiedRef] = useState(false);

  const [institutionType, setInstitutionType] = useState("ATL School");
  const [companyName, setCompanyName] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [products, setProducts] = useState<QuotationProductItem[]>([
    { id: "1", name: "", link: "", quantity: "1", targetPrice: "" },
  ]);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const formScrollRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const linkFetchTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastFetchedSlugRef = useRef<Record<string, string>>({});
  const [fetchingLinkIds, setFetchingLinkIds] = useState<Record<string, boolean>>({});
  const [autoFilledLinkIds, setAutoFilledLinkIds] = useState<Record<string, boolean>>({});

  interface B2BErrors {
    companyName?: string;
    customerName?: string;
    phone?: string;
    email?: string;
    products?: string;
  }
  const [fieldErrors, setFieldErrors] = useState<B2BErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const validateB2BField = (field: keyof B2BErrors, value: string): string | undefined => {
    const trimmed = value.trim();
    switch (field) {
      case "companyName":
        if (!trimmed) return "Organization / Lab name is required.";
        if (trimmed.length < 2) return "Organization name must be at least 2 characters.";
        return undefined;
      case "customerName":
        if (!trimmed) return "Contact person name is required.";
        if (trimmed.length < 2) return "Contact person name must be at least 2 characters.";
        if (!/[a-zA-Z]/.test(trimmed)) return "Contact person name must contain valid letters.";
        return undefined;
      case "phone": {
        if (!trimmed) return "Mobile number is required.";
        const cleaned = trimmed.replace(/\D/g, "");
        if (!/^[6-9]\d{9}$/.test(cleaned)) {
          return "Enter a valid 10-digit Indian mobile number.";
        }
        return undefined;
      }
      case "email": {
        if (!trimmed) return "Email address is required.";
        if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
          return "Enter a valid email address.";
        }
        return undefined;
      }
      default:
        return undefined;
    }
  };

  const handleB2BBlur = (field: keyof B2BErrors, value: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateB2BField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleB2BChange = (
    field: keyof B2BErrors,
    value: string,
    setter: (val: string) => void,
  ) => {
    setter(value);
    if (touched[field]) {
      const err = validateB2BField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: err }));
    }
  };

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const clearDraft = () => {
    try {
      window.localStorage.removeItem(B2B_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    savedScrollTopRef.current = 0;
    setInstitutionType("ATL School");
    setCompanyName(user?.companyName || "");
    setCustomerName(user?.name || "");
    setPhone(user?.phone ? user.phone.replace(/\D/g, "").slice(-10) : "");
    setEmail(user?.email || "");
    setNotes("");
    setProducts([{ id: "1", name: "", link: "", quantity: "1", targetPrice: "" }]);
    setFieldErrors({});
    setTouched({});
    setError("");
    if (formScrollRef.current) {
      formScrollRef.current.scrollTop = 0;
    }
  };

  // Restore draft once on mount (survives page navigation & browser refresh)
  useEffect(() => {
    const draft = readB2BDraft();
    if (draft) {
      setInstitutionType(draft.institutionType);
      setCompanyName(draft.companyName);
      setCustomerName(draft.customerName);
      setPhone(draft.phone);
      setEmail(draft.email);
      setNotes(draft.notes);
      setProducts(draft.products);
      savedScrollTopRef.current = draft.scrollTop || 0;
    }
    setDraftHydrated(true);
  }, []);

  // Persist draft automatically whenever the user edits any field
  useEffect(() => {
    if (!draftHydrated || submitted) return;
    try {
      const hasContent = hasAnyDraftContent({
        companyName,
        customerName,
        phone,
        email,
        notes,
        products,
      });
      if (!hasContent && institutionType === "ATL School") {
        window.localStorage.removeItem(B2B_DRAFT_STORAGE_KEY);
        return;
      }
      const payload: B2BDraft = {
        institutionType,
        companyName,
        customerName,
        phone,
        email,
        notes,
        products,
        scrollTop: savedScrollTopRef.current,
      };
      window.localStorage.setItem(
        B2B_DRAFT_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftHydrated,
    submitted,
    institutionType,
    companyName,
    customerName,
    phone,
    email,
    notes,
    products,
  ]);

  // Restore scroll position whenever the modal opens
  useEffect(() => {
    if (!isOpen || submitted) return;
    const frame = requestAnimationFrame(() => {
      if (formScrollRef.current && savedScrollTopRef.current > 0) {
        formScrollRef.current.scrollTop = savedScrollTopRef.current;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, submitted]);

  // Sync user defaults & non-destructively merge initialProduct when modal opens
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setError("");
      setFieldErrors({});
      setTouched({});
      // Only prefill empty profile fields — never overwrite user's draft
      if (user) {
        if (!companyName && user.companyName) setCompanyName(user.companyName);
        if (!customerName && user.name) setCustomerName(user.name);
        if (!email && user.email) setEmail(user.email);
        if (!phone && user.phone) setPhone(user.phone.replace(/\D/g, "").slice(-10));
      }
      if (initialProduct?.name) {
        setProducts((prev) => {
          const alreadyExists = prev.some(
            (p) =>
              p.name.trim().toLowerCase() ===
                initialProduct.name!.trim().toLowerCase() &&
              (p.link.trim() === (initialProduct.link || "").trim()),
          );
          if (alreadyExists) return prev;
          const isSingleEmpty =
            prev.length === 1 &&
            !prev[0].name.trim() &&
            !prev[0].link.trim() &&
            !prev[0].targetPrice.trim();
          const newItem: QuotationProductItem = {
            id: isSingleEmpty ? prev[0].id : `prod-${Date.now()}`,
            name: initialProduct.name!,
            link: initialProduct.link || "",
            quantity: initialProduct.quantity || "1",
            targetPrice: initialProduct.targetPrice || "",
          };
          return isSingleEmpty ? [newItem] : [...prev, newItem];
        });
      }
    }
  }

  // Lock background scroll when open (prevents background cards and page from moving)
  useBodyScrollLock(isOpen);

  const handleAddProduct = () => {
    setProducts((prev) => [
      ...prev,
      {
        id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: "",
        link: "",
        quantity: "1",
        targetPrice: "",
      },
    ]);
  };

  const handleRemoveProduct = (id: string) => {
    if (products.length <= 1) return;
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const lookupProductByUrl = async (id: string, rawUrl: string) => {
    const slug = extractProductSlugFromUrl(rawUrl);
    if (!slug) return;
    if (lastFetchedSlugRef.current[id] === slug) return;

    lastFetchedSlugRef.current[id] = slug;
    setFetchingLinkIds((prev) => ({ ...prev, [id]: true }));
    setAutoFilledLinkIds((prev) => ({ ...prev, [id]: false }));

    try {
      const res = await fetch(`/api/products/${encodeURIComponent(slug)}`);
      if (!res.ok) {
        lastFetchedSlugRef.current[id] = "";
        return;
      }
      const json = await res.json();
      const prodData = json?.success ? json?.data : null;
      if (!prodData || !prodData.name) {
        lastFetchedSlugRef.current[id] = "";
        return;
      }

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          return {
            ...p,
            name: String(prodData.name),
            targetPrice:
              typeof prodData.price === "number" && prodData.price > 0
                ? String(prodData.price)
                : p.targetPrice,
          };
        }),
      );
      setFieldErrors((prev) =>
        prev.products ? { ...prev, products: undefined } : prev,
      );
      setAutoFilledLinkIds((prev) => ({ ...prev, [id]: true }));
      setTimeout(() => {
        setAutoFilledLinkIds((prev) => ({ ...prev, [id]: false }));
      }, 2500);
    } catch {
      lastFetchedSlugRef.current[id] = "";
    } finally {
      setFetchingLinkIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleUpdateProduct = (
    id: string,
    field: keyof QuotationProductItem,
    value: string,
  ) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
    );

    if (field === "link") {
      if (linkFetchTimersRef.current[id]) {
        clearTimeout(linkFetchTimersRef.current[id]);
      }
      const slug = extractProductSlugFromUrl(value);
      if (slug && lastFetchedSlugRef.current[id] !== slug) {
        linkFetchTimersRef.current[id] = setTimeout(() => {
          void lookupProductByUrl(id, value);
        }, 350);
      } else if (!value.trim()) {
        delete lastFetchedSlugRef.current[id];
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({
      companyName: true,
      customerName: true,
      phone: true,
      email: true,
      products: true,
    });

    const compErr = validateB2BField("companyName", companyName);
    const custErr = validateB2BField("customerName", customerName);
    const phoneErr = validateB2BField("phone", phone);
    const emailErr = validateB2BField("email", email);

    const validProducts = products.filter((p) => p.name.trim().length > 0);
    const prodErr =
      validProducts.length === 0
        ? "Please specify at least one product requirement."
        : undefined;

    const newErrors: B2BErrors = {};
    if (compErr) newErrors.companyName = compErr;
    if (custErr) newErrors.customerName = custErr;
    if (phoneErr) newErrors.phone = phoneErr;
    if (emailErr) newErrors.email = emailErr;
    if (prodErr) newErrors.products = prodErr;

    setFieldErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      setError("Please fix the highlighted fields before submitting.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const itemsPayload = validProducts.map((p) => ({
        productName: p.name.trim(),
        productLink: p.link.trim() || undefined,
        quantity: Math.max(1, parseInt(p.quantity, 10) || 1),
        unitPrice:
          p.targetPrice && Number(p.targetPrice) > 0
            ? Number(p.targetPrice)
            : undefined,
      }));

      const linksList = validProducts
        .filter((p) => p.link.trim().length > 0)
        .map(
          (p, idx) =>
            `${idx + 1}. ${p.name.trim()} (${p.quantity}x): ${p.link.trim()}`,
        )
        .join("\n");

      const combinedNotes = [
        notes.trim(),
        linksList ? `Product Reference Links:\n${linksList}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const cleanedPhone = phone.replace(/\D/g, "");
      if (
        !emailVerificationToken ||
        verifiedEmail !== email.trim().toLowerCase()
      ) {
        setError("Please verify your email address with OTP before submitting.");
        setLoading(false);
        return;
      }

      const res = await fetch("/api/quotations/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          customerName: customerName.trim(),
          customerEmail: email.trim(),
          emailVerificationToken,
          customerPhone: `+91 ${cleanedPhone}`,
          institutionType,
          notes: combinedNotes || undefined,
          items: itemsPayload,
        }),
      });

      const data = await res.json();
      if (data.success) {
        try {
          window.localStorage.removeItem(B2B_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        savedScrollTopRef.current = 0;
        setQuoteNumber(data.data?.quoteNumber || "PRG-QT");
        setSubmitted(true);
      } else {
        setError(data.message || "Failed to submit quotation request.");
      }
    } catch {
      setError("Network error submitting quotation. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[110] overflow-hidden flex justify-start overscroll-contain">
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 touch-none"
            aria-hidden="true"
          />

          {/* Drawer Sidebar (Slides smoothly from LEFT) */}
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{
              type: "tween",
              duration: 0.38,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="relative w-full max-w-lg sm:max-w-xl h-full max-h-[100dvh] h-[100dvh] bg-white text-slate-900 shadow-2xl flex flex-col z-10 overflow-hidden overscroll-contain border-r border-slate-200 transform-gpu will-change-transform"
          >
            {/* Header */}
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between bg-white shrink-0">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0 border border-blue-100/60 mt-0.5">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                    Request a Quotation
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                    Submit your bulk or institutional hardware requirement.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4 stroke-[2]" />
              </button>
            </div>

            {submitted ? (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-7 space-y-5">
                  {/* Top Confirmation Hero */}
                  <div className="text-center space-y-2.5 pt-2">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto ring-8 ring-emerald-50/50 border border-emerald-100">
                      <CheckCircle2 className="w-7 h-7 stroke-[2]" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                        Quotation Request Received
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                        Thank you{customerName.trim() ? `, ${customerName.trim().split(" ")[0]}` : ""}. Our B2B desk has logged your requirement and will send a formal proposal shortly.
                      </p>
                    </div>
                  </div>

                  {/* Quote Reference Card with Copy Action */}
                  <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/70 to-slate-50 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Reference Number
                      </span>
                      <span className="block text-sm sm:text-base font-mono font-bold text-[#1D4ED8] tracking-tight mt-0.5 truncate">
                        {quoteNumber}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(quoteNumber).catch(() => {});
                        setCopiedRef(true);
                        setTimeout(() => setCopiedRef(false), 2000);
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 bg-white text-[#2563EB] hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      {copiedRef ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Request Summary */}
                  <div className="rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100 text-xs">
                    <div className="px-4 py-2.5 bg-slate-50/70 rounded-t-xl flex items-center justify-between">
                      <span className="font-semibold text-slate-700">Request Summary</span>
                      <span className="text-[11px] font-medium text-slate-500">{institutionType}</span>
                    </div>
                    {companyName.trim() && (
                      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Organization</span>
                        <span className="font-semibold text-slate-800 text-right truncate">
                          {companyName.trim()}
                        </span>
                      </div>
                    )}
                    {email.trim() && (
                      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <span className="text-slate-500">Proposal Email</span>
                        <span className="font-medium text-slate-800 text-right truncate">
                          {email.trim()}
                        </span>
                      </div>
                    )}
                    <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-500">Line Items</span>
                      <span className="font-semibold text-slate-800">
                        {products.filter((p) => p.name.trim() || p.link.trim()).length || products.length}{" "}
                        {products.length === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </div>

                  {/* What Happens Next Timeline */}
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      What Happens Next
                    </p>
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-800">Request logged</p>
                          <p className="text-[11px] text-slate-500">
                            Assigned to our institutional sales desk.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <div className="w-6 h-6 rounded-full bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                          <Clock className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-800">Pricing &amp; stock review</p>
                          <p className="text-[11px] text-slate-500">
                            Special bulk rates and lead times are prepared.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <div className="w-6 h-6 rounded-full bg-slate-200/80 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                          <FileText className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-800">Formal GST quotation</p>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">Sent to {email.trim() || "your email"}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sticky Footer Actions */}
                <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 bg-white shrink-0 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setCopiedRef(false);
                      clearDraft();
                    }}
                    className="flex-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold py-2.5 px-4 rounded-xl cursor-pointer transition-colors"
                  >
                    New Request
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setCopiedRef(false);
                      clearDraft();
                      onClose();
                    }}
                    className="flex-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold py-2.5 px-4 rounded-xl cursor-pointer transition-all shadow-sm shadow-blue-500/20 active:scale-[0.99]"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
                <div
                  ref={formScrollRef}
                  onScroll={(e) => {
                    const top = e.currentTarget.scrollTop;
                    savedScrollTopRef.current = top;
                    try {
                      const raw = window.localStorage.getItem(B2B_DRAFT_STORAGE_KEY);
                      if (raw) {
                        const parsed = JSON.parse(raw) as B2BDraft;
                        parsed.scrollTop = top;
                        window.localStorage.setItem(B2B_DRAFT_STORAGE_KEY, JSON.stringify(parsed));
                      }
                    } catch {
                      // Ignore storage errors
                    }
                  }}
                  className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-3.5 text-xs"
                >
                  {error && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-medium flex items-center gap-2 animate-in fade-in">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                      <span>{error}</span>
                    </div>
                  )}

                  {/* Institution Type Chips */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1.5 text-[11px] sm:text-xs">
                      Institution Type
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        "ATL School",
                        "University / College",
                        "Corporate / R&D",
                        "Research Lab",
                        "Maker / Bulk",
                      ].map((type) => {
                        const isSelected = institutionType === type;
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setInstitutionType(type)}
                            className={`px-3 py-1 rounded-full font-semibold text-[11px] sm:text-xs transition-all cursor-pointer ${
                              isSelected
                                ? "bg-[#2563EB] text-white shadow-2xs"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {type}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Organization / Lab Name */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px] sm:text-xs">
                      Organization / School / Lab Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => handleB2BChange("companyName", e.target.value, setCompanyName)}
                      onBlur={() => handleB2BBlur("companyName", companyName)}
                      aria-invalid={!!(touched.companyName && fieldErrors.companyName)}
                      className={`w-full px-3 py-2 rounded-lg font-medium text-xs outline-none transition-all placeholder:text-slate-400 placeholder:font-normal ${
                        touched.companyName && fieldErrors.companyName
                          ? "bg-rose-50/20 border border-rose-400 text-slate-900 focus:ring-2 focus:ring-rose-400"
                          : "bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 text-slate-900"
                      }`}
                    />
                    {touched.companyName && fieldErrors.companyName && (
                      <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.companyName}</span>
                      </p>
                    )}
                  </div>

                  {/* Contact Person & Mobile Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 text-[11px] sm:text-xs">
                        Contact Person Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => handleB2BChange("customerName", e.target.value, setCustomerName)}
                        onBlur={() => handleB2BBlur("customerName", customerName)}
                        aria-invalid={!!(touched.customerName && fieldErrors.customerName)}
                        className={`w-full px-3 py-2 rounded-lg font-medium text-xs outline-none transition-all placeholder:text-slate-400 placeholder:font-normal ${
                          touched.customerName && fieldErrors.customerName
                            ? "bg-rose-50/20 border border-rose-400 text-slate-900 focus:ring-2 focus:ring-rose-400"
                            : "bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 text-slate-900"
                        }`}
                      />
                      {touched.customerName && fieldErrors.customerName && (
                        <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1 animate-in fade-in">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{fieldErrors.customerName}</span>
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1 text-[11px] sm:text-xs">
                        Mobile Number <span className="text-rose-500">*</span>
                      </label>
                      <div className={`flex rounded-lg border overflow-hidden transition-all ${
                        touched.phone && fieldErrors.phone
                          ? "border-rose-400 bg-rose-50/20 ring-2 ring-rose-400"
                          : "border-slate-200 focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15"
                      }`}>
                        <span className="bg-slate-100 text-slate-500 font-bold px-2.5 py-2 border-r border-slate-200 flex items-center select-none text-xs">
                          +91
                        </span>
                        <input
                          type="tel"
                          maxLength={10}
                          value={phone}
                          onChange={(e) => handleB2BChange("phone", e.target.value.replace(/\D/g, "").slice(0, 10), setPhone)}
                          onBlur={() => handleB2BBlur("phone", phone)}
                          aria-invalid={!!(touched.phone && fieldErrors.phone)}
                          className="w-full px-3 py-2 bg-slate-50/70 hover:bg-slate-50 focus:bg-white font-medium text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 placeholder:font-normal"
                        />
                      </div>
                      {touched.phone && fieldErrors.phone && (
                        <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1 animate-in fade-in">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{fieldErrors.phone}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Email Address */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px] sm:text-xs">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => handleB2BChange("email", e.target.value, setEmail)}
                      onBlur={() => handleB2BBlur("email", email)}
                      aria-invalid={!!(touched.email && fieldErrors.email)}
                      className={`w-full px-3 py-2 rounded-lg font-medium text-xs outline-none transition-all placeholder:text-slate-400 placeholder:font-normal ${
                        touched.email && fieldErrors.email
                          ? "bg-rose-50/20 border border-rose-400 text-slate-900 focus:ring-2 focus:ring-rose-400"
                          : "bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 text-slate-900"
                      }`}
                    />
                    {touched.email && fieldErrors.email && (
                      <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.email}</span>
                      </p>
                    )}
                    <EmailOtpVerifier
                      email={email}
                      isVerified={Boolean(emailVerificationToken)}
                      verifiedEmail={verifiedEmail}
                      onVerified={(token, vEmail) => {
                        setEmailVerificationToken(token);
                        setVerifiedEmail(vEmail);
                        setError("");
                      }}
                      onReset={() => {
                        setEmailVerificationToken(null);
                        setVerifiedEmail(null);
                      }}
                    />
                  </div>

                  {/* Products & Components */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div>
                        <label className="block font-bold text-slate-800 text-xs sm:text-sm">
                          Products &amp; Components <span className="text-rose-500">*</span>
                        </label>
                        <p className="text-[10px] sm:text-[11px] text-slate-500 font-normal">
                          Add products with required quantity and optional links.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddProduct}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-bold transition-all active:scale-95 cursor-pointer shadow-2xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Add Product</span>
                      </button>
                    </div>

                    {touched.products && fieldErrors.products && (
                      <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.products}</span>
                      </p>
                    )}

                    <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5">
                      {products.map((prod, index) => (
                        <div
                          key={prod.id}
                          className="bg-slate-50/80 hover:bg-slate-50 border border-slate-200/90 rounded-xl p-3 space-y-2 transition-colors relative"
                        >
                          {/* Item Top Bar */}
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A233F]">
                              <span className="w-4.5 h-4.5 rounded-full bg-[#0A233F] text-white text-[10px] font-bold flex items-center justify-center">
                                {index + 1}
                              </span>
                              <span>Product #{index + 1}</span>
                            </span>

                            {products.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveProduct(prod.id)}
                                className="text-xs font-semibold text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-0.5 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                title="Remove this product"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>

                          {/* Product Name Input */}
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Product Name / Specification <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              value={prod.name}
                              onChange={(e) =>
                                handleUpdateProduct(prod.id, "name", e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 rounded-lg font-medium text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 placeholder:font-normal"
                            />
                          </div>

                          {/* Product Link + Quantity & Target Price Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            {/* Product Link (Optional) */}
                            <div className="sm:col-span-6">
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Product Link / URL{" "}
                                <span className="text-slate-400 font-normal">
                                  (Optional)
                                </span>
                              </label>
                              <div className="flex items-center bg-white border border-slate-200 focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15 rounded-lg overflow-hidden px-2.5 py-1.5 transition-all">
                                <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1.5" />
                                <input
                                  type="url"
                                  value={prod.link}
                                  placeholder="Paste product URL to auto-fill"
                                  onChange={(e) =>
                                    handleUpdateProduct(prod.id, "link", e.target.value)
                                  }
                                  onPaste={(e) => {
                                    const pasted = e.clipboardData.getData("text");
                                    if (pasted && extractProductSlugFromUrl(pasted)) {
                                      if (linkFetchTimersRef.current[prod.id]) {
                                        clearTimeout(linkFetchTimersRef.current[prod.id]);
                                      }
                                      void lookupProductByUrl(prod.id, pasted);
                                    }
                                  }}
                                  className="w-full bg-transparent font-medium text-xs text-slate-900 placeholder:text-slate-400 placeholder:font-normal outline-none"
                                />
                                {fetchingLinkIds[prod.id] && (
                                  <Loader2 className="w-3.5 h-3.5 text-[#2563EB] animate-spin shrink-0 ml-1" />
                                )}
                                {!fetchingLinkIds[prod.id] && autoFilledLinkIds[prod.id] && (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 ml-1" />
                                )}
                              </div>
                              {autoFilledLinkIds[prod.id] && (
                                <p className="text-[10px] font-medium text-emerald-600 mt-0.5">
                                  Auto-filled name &amp; price from store
                                </p>
                              )}
                            </div>

                            {/* Quantity */}
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Quantity <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="number"
                                min="1"
                                required
                                value={prod.quantity}
                                onChange={(e) =>
                                  handleUpdateProduct(
                                    prod.id,
                                    "quantity",
                                    e.target.value,
                                  )
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 rounded-lg font-medium text-xs text-slate-900 outline-none transition-all text-center sm:text-left placeholder:text-slate-400 placeholder:font-normal"
                              />
                            </div>

                            {/* Target Unit Price (Optional) */}
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-bold text-slate-700 mb-1 truncate">
                                Target ₹{" "}
                                <span className="text-slate-400 font-normal">
                                  (Opt)
                                </span>
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={prod.targetPrice}
                                onChange={(e) =>
                                  handleUpdateProduct(
                                    prod.id,
                                    "targetPrice",
                                    e.target.value,
                                  )
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 rounded-lg font-medium text-xs text-slate-900 outline-none transition-all placeholder:text-slate-400 placeholder:font-normal"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add another product dashed button */}
                    <button
                      type="button"
                      onClick={handleAddProduct}
                      className="w-full py-2 border-2 border-dashed border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/50 rounded-xl text-xs font-bold text-slate-600 hover:text-[#2563EB] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Another Product</span>
                    </button>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px] sm:text-xs">
                      Additional Notes / Specifications (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full p-2.5 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 rounded-lg font-medium text-xs text-slate-900 outline-none transition-all resize-none placeholder:text-slate-400 placeholder:font-normal"
                    />
                  </div>
                </div>

                {/* Sticky Footer Actions */}
                <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2.5 bg-white shrink-0 sticky bottom-0 z-20 shadow-[0_-4px_12px_rgba(0,0,0,0.03)] pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                  <div className="min-w-0">
                    {hasAnyDraftContent({
                      companyName,
                      customerName,
                      phone,
                      email,
                      notes,
                      products,
                    }) && (
                      <button
                        type="button"
                        onClick={clearDraft}
                        className="text-[11px] font-medium text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        Clear draft
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 font-bold text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-5 py-2 rounded-lg font-bold text-xs shadow-xs active:scale-95 disabled:opacity-50 flex items-center gap-2 cursor-pointer transition-all"
                    >
                      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Submit Request</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
