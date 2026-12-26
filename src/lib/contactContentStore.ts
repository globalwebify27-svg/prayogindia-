import fs from "fs";
import path from "path";
import { COMPANY_INFO } from "@/data/companyData";

export type TrustIconKey = "zap" | "shield" | "building";

export interface ContactTrustHighlight {
  id: string;
  icon: TrustIconKey;
  title: string;
  description: string;
}

export interface ContactRegionalHub {
  id: string;
  city: string;
  role: string;
  badge: string;
  address: string;
  phone: string;
  hours: string;
  mapUrl: string;
}

export interface ContactFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface ContactPageContent {
  header: {
    statusBadge: string;
    statusHours: string;
    title: string;
    subtitle: string;
    submitButtonLabel: string;
  };
  inquiryDomains: string[];
  contactInfo: {
    title: string;
    phoneLabel: string;
    phone: string;
    emailLabel: string;
    email: string;
    addressLabel: string;
    primaryAddress: string;
    secondaryAddress: string;
    supportHoursNote: string;
    whatsappNumber: string;
    whatsappLabel: string;
    whatsappPrefill: string;
    existingCustomerLabel: string;
    supportLinkLabel: string;
  };
  trustHighlights: ContactTrustHighlight[];
  hubsSection: {
    title: string;
    subtitle: string;
    exploreLinkLabel: string;
    exploreLinkHref: string;
  };
  hubs: ContactRegionalHub[];
  faqTitle: string;
  faqs: ContactFaqItem[];
  updatedAt: string;
}

const STORAGE_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "contactContentStore.json",
);

