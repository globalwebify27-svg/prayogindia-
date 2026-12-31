import { CATEGORIES_HIERARCHY, type CategoryNode } from "@/data/categoriesHierarchy";
import { CATEGORIES_DATA } from "@/data/categories";
import type { Product } from "@/data/mockData";

export interface CategoryTreeSubcategory {
  id: string;
  name: string;
  slug: string;
  image?: string | null;
  children?: CategoryTreeSubcategory[];
}

export interface CategoryTreeItem {
  id: string;
  name: string;
  slug: string;
  image?: string | null;
  description?: string | null;
  subcategories: CategoryTreeSubcategory[];
}

export interface DbCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  image?: string | null;
  parentId?: string | null;
  parent?: {
    id: string;
    name: string;
    slug: string;
    image?: string | null;
  } | null;
  children?: DbCategoryRecord[];
}

export interface ResolvedCategoryPair {
  categoryName: string;
  categorySlug: string;
  subcategory: string;
}

function slugify(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

function normalizeText(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, " ");
}

const PARENT_ALIAS_TO_CANONICAL_SLUG: Record<string, string> = {
  "electronic-components": "electronic-components",
  "components": "electronic-components",
  "cables-connectors": "electronic-components",
  "passives": "electronic-components",
  "robotics": "robotics",
  "robotics-diy-kits": "robotics",
  "robotics-accessories": "robotics",
  "motors-drivers": "robotics",
  "robotics-stem-kits": "robotics",
  "development-boards": "development-boards",
  "arduino-microcontrollers": "development-boards",
  "arduino-and-microcontrollers": "development-boards",
  "arduino-development-boards": "development-boards",
  "arduino-and-development-boards": "development-boards",
  "single-board-computers-dev-boards": "development-boards",
  "controllers": "robotics",
  "drone-technology": "drone-technology",
  "drones-uav-parts": "drone-technology",
  "drones-and-uav-parts": "drone-technology",
  "drones-uav": "drone-technology",
  "sensors-iot": "sensors-iot",
  "sensors-and-iot": "sensors-iot",
  "sensors-modules": "sensors-iot",
  "sensors-electronic-modules": "sensors-iot",
  "iot-wireless-modules": "sensors-iot",
  "batteries-power": "batteries-power",
  "batteries-and-power": "batteries-power",
  "batteries-power-supplies": "batteries-power",
  "mechanical-hardware": "mechanical-hardware",
  "mechanical-and-hardware": "mechanical-hardware",
  "3d-printing": "mechanical-hardware",
  "tools-accessories": "mechanical-hardware",
  "educational-stem-kits": "educational-stem-kits",
  "educational-and-stem-kits": "educational-stem-kits",
  "stem-kits": "educational-stem-kits",
  "industrial-automation": "industrial-automation",
};

const CHILD_TO_PARENT_NODE = new Map<
  string,
  { parent: CategoryNode; child: CategoryNode }
>();

for (const parent of CATEGORIES_HIERARCHY) {
  for (const child of parent.children ?? []) {
    CHILD_TO_PARENT_NODE.set(normalizeText(child.name), { parent, child });
    CHILD_TO_PARENT_NODE.set(slugify(child.slug), { parent, child });
    CHILD_TO_PARENT_NODE.set(slugify(child.name), { parent, child });
  }
}

