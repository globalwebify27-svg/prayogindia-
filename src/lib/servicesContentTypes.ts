import type { ServiceItem } from "@/data/servicesData";

export interface ServiceMetric {
  label: string;
  value: string;
  sublabel: string;
}

export interface ServiceRoadmapStep {
  step: string;
  title: string;
  desc: string;
}

export interface EditableServiceContent extends ServiceItem {
  highlights: string[];
  metrics: ServiceMetric[];
  scopeHeading: string;
  complianceNote: string;
  deliverablesHeading: string;
  roadmapHeading: string;
  roadmapSteps: ServiceRoadmapStep[];
  applicationsHeading: string;
  galleryHeading: string;
  quoteHeading: string;
  quoteSubtitle: string;
  helplinePhone: string;
  helplineEmail: string;
  whatsappNumber: string;
  updatedAt: string;
}

const DEFAULT_METRICS: ServiceMetric[] = [
  { label: "Timeline", value: "7–14 Days", sublabel: "Turnkey Setup" },
  { label: "Hardware", value: "OEM Direct", sublabel: "Lab Grade" },
  { label: "Training", value: "Certified", sublabel: "Educator Master" },
  { label: "Warranty", value: "1-Year AMC", sublabel: "On-Site Support" },
];

const DEFAULT_ROADMAP: ServiceRoadmapStep[] = [
  {
    step: "01",
    title: "Space Audit & Layout Plan",
    desc: "Site survey, electrical load review, CAD workbench floor layout design.",
  },
  {
    step: "02",
    title: "Hardware Dispatch & Staging",
    desc: "Dispatch of OEM robotics kits, microcontrollers, ESD tools, and test gear.",
  },
  {
    step: "03",
    title: "On-Site Lab Installation",
    desc: "Assembly of modular benches, 3D printers, workstations, and safety systems.",
  },
  {
    step: "04",
    title: "Faculty Training & Handover",
    desc: "Hands-on educator training workshops, curriculum handoff, and AMC start.",
  },
];

export function hydrateServiceContent(
  base: Partial<EditableServiceContent> & ServiceItem,
): EditableServiceContent {
  return {
    id: base.id,
    slug: base.slug,
    name: base.name,
    shortDescription: base.shortDescription,
    image: base.image,
    bannerImage: base.bannerImage || base.image,
    description: base.description || base.shortDescription,
    features: Array.isArray(base.features) ? base.features : [],
    applications: Array.isArray(base.applications) ? base.applications : [],
    gallery: Array.isArray(base.gallery) ? base.gallery : [],
    highlights:
      Array.isArray(base.highlights) && base.highlights.length > 0
        ? base.highlights
        : ["NEP 2020 Aligned", "Govt & ATL Ready", "Turnkey Deployment"],
    metrics:
      Array.isArray(base.metrics) && base.metrics.length > 0
        ? base.metrics
        : DEFAULT_METRICS,
    scopeHeading: base.scopeHeading || "Turnkey Architecture & Lab Scope",
    complianceNote:
      base.complianceNote ||
      "Turnkey installations adhere to CBSE/ICSE STEM guidelines, National Education Policy (NEP 2020), and ISO-certified electrical ESD safety protocols.",
    deliverablesHeading:
      base.deliverablesHeading || "What is Included in this Setup",
    roadmapHeading:
      base.roadmapHeading || "4-Stage Turnkey Deployment Roadmap",
    roadmapSteps:
      Array.isArray(base.roadmapSteps) && base.roadmapSteps.length > 0
        ? base.roadmapSteps
        : DEFAULT_ROADMAP,
    applicationsHeading:
      base.applicationsHeading || "Applicable For Academic & Maker Tiers",
    galleryHeading:
      base.galleryHeading || "Photos of Reference Installations",
    quoteHeading: base.quoteHeading || "Request Official Quotation",
    quoteSubtitle:
      base.quoteSubtitle ||
      "Get custom itemized BOQ, curriculum plan & institutional pricing schedule.",
    helplinePhone: base.helplinePhone || "+91 87097 89641",
    helplineEmail: base.helplineEmail || "institutional@prayogindia.in",
    whatsappNumber: (base.whatsappNumber || "918709789641").replace(/\D/g, ""),
    updatedAt: base.updatedAt || new Date().toISOString(),
  };
}
