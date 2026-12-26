import fs from "fs";
import path from "path";
import { SERVICES_DATA } from "@/data/servicesData";
import {
  EditableServiceContent,
  ServiceMetric,
  ServiceRoadmapStep,
  hydrateServiceContent,
} from "@/lib/servicesContentTypes";

export type {
  EditableServiceContent,
  ServiceMetric,
  ServiceRoadmapStep,
};
export { hydrateServiceContent };

const STORAGE_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "servicesContentStore.json",
);

export function getDefaultServicesContent(): EditableServiceContent[] {
  return SERVICES_DATA.map((item) => hydrateServiceContent(item));
}

function saveAll(items: EditableServiceContent[]): boolean {
  try {
    const dir = path.dirname(STORAGE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORAGE_PATH, JSON.stringify(items, null, 2), "utf-8");
    return true;
  } catch (err) {
    console.error("Error writing servicesContentStore.json:", err);
    return false;
  }
}

export function getAllServicesContent(): EditableServiceContent[] {
  try {
    if (fs.existsSync(STORAGE_PATH)) {
      const raw = fs.readFileSync(STORAGE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => hydrateServiceContent(item));
      }
    }
  } catch (err) {
    console.error("Error reading servicesContentStore.json:", err);
  }

  const defaults = getDefaultServicesContent();
  saveAll(defaults);
  return defaults;
}

export function getServiceContentBySlug(
  slug: string,
): EditableServiceContent {
  const all = getAllServicesContent();
  return (
    all.find(
      (s) =>
        s.slug.toLowerCase() === slug.toLowerCase() ||
        s.id.toLowerCase() === slug.toLowerCase(),
    ) || all[0]
  );
}

function asStr(val: unknown, fallback: string): string {
  return typeof val === "string" ? val.trim() : fallback;
}

export function updateServiceContent(
  input: Partial<EditableServiceContent> & { id: string },
): EditableServiceContent | null {
  const all = getAllServicesContent();
  const idx = all.findIndex((s) => s.id === input.id || s.slug === input.id);
  if (idx === -1) return null;

  const existing = all[idx];
  const updated: EditableServiceContent = {
    ...existing,
    name: asStr(input.name, existing.name),
    shortDescription: asStr(input.shortDescription, existing.shortDescription),
    description: asStr(input.description, existing.description),
    image: asStr(input.image, existing.image),
    bannerImage: asStr(input.bannerImage, existing.bannerImage),
    highlights: Array.isArray(input.highlights)
      ? input.highlights.map((x) => String(x).trim()).filter(Boolean)
      : existing.highlights,
    metrics: Array.isArray(input.metrics)
      ? input.metrics
          .filter((m) => m && typeof m.label === "string")
          .map((m) => ({
            label: m.label.trim(),
            value: asStr(m.value, ""),
            sublabel: asStr(m.sublabel, ""),
          }))
      : existing.metrics,
    scopeHeading: asStr(input.scopeHeading, existing.scopeHeading),
    complianceNote: asStr(input.complianceNote, existing.complianceNote),
    deliverablesHeading: asStr(
      input.deliverablesHeading,
      existing.deliverablesHeading,
    ),
    features: Array.isArray(input.features)
      ? input.features.map((x) => String(x).trim()).filter(Boolean)
      : existing.features,
    roadmapHeading: asStr(input.roadmapHeading, existing.roadmapHeading),
    roadmapSteps: Array.isArray(input.roadmapSteps)
      ? input.roadmapSteps
          .filter((st) => st && typeof st.title === "string")
          .map((st, i) => ({
            step: asStr(st.step, String(i + 1).padStart(2, "0")),
            title: st.title.trim(),
            desc: asStr(st.desc, ""),
          }))
      : existing.roadmapSteps,
    applicationsHeading: asStr(
      input.applicationsHeading,
      existing.applicationsHeading,
    ),
    applications: Array.isArray(input.applications)
      ? input.applications.map((x) => String(x).trim()).filter(Boolean)
      : existing.applications,
    galleryHeading: asStr(input.galleryHeading, existing.galleryHeading),
    gallery: Array.isArray(input.gallery)
      ? input.gallery.map((x) => String(x).trim()).filter(Boolean)
      : existing.gallery,
    quoteHeading: asStr(input.quoteHeading, existing.quoteHeading),
    quoteSubtitle: asStr(input.quoteSubtitle, existing.quoteSubtitle),
    helplinePhone: asStr(input.helplinePhone, existing.helplinePhone),
    helplineEmail: asStr(input.helplineEmail, existing.helplineEmail),
    whatsappNumber: asStr(
      input.whatsappNumber,
      existing.whatsappNumber,
    ).replace(/\D/g, ""),
    updatedAt: new Date().toISOString(),
  };

  all[idx] = updated;
  if (!saveAll(all)) return null;
  return updated;
}