// Explicit mapping for legacy Flutter/Website category names into parent+sub
const LEGACY_CHILD_MAP: Record<string, { parentSlug: string; subName: string }> = {
  "arduino & microcontrollers": { parentSlug: "development-boards", subName: "Arduino" },
  "arduino & development boards": { parentSlug: "development-boards", subName: "Arduino" },
  "raspberry pi": { parentSlug: "development-boards", subName: "Raspberry Pi" },
  "sensors & modules": { parentSlug: "sensors-iot", subName: "Sensors & Modules" },
  "sensors & electronic modules": { parentSlug: "sensors-iot", subName: "Sensors & Modules" },
  "iot & wireless modules": { parentSlug: "sensors-iot", subName: "IoT Products" },
  "motors & drivers": { parentSlug: "robotics", subName: "Motors & Drivers" },
  "robotics & diy kits": { parentSlug: "robotics", subName: "Robot Kits" },
  "3d printing": { parentSlug: "mechanical-hardware", subName: "3D Accessories" },
  "batteries & chargers": { parentSlug: "batteries-power", subName: "Batteries" },
  "stem kits": { parentSlug: "educational-stem-kits", subName: "STEM Kits" },
  "motors": { parentSlug: "drone-technology", subName: "Motors" },
  "batteries": { parentSlug: "batteries-power", subName: "Batteries" },
};

function findParentNodeByNameOrSlug(raw: string): CategoryNode | undefined {
  const clean = normalizeText(raw);
  const slug = slugify(raw);
  const aliasedSlug = PARENT_ALIAS_TO_CANONICAL_SLUG[slug] || PARENT_ALIAS_TO_CANONICAL_SLUG[raw.toLowerCase().trim().replace(/&/g, "").replace(/\s+/g, "-")] || slug;

  return (
    CATEGORIES_HIERARCHY.find(
      (p) =>
        normalizeText(p.name) === clean ||
        p.slug === slug ||
        p.slug === aliasedSlug,
    ) ||
    (() => {
      const catData = CATEGORIES_DATA.find(
        (c) =>
          normalizeText(c.name) === clean ||
          c.slug === slug ||
          (Array.isArray(c.slugAlias)
            ? c.slugAlias.includes(slug)
            : c.slugAlias === slug),
      );
      if (!catData) return undefined;
      return CATEGORIES_HIERARCHY.find((p) => p.slug === catData.slug);
    })()
  );
}

/**
 * Resolves any combination of raw category name, raw subcategory name, and optional DB parent
 * into one unified canonical (Parent Category, Subcategory) pair so Website, App, Admin, and POS never diverge.
 */