export function getDefaultContactContent(): ContactPageContent {
  return {
    header: {
      statusBadge: "Support Desk Active",
      statusHours: "Mon–Sat 9AM–7PM IST",
      title: "Send an Enquiry",
      subtitle:
        "Fill out the details below and our robotics engineering team will connect with you.",
      submitButtonLabel: "Submit Enquiry",
    },
    inquiryDomains: [
      "Robotics & STEM Lab Setup (BOQ)",
      "Microcontrollers & Dev Boards (Arduino/RPi)",
      "Drone, UAV Parts & Flight Controllers",
      "Electronic Components & Sensor Arrays",
      "Bulk Institutional Orders & School POs",
      "Custom Mechatronics R&D Project",
    ],
    contactInfo: {
      title: "CONTACT INFORMATION",
      phoneLabel: "INSTITUTIONAL SUPPORT",
      phone: COMPANY_INFO.phone,
      emailLabel: "DIRECT INQUIRY",
      email: COMPANY_INFO.email,
      addressLabel: "REGIONAL & TECH HUBS",
      primaryAddress: `${COMPANY_INFO.address}, ${COMPANY_INFO.city}, ${COMPANY_INFO.state} - ${COMPANY_INFO.pincode}`,
      secondaryAddress: "1st Floor, City Centre, Club Road, Ranchi - 834001",
      supportHoursNote:
        "Our academic counselors and robotics engineers are available Mon–Sat (9AM – 7PM) for immediate assistance.",
      whatsappNumber: COMPANY_INFO.whatsapp,
      whatsappLabel: "Chat on WhatsApp Directly",
      whatsappPrefill:
        "Hello Prayog India! I have a question regarding hardware / lab setups.",
      existingCustomerLabel: "Existing Customer?",
      supportLinkLabel: "Support Tickets",
    },
    trustHighlights: [
      {
        id: "trust-1",
        icon: "zap",
        title: "Rapid Technical Response",
        description: "Under 2 hours during desk hours by robotics engineers",
      },
      {
        id: "trust-2",
        icon: "shield",
        title: "100% Genuine Components",
        description:
          "OEM direct sourcing with replacement warranties & datasheets",
      },
      {
        id: "trust-3",
        icon: "building",
        title: "Institutional Tech Hubs",
        description:
          "Walk-in labs & distribution in Bengaluru, Ranchi & Patna",
      },
    ],
    hubsSection: {
      title: "Experience Centers",
      subtitle:
        "Visit our walk-in stores to test microcontrollers, drone kits, and robotics setups in person.",
      exploreLinkLabel: "Explore all stores",
      exploreLinkHref: "/walk-in",
    },
    hubs: [
      {
        id: "hub-bengaluru",
        city: "Bengaluru",
        role: "Headquarters & R&D Hub",
        badge: "Tech Hub & Lab",
        address:
          "Prayog Tech Hub, Plot 42, Electronics City Phase 1, Bengaluru, Karnataka - 560100",
        phone: "+91 87097 89641",
        hours: "Mon – Sat: 9:00 AM – 6:30 PM",
        mapUrl: "https://maps.google.com/?q=Electronics+City+Phase+1+Bengaluru",
      },
      {
        id: "hub-ranchi",
        city: "Ranchi",
        role: "Regional Hub & Walk-in Store",
        badge: "Express 24h Hub",
        address: "1st Floor, City Centre, Club Road, Ranchi, Jharkhand - 834001",
        phone: "+91 87097 89641",
        hours: "Mon – Sat: 9:30 AM – 7:30 PM",
        mapUrl: "https://maps.google.com/?q=Club+Road+Ranchi+Jharkhand",
      },
      {
        id: "hub-patna",
        city: "Patna",
        role: "Regional Experience Center",
        badge: "Walk-in Store",
        address:
          "Prayog STEM Center, Kankarbagh Main Road, Patna, Bihar - 800020",
        phone: "+91 87097 89641",
        hours: "Mon – Sat: 9:30 AM – 7:00 PM",
        mapUrl: "https://maps.google.com/?q=Kankarbagh+Patna+Bihar",
      },
    ],
    faqTitle: "FAQ",
    faqs: [
      {
        id: "faq-1",
        question:
          "How quickly do you respond to institutional BOQ and lab quotations?",
        answer:
          "Our mechatronics engineering and sales desk prepares and emails customized technical BOQs and GST-compliant estimates within 2 to 4 business hours.",
      },
      {
        id: "faq-2",
        question:
          "Do you provide official GST Tax Invoices for university or school grants?",
        answer:
          "Yes. Every order and institutional procurement includes a 100% compliant B2B Tax Invoice with your institution's GSTIN, SAC/HSN codes, and official seal.",
      },
      {
        id: "faq-3",
        question:
          "Can I visit a physical store to test components before purchasing?",
        answer:
          "Absolutely! You are welcome to visit our Experience Centers in Bengaluru (Electronics City), Ranchi (Club Road / Main Road), and Patna (Kankarbagh) for hands-on trials of microcontrollers, drones, and robotics modules.",
      },
      {
        id: "faq-4",
        question: "What if a component arrives damaged or doesn't work?",
        answer:
          "We provide a 7-day instant replacement guarantee for all verified manufacturing defects. Our technical support engineers will assist you via video call or dispatch a fresh replacement immediately.",
      },
      {
        id: "faq-5",
        question: "Do you offer on-site faculty training and lab installation?",
        answer:
          "Yes. For turnkey Robotics, AI, and ATL Lab setups, our certified field application engineers visit your campus for installation, wiring, and hands-on faculty workshops.",
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function asStr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function asIcon(value: unknown): TrustIconKey {
  if (value === "zap" || value === "shield" || value === "building") {
    return value;
  }
  return "zap";
}

export function sanitizeContactContent(
  input: Partial<ContactPageContent>,
): ContactPageContent {
  const defaults = getDefaultContactContent();

  const header = input.header || defaults.header;
  const contactInfo = input.contactInfo || defaults.contactInfo;
  const hubsSection = input.hubsSection || defaults.hubsSection;

  const inquiryDomains = Array.isArray(input.inquiryDomains)
    ? input.inquiryDomains
        .map((d) => (typeof d === "string" ? d.trim() : ""))
        .filter(Boolean)
    : defaults.inquiryDomains;

  const trustHighlights: ContactTrustHighlight[] = Array.isArray(
    input.trustHighlights,
  )
    ? input.trustHighlights
        .filter((t) => t && typeof t.title === "string" && t.title.trim())
        .map((t, idx) => ({
          id: asStr(t.id, `trust-${idx + 1}`),
          icon: asIcon(t.icon),
          title: t.title.trim(),
          description: asStr(t.description, ""),
        }))
    : defaults.trustHighlights;

  const hubs: ContactRegionalHub[] = Array.isArray(input.hubs)
    ? input.hubs
        .filter((h) => h && typeof h.city === "string" && h.city.trim())
        .map((h, idx) => ({
          id: asStr(h.id, `hub-${idx + 1}`),
          city: h.city.trim(),
          role: asStr(h.role, ""),
          badge: asStr(h.badge, ""),
          address: asStr(h.address, ""),
          phone: asStr(h.phone, ""),
          hours: asStr(h.hours, ""),
          mapUrl: asStr(h.mapUrl, ""),
        }))
    : defaults.hubs;

  const faqs: ContactFaqItem[] = Array.isArray(input.faqs)
    ? input.faqs
        .filter((f) => f && typeof f.question === "string" && f.question.trim())
        .map((f, idx) => ({
          id: asStr(f.id, `faq-${idx + 1}`),
          question: f.question.trim(),
          answer: asStr(f.answer, ""),
        }))
    : defaults.faqs;

  return {
    header: {
      statusBadge: asStr(header.statusBadge, defaults.header.statusBadge),
      statusHours: asStr(header.statusHours, defaults.header.statusHours),
      title: asStr(header.title, defaults.header.title),
      subtitle: asStr(header.subtitle, defaults.header.subtitle),
      submitButtonLabel: asStr(
        header.submitButtonLabel,
        defaults.header.submitButtonLabel,
      ),
    },
    inquiryDomains:
      inquiryDomains.length > 0 ? inquiryDomains : defaults.inquiryDomains,
    contactInfo: {
      title: asStr(contactInfo.title, defaults.contactInfo.title),
      phoneLabel: asStr(
        contactInfo.phoneLabel,
        defaults.contactInfo.phoneLabel,
      ),
      phone: asStr(contactInfo.phone, defaults.contactInfo.phone),
      emailLabel: asStr(
        contactInfo.emailLabel,
        defaults.contactInfo.emailLabel,
      ),
      email: asStr(contactInfo.email, defaults.contactInfo.email),
      addressLabel: asStr(
        contactInfo.addressLabel,
        defaults.contactInfo.addressLabel,
      ),
      primaryAddress: asStr(
        contactInfo.primaryAddress,
        defaults.contactInfo.primaryAddress,
      ),
      secondaryAddress: asStr(
        contactInfo.secondaryAddress,
        defaults.contactInfo.secondaryAddress,
      ),
      supportHoursNote: asStr(
        contactInfo.supportHoursNote,
        defaults.contactInfo.supportHoursNote,
      ),
      whatsappNumber: asStr(
        contactInfo.whatsappNumber,
        defaults.contactInfo.whatsappNumber,
      ).replace(/\D/g, ""),
      whatsappLabel: asStr(
        contactInfo.whatsappLabel,
        defaults.contactInfo.whatsappLabel,
      ),
      whatsappPrefill: asStr(
        contactInfo.whatsappPrefill,
        defaults.contactInfo.whatsappPrefill,
      ),
      existingCustomerLabel: asStr(
        contactInfo.existingCustomerLabel,
        defaults.contactInfo.existingCustomerLabel,
      ),
      supportLinkLabel: asStr(
        contactInfo.supportLinkLabel,
        defaults.contactInfo.supportLinkLabel,
      ),
    },
    trustHighlights,
    hubsSection: {
      title: asStr(hubsSection.title, defaults.hubsSection.title),
      subtitle: asStr(hubsSection.subtitle, defaults.hubsSection.subtitle),
      exploreLinkLabel: asStr(
        hubsSection.exploreLinkLabel,
        defaults.hubsSection.exploreLinkLabel,
      ),
      exploreLinkHref: asStr(
        hubsSection.exploreLinkHref,
        defaults.hubsSection.exploreLinkHref,
      ),
    },
    hubs,
    faqTitle: asStr(input.faqTitle, defaults.faqTitle),
    faqs,
    updatedAt: new Date().toISOString(),
  };
}

export function getContactContent(): ContactPageContent {
  try {
    if (fs.existsSync(STORAGE_PATH)) {
      const raw = fs.readFileSync(STORAGE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as Partial<ContactPageContent>;
      return sanitizeContactContent(parsed);
    }
  } catch (err) {
    console.error("Error reading contactContentStore.json:", err);
  }

  const defaults = getDefaultContactContent();
  saveContactContent(defaults);
  return defaults;
}

export function saveContactContent(content: ContactPageContent): boolean {
  try {
    const dir = path.dirname(STORAGE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORAGE_PATH, JSON.stringify(content, null, 2), "utf-8");
    return true;
  } catch (err) {
    console.error("Error writing contactContentStore.json:", err);
    return false;
  }
}
