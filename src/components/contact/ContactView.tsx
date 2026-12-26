"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CategoryBreadcrumb } from "@/components/categories/CategoryBreadcrumb";
import type { ContactPageContent, TrustIconKey } from "@/lib/contactContentStore";
import { WhatsAppButton } from "@/components/common/ServiceActionButtons";
import {
  Phone,
  Mail,
  MapPin,
  Clock,
  MessageSquare,
  Send,
  CheckCircle2,
  Headphones,
  ShieldCheck,
  Building2,
  Zap,
  ArrowRight,
  Copy,
  Check,
  ExternalLink,
  ChevronDown,
  Plus,
  Minus,
} from "lucide-react";

const TRUST_ICON_MAP: Record<
  TrustIconKey,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  zap: { Icon: Zap, colorClass: "text-[#2563EB]" },
  shield: { Icon: ShieldCheck, colorClass: "text-emerald-600" },
  building: { Icon: Building2, colorClass: "text-[#FF7A00]" },
};

interface ContactViewProps {
  content: ContactPageContent;
}

export const ContactView: React.FC<ContactViewProps> = ({ content }) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [domain, setDomain] = useState(
    content.inquiryDomains[0] || "General Inquiry",
  );
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [inquiryId, setInquiryId] = useState("");

  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const handleCopy = (text: string, type: "phone" | "email") => {
    navigator.clipboard.writeText(text);
    if (type === "phone") {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2000);
    } else {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setInquiryId(`PRG-INQ-${Math.floor(100000 + Math.random() * 900000)}`);
      setSubmitted(true);
    }, 600);
  };

  const whatsappMessage = encodeURIComponent(
    name
      ? `Hi Prayog India, my name is ${name}. I am reaching out regarding: ${domain || "Product Inquiry"}.`
      : content.contactInfo.whatsappPrefill,
  );

  return (
    <div className="min-h-[85vh] bg-[#F8FAFC] py-4 sm:py-6 font-sans">
      <div className="w-full px-3.5 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 space-y-6 sm:space-y-8">
        
        {/* ── Breadcrumb & Status Bar ── */}
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <CategoryBreadcrumb items={[{ label: "Contact Us" }]} />
          <div className="flex items-center gap-2.5 bg-white border border-slate-200/90 px-3.5 py-1.5 rounded-full text-[11.5px] font-bold text-slate-700 shadow-2xs">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-slate-900 font-semibold">
              {content.header.statusBadge}
            </span>
            {content.header.statusHours && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500 font-medium">
                  {content.header.statusHours}
                </span>
              </>
            )}
          </div>
        </div>

        {/* ── Main Unified Contact Card (Matched to Reference Design) ── */}
        <div className="bg-white rounded-3xl sm:rounded-[32px] border border-slate-200/90 shadow-xl shadow-slate-900/5 overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-all">
          
          {/* ── LEFT PANEL: Clean White Form ("Send an Enquiry") (7 cols) ── */}
          <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 bg-white flex flex-col justify-between space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
                {content.header.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {content.header.subtitle}
              </p>
            </div>

            {!submitted ? (
              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                {/* Row 1: Full Name & Email Address */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] tracking-wide uppercase mb-1.5">
                      FULL NAME <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Rahul Sharma"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-[#F8FAFC] hover:bg-slate-100/70 focus:bg-white text-slate-900 px-4 py-3 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-[#081E36]/20 focus:border-[#081E36] font-medium text-xs sm:text-sm transition-all"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] tracking-wide uppercase mb-1.5">
                      EMAIL ADDRESS <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="rahul@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#F8FAFC] hover:bg-slate-100/70 focus:bg-white text-slate-900 px-4 py-3 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-[#081E36]/20 focus:border-[#081E36] font-medium text-xs sm:text-sm transition-all"
                    />
                  </div>
                </div>

                {/* Row 2: Phone Number & Interested Domain / Course */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] tracking-wide uppercase mb-1.5">
                      PHONE NUMBER <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="+91 87097 89641"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-[#F8FAFC] hover:bg-slate-100/70 focus:bg-white text-slate-900 px-4 py-3 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-[#081E36]/20 focus:border-[#081E36] font-medium text-xs sm:text-sm transition-all"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 text-[11px] tracking-wide uppercase mb-1.5">
                      INTERESTED DOMAIN / SUBJECT <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={domain}
                        onChange={(e) => setDomain(e.target.value)}
                        className="w-full bg-[#F8FAFC] hover:bg-slate-100/70 focus:bg-white text-slate-900 pl-4 pr-10 py-3 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-[#081E36]/20 focus:border-[#081E36] font-semibold text-xs sm:text-sm transition-all appearance-none cursor-pointer truncate"
                      >
                        {content.inquiryDomains.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Row 3: Your Message */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-semibold text-slate-600 text-[11px] tracking-wide uppercase">
                      YOUR MESSAGE <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400">
                      {message.length}/500
                    </span>
                  </div>
                  <textarea
                    required
                    rows={4}
                    maxLength={500}
                    placeholder="How can we help you?"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full bg-[#F8FAFC] hover:bg-slate-100/70 focus:bg-white text-slate-900 p-4 rounded-xl border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-[#081E36]/20 focus:border-[#081E36] font-medium text-xs sm:text-sm transition-all resize-y"
                  />
                </div>

                {/* Submit Enquiry Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="bg-[#081E36] hover:bg-[#0A2540] active:bg-[#06182C] text-white px-7 py-3 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all shadow-sm active:scale-95 disabled:opacity-70"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <span>{content.header.submitButtonLabel}</span>
                        <Send className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-center py-10 px-4 bg-slate-50/70 border border-slate-200/90 rounded-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
                <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto border border-emerald-200 shadow-sm">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    Enquiry Submitted Successfully!
                  </h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed mt-1">
                    Thank you <strong className="text-slate-800">{name}</strong>. Your inquiry reference is{" "}
                    <span className="font-mono font-bold text-[#081E36] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200/60">
                      {inquiryId}
                    </span>
                    . Our engineering team will contact you at <span className="font-semibold text-slate-800">{email}</span> within 2 hours.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setMessage("");
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-white transition-colors cursor-pointer"
                  >
                    Submit Another Enquiry
                  </button>
                  <a
                    href={`https://wa.me/${content.contactInfo.whatsappNumber}?text=${whatsappMessage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp Chat</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* ── RIGHT PANEL: Deep Solid Navy ("CONTACT INFORMATION") (5 cols) ── */}
          <div className="lg:col-span-5 bg-[#081E36] p-6 sm:p-10 lg:p-12 text-white flex flex-col justify-between space-y-8">
            <div className="space-y-7">
              <div>
                <h2 className="text-base sm:text-lg font-semibold tracking-wider text-white uppercase">
                  {content.contactInfo.title}
                </h2>
                <div className="w-10 h-0.5 bg-[#FFC20E] mt-2.5 rounded-full" />
              </div>

              {/* Contact List */}
              <div className="space-y-6">
                {/* 1. Phone / Institutional Support */}
                <div className="flex items-start gap-4 group">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0 group-hover:bg-white/15 transition-colors">
                    <Phone className="w-5 h-5 text-[#FFC20E]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase block">
                      {content.contactInfo.phoneLabel}
                    </span>
                    <a
                      href={`tel:${content.contactInfo.phone}`}
                      className="text-sm sm:text-base font-semibold text-white hover:text-[#FFC20E] transition-colors mt-0.5 block truncate"
                    >
                      {content.contactInfo.phone}
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(content.contactInfo.phone, "phone")}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 transition-colors shrink-0 cursor-pointer"
                    title="Copy Phone"
                  >
                    {copiedPhone ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* 2. Email / Direct Inquiry */}
                <div className="flex items-start gap-4 group">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0 group-hover:bg-white/15 transition-colors">
                    <Mail className="w-5 h-5 text-[#FFC20E]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase block">
                      {content.contactInfo.emailLabel}
                    </span>
                    <a
                      href={`mailto:${content.contactInfo.email}`}
                      className="text-sm sm:text-base font-bold text-white hover:text-[#FFC20E] transition-colors mt-0.5 block truncate"
                    >
                      {content.contactInfo.email}
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(content.contactInfo.email, "email")}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 transition-colors shrink-0 cursor-pointer"
                    title="Copy Email"
                  >
                    {copiedEmail ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* 3. Address / Regional Hub */}
                <div className="flex items-start gap-4 group">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0 group-hover:bg-white/15 transition-colors">
                    <MapPin className="w-5 h-5 text-[#FFC20E]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-slate-400 tracking-widest uppercase block">
                      {content.contactInfo.addressLabel}
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-slate-200 leading-snug mt-1">
                      {content.contactInfo.primaryAddress}
                    </p>
                    {content.contactInfo.secondaryAddress && (
                      <p className="text-xs text-slate-400 mt-1.5">
                        {content.contactInfo.secondaryAddress}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Support Note & WhatsApp CTA */}
            <div className="pt-6 border-t border-white/10 space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed font-normal">
                {content.contactInfo.supportHoursNote}
              </p>

              <WhatsAppButton
                href={`https://wa.me/${content.contactInfo.whatsappNumber}?text=${whatsappMessage}`}
                label={content.contactInfo.whatsappLabel}
                className="w-full"
              />

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span className="flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#FFC20E]" />
                  <span>{content.contactInfo.existingCustomerLabel}</span>
                </span>
                <Link
                  href="/account/support"
                  className="text-[#FFC20E] font-bold hover:underline flex items-center gap-1"
                >
                  <span>{content.contactInfo.supportLinkLabel}</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* ── Trust Strip (Minimalist Hairline Layout) ── */}
        {content.trustHighlights.length > 0 && (
          <div className="border-t border-b border-slate-200 py-6 sm:py-7 grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {content.trustHighlights.map((item) => {
              const { Icon, colorClass } =
                TRUST_ICON_MAP[item.icon] || TRUST_ICON_MAP.zap;
              return (
                <div key={item.id} className="flex items-start gap-3.5">
                  <Icon
                    className={`w-5 h-5 ${colorClass} shrink-0 mt-0.5 stroke-[1.75]`}
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {item.description}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Regional Hubs & Experience Stores Section (Minimalist Layout) ── */}
        {content.hubs.length > 0 && (
          <section className="pt-4 sm:pt-6 space-y-6 sm:space-y-8">
            <div className="flex items-end justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
                  {content.hubsSection.title}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {content.hubsSection.subtitle}
                </p>
              </div>
              {content.hubsSection.exploreLinkLabel && (
                <Link
                  href={content.hubsSection.exploreLinkHref || "/walk-in"}
                  className="text-xs sm:text-sm font-medium text-slate-900 hover:text-[#2563EB] transition-colors inline-flex items-center gap-1.5 border-b border-slate-300 hover:border-[#2563EB] pb-0.5"
                >
                  <span>{content.hubsSection.exploreLinkLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
              {content.hubs.map((hub) => (
                <div
                  key={hub.id}
                  className="border-t border-slate-200 pt-5 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-lg sm:text-xl font-medium text-slate-900 tracking-tight">
                        {hub.city}
                      </h3>
                      {hub.badge && (
                        <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider shrink-0">
                          {hub.badge}
                        </span>
                      )}
                    </div>
                    {hub.role && (
                      <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                        {hub.role}
                      </div>
                    )}
                    <p className="text-sm text-slate-600 leading-relaxed pt-0.5">
                      {hub.address}
                    </p>
                    {hub.hours && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[1.75]" />
                        <span>{hub.hours}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    {hub.phone && (
                      <a
                        href={`tel:${hub.phone}`}
                        className="text-xs font-medium text-slate-800 hover:text-[#2563EB] transition-colors inline-flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-500 stroke-[1.75]" />
                        <span>Call Store</span>
                      </a>
                    )}
                    {hub.mapUrl && (
                      <a
                        href={hub.mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Get Directions</span>
                        <ExternalLink className="w-3 h-3 stroke-[1.75]" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── FAQ Section (Minimalist Clean Layout) ── */}
        {content.faqs.length > 0 && (
          <section className="pt-8 sm:pt-12 pb-6 sm:pb-10">
            <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-6 sm:mb-8">
              {content.faqTitle || "FAQ"}
            </h2>

            <div className="border-t border-b border-slate-200 divide-y divide-slate-200">
              {content.faqs.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div key={faq.id} className="py-5 sm:py-6">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                      className="w-full flex items-center justify-between gap-6 text-left cursor-pointer group"
                    >
                      <span className="text-base sm:text-lg md:text-[19px] font-normal text-slate-900 group-hover:text-[#0A0A5C] transition-colors leading-snug">
                        {faq.question}
                      </span>
                      <span className="text-slate-500 group-hover:text-slate-900 shrink-0 transition-colors">
                        {isOpen ? (
                          <Minus className="w-4 h-4 stroke-[1.75]" />
                        ) : (
                          <Plus className="w-4 h-4 stroke-[1.75]" />
                        )}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="pt-3 sm:pt-3.5 max-w-3xl text-sm text-slate-600 leading-relaxed animate-in fade-in duration-150">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

      </div>
    </div>
  );
};