export function resolveCanonicalCategoryPair(
  rawCategoryName?: string | null,
  rawSubcategory?: string | null,
  dbParent?: { name: string; slug: string } | null,
): ResolvedCategoryPair {
  const catInput = (rawCategoryName || "").trim();
  const subInput = (rawSubcategory || "").trim();

  // 1. If DB already links product.category -> parent category via parentId relation
  if (dbParent && dbParent.name) {
    const parentNode = findParentNodeByNameOrSlug(dbParent.name);
    const parentName = parentNode?.name || dbParent.name;
    const parentSlug = parentNode?.slug || dbParent.slug || slugify(parentName);
    const effectiveSub =
      subInput && subInput.toLowerCase() !== "general" ? subInput : catInput;
    return {
      categoryName: parentName,
      categorySlug: parentSlug,
      subcategory: effectiveSub === parentName ? "" : effectiveSub,
    };
  }

  // 2. Check legacy composite strings first (e.g. "Arduino & Microcontrollers")
  const legacyHit = LEGACY_CHILD_MAP[normalizeText(catInput)];
  if (legacyHit) {
    const parentNode =
      CATEGORIES_HIERARCHY.find((p) => p.slug === legacyHit.parentSlug) ||
      CATEGORIES_HIERARCHY[2];
    const resolvedSub =
      subInput &&
      subInput.toLowerCase() !== "general" &&
      subInput.toLowerCase() !== parentNode.name.toLowerCase()
        ? subInput
        : legacyHit.subName;
    return {
      categoryName: parentNode.name,
      categorySlug: parentNode.slug,
      subcategory: resolvedSub,
    };
  }

  // 3. Check if rawCategoryName matches an exact Top-Level Parent Category (before alias/child checks)
  const cleanCatInput = normalizeText(catInput);
  const slugCatInput = slugify(catInput);
  const exactParent = catInput
    ? CATEGORIES_HIERARCHY.find(
        (p) => normalizeText(p.name) === cleanCatInput || p.slug === slugCatInput,
      )
    : undefined;
  if (exactParent) {
    const cleanSub = normalizeText(subInput);
    const matchingChild = exactParent.children?.find(
      (c) => normalizeText(c.name) === cleanSub || c.slug === slugify(subInput),
    );
    return {
      categoryName: exactParent.name,
      categorySlug: exactParent.slug,
      subcategory:
        matchingChild?.name ||
        (subInput && subInput.toLowerCase() !== exactParent.name.toLowerCase()
          ? subInput
          : ""),
    };
  }

  // 4. Check if rawCategoryName is a known Child Subcategory (e.g. "Arduino", "Resistors", "ESC")
  if (catInput) {
    const childHit =
      CHILD_TO_PARENT_NODE.get(cleanCatInput) ||
      CHILD_TO_PARENT_NODE.get(slugCatInput);
    if (childHit) {
      return {
        categoryName: childHit.parent.name,
        categorySlug: childHit.parent.slug,
        subcategory:
          subInput &&
          subInput.toLowerCase() !== "general" &&
          normalizeText(subInput) !== normalizeText(childHit.parent.name)
            ? subInput
            : childHit.child.name,
      };
    }
  }

  // 5. Check Parent Category aliases (e.g. "Components", "Cables & Connectors", "Drones & UAV")
  const aliasedParent = catInput ? findParentNodeByNameOrSlug(catInput) : undefined;
  if (aliasedParent) {
    const cleanSub = normalizeText(subInput);
    const matchingChild = aliasedParent.children?.find(
      (c) => normalizeText(c.name) === cleanSub || c.slug === slugify(subInput),
    );
    return {
      categoryName: aliasedParent.name,
      categorySlug: aliasedParent.slug,
      subcategory:
        matchingChild?.name ||
        (subInput && subInput.toLowerCase() !== aliasedParent.name.toLowerCase()
          ? subInput
          : ""),
    };
  }

  // 5. Fallback for custom admin-created parent categories (keep custom name cleanly)
  const fallbackName = catInput || "Electronic Components";
  return {
    categoryName: fallbackName,
    categorySlug: slugify(fallbackName),
    subcategory:
      subInput && subInput.toLowerCase() !== fallbackName.toLowerCase()
        ? subInput
        : "",
  };
}

/**
 * Checks whether a raw DB Category row represents a known child subcategory
 * (either via parentId != null OR matching a canonical child slug/name that isn't a parent slug).
 */
export function isChildSubcategoryRecord(cat: {
  name: string;
  slug?: string | null;
  parentId?: string | null;
}): boolean {
  if (cat.parentId) return true;
  const slug = slugify(cat.slug || cat.name);
  const cleanName = normalizeText(cat.name);
  const isCanonicalParent = CATEGORIES_HIERARCHY.some(
    (p) => p.slug === slug || normalizeText(p.name) === cleanName,
  );
  if (isCanonicalParent) return false;
  return (
    CHILD_TO_PARENT_NODE.has(cleanName) ||
    CHILD_TO_PARENT_NODE.has(slug) ||
    Boolean(LEGACY_CHILD_MAP[cleanName])
  );
}

/**
 * Builds the canonical Parent Category -> Subcategories tree shared across Website, Mobile App, Admin, and Offline Store.
 * Ensures subcategories NEVER leak as flat top-level categories.
 */
