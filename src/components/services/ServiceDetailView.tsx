"use client";

import React, { useState, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { CategoryBreadcrumb } from "@/components/categories/CategoryBreadcrumb";
import {
  SERVICES_DATA,
} from "@/data/servicesData";
import {
  EditableServiceContent,
  hydrateServiceContent,
} from "@/lib/servicesContentTypes";
import { useUIStore } from "@/store/useUIStore";
import { EmailOtpVerifier } from "@/components/common/EmailOtpVerifier";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  RequestQuoteButton,
  WhatsAppButton,
} from "@/components/common/ServiceActionButtons";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Send,
  MessageSquare,
  Maximize2,
  X,
  Phone,
  Mail,
  ShieldCheck,
  Building2,
  User,
  FileText,
  Clock,
  Cpu,
  GraduationCap,
  Award,
  Wrench,
  Layers,
} from "lucide-react";

interface ServiceDetailProps {
  slug: string;
  initialService?: EditableServiceContent;
}

export const ServiceDetailView: React.FC<ServiceDetailProps> = ({
  slug,
  initialService,
}) => {
  const service =
    initialService ||
    hydrateServiceContent(
      SERVICES_DATA.find((s) => s.slug === slug || s.id === slug) ||
        SERVICES_DATA[0],
    );

  const openB2BModal = useUIStore((s) => s.openB2BModal);
  const [selectedGalleryImg, setSelectedGalleryImg] = useState<string | null>(
    null,
  );

  // Quick Inline Form State & Validation
  const [formName, setFormName] = useState("");
  const [formOrg, setFormOrg] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [formNotes, setFormNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formSuccess, setFormSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  interface FormErrors {
    org?: string;
    name?: string;
    phone?: string;
    email?: string;
    notes?: string;
  }
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const formRef = useRef<HTMLDivElement>(null);
  const institutionInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const validateField = (field: keyof FormErrors, value: string): string | undefined => {
    const trimmed = value.trim();
    switch (field) {
      case "org":
        if (!trimmed) return "Institution or organization name is required.";
        if (trimmed.length < 2) return "Institution name must be at least 2 characters.";
        return undefined;
      case "name":
        if (!trimmed) return "Contact person name is required.";
        if (trimmed.length < 2) return "Contact person name must be at least 2 characters.";
        if (!/[a-zA-Z]/.test(trimmed)) return "Contact person name must contain valid letters.";
        return undefined;
      case "phone": {
        const cleaned = trimmed.replace(/\D/g, "");
        if (!cleaned) return "Phone / WhatsApp number is required.";
        if (cleaned.length !== 10) return "Phone number must be exactly 10 digits.";
        if (!/^[6-9]/.test(cleaned)) return "Indian mobile numbers must start with 6, 7, 8, or 9.";
        return undefined;
      }
      case "email": {
        if (!trimmed) return "Official or institutional email is required.";
        if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
          return "Enter a valid email address (e.g. principal@school.edu).";
        }
        return undefined;
      }
      case "notes":
        if (value.length > 1000) return "Notes must not exceed 1000 characters.";
        return undefined;
      default:
        return undefined;
    }
  };

  const validateAll = (): { isValid: boolean; errors: FormErrors } => {
    const orgErr = validateField("org", formOrg);
    const nameErr = validateField("name", formName);
    const phoneErr = validateField("phone", formPhone);
    const emailErr = validateField("email", formEmail);
    const notesErr = validateField("notes", formNotes);

    const errs: FormErrors = {};
    if (orgErr) errs.org = orgErr;
    if (nameErr) errs.name = nameErr;
    if (phoneErr) errs.phone = phoneErr;
    if (emailErr) errs.email = emailErr;
    if (notesErr) errs.notes = notesErr;

    return {
      isValid: Object.keys(errs).length === 0,
      errors: errs,
    };
  };

  const handleBlur = (field: keyof FormErrors, value: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleChange = (
    field: keyof FormErrors,
    value: string,
    setter: (val: string) => void,
  ) => {
    setter(value);
    if (touched[field]) {
      const err = validateField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: err }));
    }
  };

  const whatsappMessage = encodeURIComponent(
    `Hi Prayog India, I am requesting a quotation for "${service.name}". Please provide an itemized proposal.`,
  );

  const handleOpenQuotation = () => {
    openB2BModal({
      name: service.name,
      link: typeof window !== "undefined" ? window.location.href : undefined,
      quantity: "1",
    });
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Mark all required fields as touched
    setTouched({
      org: true,
      name: true,
      phone: true,
      email: true,
      notes: true,
    });

    const { isValid, errors } = validateAll();
    setFieldErrors(errors);

    if (!isValid) {
      setFormError("Please fill in all required fields accurately before submitting.");
      if (errors.org) {
        institutionInputRef.current?.focus();
      } else if (errors.name) {
        nameInputRef.current?.focus();
      } else if (errors.phone) {
        phoneInputRef.current?.focus();
      } else if (errors.email) {
        emailInputRef.current?.focus();
      }
      return;
    }

    if (
      !emailVerificationToken ||
      verifiedEmail !== formEmail.trim().toLowerCase()
    ) {
      setFormError("Please verify your email address with OTP before submitting.");
      emailInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    const cleanedPhone = formPhone.replace(/[\s\-\(\)\+]/g, "").replace(/^(?:91|0)/, "");
    const formattedPhone = cleanedPhone.length === 10 ? `+91 ${cleanedPhone}` : formPhone.trim();

    try {
      const res = await fetch("/api/quotations/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          serviceName: service.name,
          companyName: formOrg.trim(),
          customerName: formName.trim(),
          customerEmail: formEmail.trim(),
          emailVerificationToken,
          customerPhone: formattedPhone,
          institutionType: "ATL School",
          notes: formNotes
            ? `Service Requirement: ${service.name}\n${formNotes.trim()}`
            : `Service Requirement: ${service.name}`,
          items: [
            {
              productName: service.name,
              productLink:
                typeof window !== "undefined" ? window.location.href : undefined,
              quantity: 1,
            },
          ],
        }),
      });

      const data = await res.json();
      if (data.success) {
        setFormSuccess(true);
      } else {
        setFormError(data.message || "Failed. Please contact on WhatsApp.");
      }
    } catch {
      setFormError("Network error. Please reach out on WhatsApp.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-white pb-24 lg:pb-20 font-sans">
      {/* ── Breadcrumb Bar (Scrolls naturally with page) ── */}
      <div className="border-b border-slate-100">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-3 flex items-center justify-between gap-2">
          <CategoryBreadcrumb
            items={[
              { label: "Services", href: "/services" },
              { label: service.name },
            ]}
          />
          <Link
            href="/services"
            className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">All Services</span>
            <span className="xs:hidden">All</span>
          </Link>
        </div>
      </div>

      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 pt-8 sm:pt-12 space-y-12 sm:space-y-16">
        {/* ── Clean Borderless Hero Section ── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Headline, Key Value Props & Specs */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold text-slate-900 tracking-tight leading-tight">
                {service.name}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                {service.shortDescription}
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-500 pt-1">
                {service.highlights.map((label, idx) => {
                  const Icon =
                    idx === 0 ? ShieldCheck : idx === 1 ? Award : Wrench;
                  const color =
                    idx === 0
                      ? "text-emerald-600"
                      : idx === 1
                        ? "text-slate-500"
                        : "text-[#005CA9]";
                  return (
                    <span
                      key={`${label}-${idx}`}
                      className="inline-flex items-center gap-1.5"
                    >
                      <Icon className={`w-3.5 h-3.5 ${color} stroke-[1.75]`} />
                      <span>{label}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* 4 Key Metrics Strip (Hairline top divider, no boxes) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pt-6 border-t border-slate-200">
              {service.metrics.map((metric, idx) => {
                const Icon =
                  idx === 0
                    ? Clock
                    : idx === 1
                      ? Cpu
                      : idx === 2
                        ? GraduationCap
                        : ShieldCheck;
                const iconColor =
                  idx === 3 ? "text-emerald-600" : "text-[#005CA9]";
                return (
                  <div key={`${metric.label}-${idx}`} className="space-y-1">
                    <div className="flex items-center gap-1.5 text-slate-400 text-[11px] font-medium uppercase tracking-wider">
                      <Icon
                        className={`w-3.5 h-3.5 ${iconColor} stroke-[1.75]`}
                      />
                      <span>{metric.label}</span>
                    </div>
                    <div className="text-sm sm:text-base font-semibold text-slate-900">
                      {metric.value}
                    </div>
                    <div className="text-xs text-slate-500">
                      {metric.sublabel}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Buttons Strip (Desktop only — mobile uses single sticky bottom bar) */}
            <div className="hidden lg:flex items-center gap-3 pt-1">
              <RequestQuoteButton onClick={handleOpenQuotation} />
              <WhatsAppButton
                href={`https://wa.me/${service.whatsappNumber}?text=${whatsappMessage}`}
              />
              <a
                href={`tel:${service.helplinePhone}`}
                className="inline-flex text-xs font-medium text-slate-700 hover:text-[#005CA9] items-center gap-1.5 px-2 py-2 transition-colors whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-slate-400 stroke-[1.75]" />
                <span>{service.helplinePhone}</span>
              </a>
            </div>
          </div>

          {/* Right: Clean Rounded Feature Image (No outer border) */}
          <div className="lg:col-span-5 relative aspect-[4/3] lg:aspect-[5/4] w-full rounded-2xl bg-slate-100 overflow-hidden">
            <Image
              src={service.bannerImage || service.image}
              alt={service.name}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 42vw"
              className="object-cover"
            />
          </div>
        </section>

        {/* ── Single-Scroll 2-Column Layout (Zero Card Borders, Zero Sticky Columns) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start border-t border-slate-200 pt-10 sm:pt-12">
          {/* Left Column (7 cols): Borderless Editorial Content */}
          <div className="lg:col-span-7 space-y-12">
            {/* 1. Scope & Overview */}
            <section className="space-y-4">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 block">
                Service Scope
              </span>
              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                {service.scopeHeading}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {service.description || service.shortDescription}
              </p>
              {service.complianceNote && (
                <div className="flex items-start gap-2.5 pt-2 text-xs sm:text-sm text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 stroke-[1.75]" />
                  <span>
                    <strong className="font-semibold text-slate-900">
                      Full Compliance Guarantee:{" "}
                    </strong>
                    {service.complianceNote}
                  </span>
                </div>
              )}
            </section>

            {/* 2. Deliverables & Inclusions */}
            <section className="border-t border-slate-200 pt-10 space-y-5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 block mb-1">
                    Deliverables &amp; Inclusions
                  </span>
                  <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                    {service.deliverablesHeading}
                  </h2>
                </div>
                <span className="text-xs text-slate-400 hidden sm:block shrink-0">
                  {service.features.length} items
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5">
                {service.features.map((feat, idx) => (
                  <div key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#005CA9] shrink-0 mt-0.5 stroke-[1.75]" />
                    <span className="text-sm text-slate-800 leading-snug">
                      {feat}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. 4-Stage Setup Process */}
            <section className="border-t border-slate-200 pt-10 space-y-6">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 block mb-1">
                  Implementation Workflow
                </span>
                <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                  {service.roadmapHeading}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                {service.roadmapSteps.map((item, idx) => {
                  const StepIcon =
                    idx === 0
                      ? Layers
                      : idx === 1
                        ? Cpu
                        : idx === 2
                          ? Wrench
                          : GraduationCap;
                  return (
                    <div
                      key={idx}
                      className="border-t border-slate-100 pt-4 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-slate-400">
                        <span className="text-xs font-semibold text-[#005CA9]">
                          {item.step}
                        </span>
                        <StepIcon className="w-4 h-4 stroke-[1.5]" />
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 4. Applicable For / Institutional Scope */}
            <section className="border-t border-slate-200 pt-10 space-y-5">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 block mb-1">
                  Institutional Scope
                </span>
                <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                  {service.applicationsHeading}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
                {service.applications.map((app, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 text-slate-800 text-sm"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#005CA9] shrink-0" />
                    <span>{app}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* 5. Gallery / Reference Installations */}
            {service.gallery && service.gallery.length > 0 && (
              <section className="border-t border-slate-200 pt-10 space-y-5">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div>
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 block mb-1">
                      Visual Proof
                    </span>
                    <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                      {service.galleryHeading}
                    </h2>
                  </div>
                  <span className="text-xs text-slate-400">Tap to zoom</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {service.gallery.map((img, idx) => (
                    <div
                      key={idx}
                      onClick={() => setSelectedGalleryImg(img)}
                      className="relative h-32 sm:h-40 rounded-xl overflow-hidden bg-slate-100 cursor-pointer group"
                    >
                      <Image
                        src={img}
                        alt={`Installation reference photo ${idx + 1}`}
                        fill
                        sizes="(max-width: 640px) 50vw, 20vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-slate-950/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <Maximize2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right Column (5 cols): Flat Borderless Quotation Form (Scrolls naturally) */}
          <div ref={formRef} id="quotation-form" className="lg:col-span-5 space-y-6">
            <div className="bg-slate-50/80 rounded-2xl p-5 sm:p-7 space-y-5">
              {/* Header */}
              <div className="border-b border-slate-200/80 pb-4">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#005CA9] block mb-1">
                  Institutional Sales Desk
                </span>
                <h3 className="text-xl font-semibold text-slate-900 tracking-tight">
                  {service.quoteHeading}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {service.quoteSubtitle}
                </p>
              </div>

              {!formSuccess ? (
                <form onSubmit={handleInlineSubmit} noValidate className="space-y-3 text-xs">
                  {formError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold text-xs flex items-center gap-2 animate-in fade-in">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {/* Institution Name */}
                  <div>
                    <label className="block font-bold text-slate-700 text-[10px] sm:text-[11px] uppercase tracking-wider mb-1">
                      Institution / Organization <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Building2 className={`w-3.5 h-3.5 absolute left-3 top-2.5 transition-colors ${
                        touched.org && fieldErrors.org ? "text-rose-500" : "text-slate-400"
                      }`} />
                      <input
                        ref={institutionInputRef}
                        type="text"
                        placeholder="Enter institution or organization name"
                        value={formOrg}
                        onChange={(e) => handleChange("org", e.target.value, setFormOrg)}
                        onBlur={() => handleBlur("org", formOrg)}
                        aria-invalid={!!(touched.org && fieldErrors.org)}
                        className={`w-full pl-9 pr-3 py-2.5 rounded-lg border font-medium transition-all text-xs placeholder:text-slate-400 placeholder:font-normal outline-none ${
                          touched.org && fieldErrors.org
                            ? "border-rose-400 bg-rose-50/20 text-slate-900 focus:ring-2 focus:ring-rose-400"
                            : "bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005CA9]/20 focus:border-[#005CA9]"
                        }`}
                      />
                    </div>
                    {touched.org && fieldErrors.org && (
                      <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.org}</span>
                      </p>
                    )}
                  </div>

                  {/* Contact Person */}
                  <div>
                    <label className="block font-bold text-slate-700 text-[10px] sm:text-[11px] uppercase tracking-wider mb-1">
                      Contact Person Name <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <User className={`w-3.5 h-3.5 absolute left-3 top-2.5 transition-colors ${
                        touched.name && fieldErrors.name ? "text-rose-500" : "text-slate-400"
                      }`} />
                      <input
                        ref={nameInputRef}
                        type="text"
                        placeholder="Enter full name"
                        value={formName}
                        onChange={(e) => handleChange("name", e.target.value, setFormName)}
                        onBlur={() => handleBlur("name", formName)}
                        aria-invalid={!!(touched.name && fieldErrors.name)}
                        className={`w-full pl-9 pr-3 py-2.5 rounded-lg border font-medium transition-all text-xs placeholder:text-slate-400 placeholder:font-normal outline-none ${
                          touched.name && fieldErrors.name
                            ? "border-rose-400 bg-rose-50/20 text-slate-900 focus:ring-2 focus:ring-rose-400"
                            : "bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005CA9]/20 focus:border-[#005CA9]"
                        }`}
                      />
                    </div>
                    {touched.name && fieldErrors.name && (
                      <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.name}</span>
                      </p>
                    )}
                  </div>

                  {/* Contact Number (Full Width) */}
                  <div>
                    <label className="block font-bold text-slate-700 text-[10px] sm:text-[11px] uppercase tracking-wider mb-1">
                      Phone / WhatsApp <span className="text-rose-500">*</span>
                    </label>
                    <div className={`flex rounded-lg border overflow-hidden transition-all ${
                      touched.phone && fieldErrors.phone
                        ? "border-rose-400 bg-rose-50/20 ring-2 ring-rose-400"
                        : "border-slate-200 bg-white focus-within:ring-2 focus-within:ring-[#005CA9]/20 focus-within:border-[#005CA9]"
                    }`}>
                      <span className="bg-slate-100/80 text-slate-600 font-semibold px-3 py-2.5 border-r border-slate-200 flex items-center select-none text-xs shrink-0">
                        <Phone className="w-3 h-3 text-slate-400 mr-1.5" />
                        +91
                      </span>
                      <input
                        ref={phoneInputRef}
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="Enter 10-digit mobile number"
                        value={formPhone}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                          handleChange("phone", digitsOnly, setFormPhone);
                        }}
                        onBlur={() => handleBlur("phone", formPhone)}
                        aria-invalid={!!(touched.phone && fieldErrors.phone)}
                        className="w-full px-3 py-2.5 bg-white text-slate-900 font-medium transition-all text-xs placeholder:text-slate-400 placeholder:font-normal outline-none"
                      />
                    </div>
                    {touched.phone && fieldErrors.phone && (
                      <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.phone}</span>
                      </p>
                    )}
                  </div>

                  {/* Email Address (Full Width for clean OTP verification row) */}
                  <div>
                    <label className="block font-bold text-slate-700 text-[10px] sm:text-[11px] uppercase tracking-wider mb-1">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className={`w-3.5 h-3.5 absolute left-3 top-3 transition-colors ${
                        touched.email && fieldErrors.email ? "text-rose-500" : "text-slate-400"
                      }`} />
                      <input
                        ref={emailInputRef}
                        type="email"
                        placeholder="Enter official email address"
                        value={formEmail}
                        onChange={(e) => handleChange("email", e.target.value, setFormEmail)}
                        onBlur={() => handleBlur("email", formEmail)}
                        aria-invalid={!!(touched.email && fieldErrors.email)}
                        className={`w-full pl-9 pr-3 py-2.5 rounded-lg border font-medium transition-all text-xs placeholder:text-slate-400 placeholder:font-normal outline-none ${
                          touched.email && fieldErrors.email
                            ? "border-rose-400 bg-rose-50/20 text-slate-900 focus:ring-2 focus:ring-rose-400"
                            : "bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005CA9]/20 focus:border-[#005CA9]"
                        }`}
                      />
                    </div>
                    {touched.email && fieldErrors.email && (
                      <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.email}</span>
                      </p>
                    )}
                    <EmailOtpVerifier
                      email={formEmail}
                      isVerified={Boolean(emailVerificationToken)}
                      verifiedEmail={verifiedEmail}
                      onVerified={(token, vEmail) => {
                        setEmailVerificationToken(token);
                        setVerifiedEmail(vEmail);
                        setFormError(null);
                      }}
                      onReset={() => {
                        setEmailVerificationToken(null);
                        setVerifiedEmail(null);
                      }}
                    />
                  </div>

                  {/* Notes (Optional) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-slate-700 text-[10px] sm:text-[11px] uppercase tracking-wider">
                        Notes (Optional)
                      </label>
                      {formNotes.length > 800 && (
                        <span className={`text-[10px] font-semibold ${formNotes.length > 1000 ? "text-rose-600" : "text-slate-400"}`}>
                          {formNotes.length}/1000
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <FileText className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <textarea
                        rows={2}
                        placeholder="Share your requirements, batch size, or timeline"
                        value={formNotes}
                        onChange={(e) => handleChange("notes", e.target.value, setFormNotes)}
                        onBlur={() => handleBlur("notes", formNotes)}
                        className={`w-full pl-9 pr-3 py-2.5 rounded-lg border font-medium transition-all text-xs placeholder:text-slate-400 placeholder:font-normal outline-none ${
                          touched.notes && fieldErrors.notes
                            ? "border-rose-400 bg-rose-50/20 text-slate-900 focus:ring-2 focus:ring-rose-400"
                            : "bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#005CA9]/20 focus:border-[#005CA9]"
                        }`}
                      />
                    </div>
                    {touched.notes && fieldErrors.notes && (
                      <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 mt-1 animate-in fade-in">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{fieldErrors.notes}</span>
                      </p>
                    )}
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-[#0B132B] hover:bg-[#00AEEF] disabled:opacity-50 text-white py-2.5 sm:py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Submitting Enquiry...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Submit Quotation Request</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <div className="text-center py-5 space-y-3">
                  <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center mx-auto border border-emerald-200">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Request Submitted Successfully
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 font-medium">
                      Our institutional engineering team will contact you at{" "}
                      <span className="font-bold text-slate-800">{formPhone}</span>{" "}
                      with an itemized proposal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormSuccess(false);
                      setFormOrg("");
                      setFormName("");
                      setFormPhone("");
                      setFormEmail("");
                      setFormNotes("");
                      setFieldErrors({});
                      setTouched({});
                      setFormError(null);
                    }}
                    className="text-xs font-bold text-[#00AEEF] hover:underline cursor-pointer"
                  >
                    Submit another enquiry
                  </button>
                </div>
              )}

              {/* Trust Guarantees */}
              <div className="border-t border-slate-200/70 pt-3 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                <span>Free BOQ</span>
                <span className="text-slate-300">•</span>
                <span>GST Invoicing</span>
                <span className="text-slate-300">•</span>
                <span>Pan-India AMC</span>
              </div>
            </div>

            {/* Direct Helpline Strip (Borderless) */}
            <div className="px-1 space-y-2.5">
              <span className="text-[11px] font-medium uppercase text-slate-400 tracking-wider block">
                Direct Engineering Helpline
              </span>
              <div className="space-y-2">
                <a
                  href={`https://wa.me/${service.whatsappNumber}?text=${whatsappMessage}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 text-emerald-700 hover:text-emerald-800 transition-colors text-xs sm:text-sm font-medium"
                >
                  <WhatsAppIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    Chat on WhatsApp ({service.helplinePhone})
                  </span>
                </a>
                <a
                  href={`tel:${service.helplinePhone}`}
                  className="flex items-center gap-2.5 text-slate-700 hover:text-[#005CA9] transition-colors text-xs sm:text-sm font-medium"
                >
                  <Phone className="w-4 h-4 text-slate-400 shrink-0 stroke-[1.75]" />
                  <span>{service.helplinePhone}</span>
                </a>
                <a
                  href={`mailto:${service.helplineEmail}`}
                  className="flex items-center gap-2.5 text-slate-700 hover:text-[#005CA9] transition-colors text-xs sm:text-sm font-medium"
                >
                  <Mail className="w-4 h-4 text-slate-400 shrink-0 stroke-[1.75]" />
                  <span className="truncate">{service.helplineEmail}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {selectedGalleryImg && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setSelectedGalleryImg(null)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs cursor-pointer"
          />
          <div className="relative max-w-4xl w-full h-[70vh] bg-white rounded-3xl overflow-hidden p-3 z-10 shadow-2xl">
            <button
              onClick={() => setSelectedGalleryImg(null)}
              className="absolute top-4 right-4 bg-slate-100 hover:bg-slate-200 p-2 rounded-full z-20 cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-700" />
            </button>
            <Image
              src={selectedGalleryImg}
              alt="Preview"
              fill
              sizes="100vw"
              className="object-contain"
            />
          </div>
        </div>
      )}

      {/* ── Mobile Sticky Bottom Action Bar ── */}
      <aside
        aria-label="Mobile service enquiry actions"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] px-3 sm:px-4 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
      >
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2.5">
          <RequestQuoteButton
            onClick={handleOpenQuotation}
            className="px-2 text-[11px] tracking-wide"
          />
          <WhatsAppButton
            href={`https://wa.me/${service.whatsappNumber}?text=${whatsappMessage}`}
            className="px-2 text-[11px] tracking-wide"
          />
        </div>
      </aside>
    </div>
  );
};