export function buildCanonicalCategoryTree(
  dbCategories: DbCategoryRecord[] = [],
  extraSubcategoriesByParent: Record<string, string[]> = {},
): CategoryTreeItem[] {
  const treeMap = new Map<string, CategoryTreeItem>();

  // 1. Seed canonical 9 parent domains + subcategories first in stable canonical order
  for (const parent of CATEGORIES_HIERARCHY) {
    treeMap.set(parent.slug, {
      id: parent.id,
      name: parent.name,
      slug: parent.slug,
      image: parent.bannerUrl || null,
      description: parent.description,
      subcategories: (parent.children ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
      })),
    });
  }

  // 2. Overlay / merge live DB parent categories & children (preserving custom categories created in Admin)
  const byId = new Map(dbCategories.map((c) => [c.id, c]));

  for (const dbCat of dbCategories) {
    const parentRecord = dbCat.parentId ? byId.get(dbCat.parentId) || dbCat.parent : null;
    if (parentRecord || isChildSubcategoryRecord(dbCat)) {
      const resolved = resolveCanonicalCategoryPair(
        dbCat.name,
        undefined,
        parentRecord || undefined,
      );
      let parentEntry = treeMap.get(resolved.categorySlug);
      if (!parentEntry) {
        parentEntry = {
          id: parentRecord?.id || resolved.categorySlug,
          name: resolved.categoryName,
          slug: resolved.categorySlug,
          image: parentRecord?.image || null,
          subcategories: [],
        };
        treeMap.set(resolved.categorySlug, parentEntry);
      }
      const subName = resolved.subcategory || dbCat.name;
      if (
        subName &&
        !parentEntry.subcategories.some(
          (s) => normalizeText(s.name) === normalizeText(subName),
        )
      ) {
        parentEntry.subcategories.push({
          id: dbCat.id,
          name: subName,
          slug: dbCat.slug || slugify(subName),
          image: dbCat.image || null,
        });
      }
      continue;
    }

    // DB Top-level parent category row
    const resolved = resolveCanonicalCategoryPair(dbCat.name);
    const existing = treeMap.get(resolved.categorySlug);
    if (existing) {
      // Keep canonical display name while adopting DB ID and custom image/children if provided
      existing.id = dbCat.id || existing.id;
      if (dbCat.image) existing.image = dbCat.image;
      if (dbCat.description) existing.description = dbCat.description;
      for (const child of dbCat.children ?? []) {
        if (
          !existing.subcategories.some(
            (s) => normalizeText(s.name) === normalizeText(child.name),
          )
        ) {
          existing.subcategories.push({
            id: child.id,
            name: child.name,
            slug: child.slug || slugify(child.name),
            image: child.image || null,
          });
        }
      }
    } else {
      treeMap.set(resolved.categorySlug, {
        id: dbCat.id,
        name: dbCat.name,
        slug: dbCat.slug || resolved.categorySlug,
        image: dbCat.image || null,
        description: dbCat.description || null,
        subcategories: (dbCat.children ?? []).map((child) => ({
          id: child.id,
          name: child.name,
          slug: child.slug || slugify(child.name),
          image: child.image || null,
        })),
      });
    }
  }

  // 3. Ensure any product-level subcategories not in defaults appear cleanly under their parent
  for (const [parentName, subNames] of Object.entries(extraSubcategoriesByParent)) {
    const resolved = resolveCanonicalCategoryPair(parentName);
    let parentEntry = treeMap.get(resolved.categorySlug);
    if (!parentEntry) {
      parentEntry = {
        id: resolved.categorySlug,
        name: resolved.categoryName,
        slug: resolved.categorySlug,
        subcategories: [],
      };
      treeMap.set(resolved.categorySlug, parentEntry);
    }
    for (const subName of subNames) {
      const trimmed = (subName || "").trim();
      if (!trimmed || trimmed.toLowerCase() === "general") continue;
      if (
        !parentEntry.subcategories.some(
          (s) => normalizeText(s.name) === normalizeText(trimmed),
        )
      ) {
        parentEntry.subcategories.push({
          id: `${parentEntry.slug}-${slugify(trimmed)}`,
          name: trimmed,
          slug: slugify(trimmed),
        });
      }
    }
  }

  return Array.from(treeMap.values());
}

/**
 * Universal Category Matcher for Prayog India.
 * Accurately determines if a product belongs to a given category slug or category name.
 */
export function isProductInCategory(
  product: Product,
  categoryIdentifier: string,
): boolean {
  if (!product || !categoryIdentifier) return false;
  const target = categoryIdentifier.toLowerCase().trim();
  if (target === "all" || target === "all-categories") return true;

  const pCat = (product.category || "").toLowerCase().trim();
  const pSub = (product.subcategory || "").toLowerCase().trim();
  const pName = (product.name || "").toLowerCase();
  const pSku = (product.sku || "").toUpperCase();

  if (pCat === target || pCat.includes(target) || target.includes(pCat)) {
    return true;
  }
  if (pSub && (pSub === target || pSub.includes(target) || target.includes(pSub))) {
    return true;
  }

  if (target.includes("arduino") || target.includes("microcontroller")) {
    return (
      pCat.includes("arduino") ||
      pCat.includes("microcontroller") ||
      pSub.includes("arduino") ||
      pSku.includes("ARD") ||
      pName.includes("arduino") ||
      pName.includes("atmega")
    );
  }

  if (
    target.includes("drone") ||
    target.includes("uav") ||
    target.includes("flight controller")
  ) {
    return (
      pCat.includes("drone") ||
      pCat.includes("uav") ||
      pSub.includes("drone") ||
      pSub.includes("flight controller") ||
      pSub.includes("esc") ||
      pSub.includes("propeller") ||
      pSku.includes("DRN") ||
      pSku.includes("UAV") ||
      pName.includes("pixhawk") ||
      pName.includes("flight controller") ||
      pName.includes("propeller") ||
      pName.includes("bldc") ||
      pName.includes("esc")
    );
  }

  if (
    target === "robotics" ||
    target.includes("robot") ||
    target.includes("diy kit")
  ) {
    return (
      ((pCat.includes("robot") || pCat.includes("diy kit")) &&
        !pCat.includes("stem")) ||
      pSub.includes("robot") ||
      pSku.includes("ROB") ||
      pSku.includes("KIT") ||
      pName.includes("robot") ||
      pName.includes("chassis")
    );
  }

  if (
    target.includes("development-board") ||
    target.includes("dev-board") ||
    target.includes("dev board") ||
    target.includes("single board") ||
    target.includes("raspberry")
  ) {
    return (
      pCat.includes("development board") ||
      pCat.includes("single board") ||
      pCat.includes("dev board") ||
      pCat.includes("raspberry") ||
      pCat.includes("sbc") ||
      pCat.includes("jetson") ||
      pSub.includes("raspberry") ||
      pSub.includes("development board") ||
      pSku.includes("SBC") ||
      pSku.includes("DEV") ||
      pSku.includes("RPI") ||
      pName.includes("raspberry pi") ||
      pName.includes("jetson") ||
      pName.includes("esp32")
    );
  }

  if (
    target.includes("sensor") ||
    target.includes("iot") ||
    target.includes("wireless")
  ) {
    return (
      pCat.includes("sensor") ||
      pCat.includes("iot") ||
      pCat.includes("wireless") ||
      pCat.includes("electronic module") ||
      pSub.includes("sensor") ||
      pSub.includes("iot") ||
      pSku.includes("SEN") ||
      pSku.includes("IOT") ||
      pName.includes("sensor") ||
      pName.includes("ultrasonic") ||
      pName.includes("radar") ||
      pName.includes("lidar") ||
      pName.includes("esp32") ||
      pName.includes("lora")
    );
  }

  if (
    target.includes("stem") ||
    target.includes("education") ||
    target.includes("tinkering")
  ) {
    return (
      pCat.includes("stem") ||
      pCat.includes("educational") ||
      pCat.includes("tinkering") ||
      pCat.includes("science") ||
      pSub.includes("stem") ||
      pSku.includes("STM") ||
      pName.includes("stem") ||
      pName.includes("science kit") ||
      pName.includes("atl") ||
      pName.includes("educational")
    );
  }

  if (
    target.includes("motor") ||
    target.includes("stepper") ||
    target.includes("driver")
  ) {
    return (
      pCat.includes("motor") ||
      pCat.includes("stepper") ||
      pCat.includes("driver") ||
      pSub.includes("motor") ||
      pSub.includes("driver") ||
      pSku.includes("MOT") ||
      pName.includes("motor") ||
      pName.includes("stepper") ||
      pName.includes("driver") ||
      pName.includes("nema") ||
      pName.includes("servo")
    );
  }

  if (
    target.includes("electronic-component") ||
    target.includes("component") ||
    target.includes("passive") ||
    target.includes("resistor") ||
    target.includes("capacitor") ||
    target.includes("ic") ||
    target.includes("relay")
  ) {
    return (
      pCat.includes("component") ||
      pCat.includes("resistor") ||
      pCat.includes("capacitor") ||
      pCat.includes("relay") ||
      pCat.includes("diode") ||
      pCat.includes("transistor") ||
      pCat.includes("ic") ||
      pSub.includes("resistor") ||
      pSub.includes("capacitor") ||
      pSub.includes("ic") ||
      pSub.includes("relay") ||
      pSku.includes("CMP") ||
      pSku.includes("RES") ||
      pSku.includes("CAP") ||
      pSku.includes("REL")
    );
  }

  if (
    target.includes("battery") ||
    target.includes("power") ||
    target.includes("charger")
  ) {
    return (
      pCat.includes("battery") ||
      pCat.includes("power") ||
      pSub.includes("battery") ||
      pSku.includes("BAT") ||
      pSku.includes("PWR") ||
      pName.includes("lipo") ||
      pName.includes("battery") ||
      pName.includes("bms")
    );
  }

  if (
    target.includes("mechanical") ||
    target.includes("hardware") ||
    target.includes("3d")
  ) {
    return (
      pCat.includes("mechanical") ||
      pCat.includes("hardware") ||
      pCat.includes("3d") ||
      pSub.includes("mechanical") ||
      pSub.includes("hardware") ||
      pSku.includes("MEC") ||
      pSku.includes("HRD")
    );
  }

  if (
    target.includes("industrial") ||
    target.includes("automation") ||
    target.includes("plc")
  ) {
    return (
      pCat.includes("industrial") ||
      pCat.includes("automation") ||
      pSub.includes("automation") ||
      pSku.includes("IND") ||
      pSku.includes("AUT")
    );
  }

  return false;
}

/**
 * Granular Subcategory Matcher for Prayog India.
 */
export function isProductInSubcategory(
  product: Product,
  subcategoryName: string,
  subcategorySlug: string,
): boolean {
  if (!product) return false;

  const subName = subcategoryName.toLowerCase().trim();
  const subSlug = subcategorySlug.toLowerCase().trim();
  const subStem = subName.endsWith("s") && subName.length > 3 ? subName.slice(0, -1) : subName;
  const slugStem = subSlug.endsWith("s") && subSlug.length > 3 ? subSlug.slice(0, -1) : subSlug;

  const pCat = (product.category || "").toLowerCase().trim();
  const pSub = (product.subcategory || "").toLowerCase().trim();
  const pName = (product.name || "").toLowerCase();

  const matchesTerm = (field: string) => {
    if (!field) return false;
    return (
      field === subName ||
      field === subSlug ||
      field.includes(subName) ||
      field.includes(subStem) ||
      (slugStem.length >= 3 && field.includes(slugStem))
    );
  };

  if (matchesTerm(pCat) || matchesTerm(pSub)) {
    return true;
  }

  if (subStem.length >= 4 && pName.includes(subStem)) {
    return true;
  }

  return false;
}
