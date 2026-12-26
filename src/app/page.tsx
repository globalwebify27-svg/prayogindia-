"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import type { TabType } from "@/components/Header";
import { HeroSection } from "@/components/HeroSection";
import { StatsSection } from "@/components/StatsSection";

// Phase 1 Component Imports (direct imports prevent dynamic-chunk blank gaps on scroll)
import { ShopByCategory } from "@/components/home/ShopByCategory";
import { FeaturedCategories } from "@/components/home/FeaturedCategories";
import { CATEGORIES_DATA, matchCategory } from "@/data/categories";
import { ProductGridSection } from "@/components/ProductGridSection";
import { DealsAndOffersSection } from "@/components/home/DealsAndOffersSection";
import { BrowsingHistorySection } from "@/components/home/BrowsingHistorySection";
import { RoboticsCollectionShowcase } from "@/components/home/RoboticsCollectionShowcase";
import { WhyChoosePrayog } from "@/components/home/WhyChoosePrayog";
import { BrandPartners } from "@/components/home/BrandPartners";
import { KnowledgeCenterSection } from "@/components/home/KnowledgeCenterSection";
import { B2BSection, TestimonialsSection } from "@/components/AdditionalSections";
import { ServicesSection } from "@/components/CompanySections";
import type { Product } from "@/data/mockData";

const QuickViewModal = dynamic(
  () => import("@/components/Modals").then((m) => m.QuickViewModal),
  { ssr: false }
);
import { useCartStore, useWishlistStore, useUIStore } from "@/store";
import { useRouter } from "next/navigation";
import { LEARNING_HUB_URL } from "@/lib/externalLinks";

export default function Home() {
  const router = useRouter();

  // Fine-grained store subscriptions
  const storeAddToCart = useCartStore((s) => s.addToCart);
  const storeToggleWishlist = useWishlistStore((s) => s.toggleWishlist);
  const wishlist = useWishlistStore((s) => s.wishlist);
  const openB2BModal = useUIStore((s) => s.openB2BModal);
  const [selectedQuickView, setSelectedQuickView] = useState<Product | null>(
    null,
  );

  // Cart Management Handlers
  const handleAddToCart = (product: Product) => {
    storeAddToCart(product);
  };

  // Wishlist Handler
  const handleToggleWishlist = (product: Product) => {
    storeToggleWishlist(product);
  };

  // Canonical Slug Mapping Helper
  const getCategorySlug = (catName: string): string => {
    if (!catName) return "/products";
    const lower = catName.toLowerCase().trim();
    if (lower === "all" || lower === "") return "/products";
    if (lower.startsWith("/categories/") || lower.startsWith("/products")) return lower;

    // 1. Exact match on category slug, name, shortName, id, or slugAlias
    const exactCategory = CATEGORIES_DATA.find(
      (c) =>
        matchCategory(c, lower) ||
        c.slug.toLowerCase() === lower ||
        c.id.toLowerCase() === lower ||
        c.name.toLowerCase() === lower ||
        (c.shortName && c.shortName.toLowerCase() === lower) ||
        (Array.isArray(c.slugAlias)
          ? c.slugAlias.some((a) => a.toLowerCase() === lower)
          : c.slugAlias?.toLowerCase() === lower)
    );
    if (exactCategory) return `/categories/${exactCategory.slug}`;

    // 2. Exact match on subcategory slug or subcategory name
    for (const c of CATEGORIES_DATA) {
      const exactSub = c.subcategories.find(
        (s) =>
          s.slug.toLowerCase() === lower ||
          s.name.toLowerCase() === lower ||
          (s.slugAlias && s.slugAlias.some((a) => a.toLowerCase() === lower))
      );
      if (exactSub) return `/categories/${c.slug}/${exactSub.slug}`;
    }

    // 3. Keyword / semantic fallback matching (prioritizing specific terms)
    if (
      lower.includes("robot") ||
      lower.includes("motor") ||
      lower.includes("stepper") ||
      lower.includes("driver")
    )
      return "/categories/robotics";
    if (lower.includes("drone") || lower.includes("uav"))
      return "/categories/drone-technology";
    if (
      lower.includes("arduino") ||
      lower.includes("devboard") ||
      lower.includes("development") ||
      lower.includes("single board") ||
      lower.includes("raspberry")
    )
      return "/categories/development-boards";
    if (
      lower.includes("stem") ||
      lower.includes("education") ||
      lower.includes("lab kit")
    )
      return "/categories/educational-stem-kits";
    if (
      lower.includes("sensor") ||
      lower.includes("iot") ||
      lower.includes("wireless")
    )
      return "/categories/sensors-iot";
    if (lower.includes("batter") || lower.includes("power"))
      return "/categories/batteries-power";
    if (
      lower.includes("prototyp") ||
      lower.includes("mechanical") ||
      lower.includes("hardware") ||
      lower.includes("tool") ||
      lower.includes("3d")
    )
      return "/categories/mechanical-hardware";
    if (lower.includes("industr") || lower.includes("automat"))
      return "/categories/industrial-automation";
    if (
      lower.includes("component") ||
      lower.includes("cable") ||
      lower.includes("resistor") ||
      lower.includes("capacitor")
    )
      return "/categories/electronic-components";

    return "/products";
  };

  const handleCategoryNavigation = (catName: string) => {
    const targetSlugUrl = getCategorySlug(catName);
    router.push(targetSlugUrl);
  };

  const handleTabChange = (tab: TabType, subCategory?: string) => {
    if (subCategory) {
      router.push(getCategorySlug(subCategory));
      return;
    }
    switch (tab) {
      case "products":
        router.push("/products");
        break;
      case "categories":
        router.push("/categories");
        break;
      case "services":
        router.push("/services");
        break;
      case "learning-hub":
        window.open(LEARNING_HUB_URL, "_blank", "noopener,noreferrer");
        break;
      case "offers": {
        const el = document.getElementById("top-deals");
        if (el) {
          el.scrollIntoView({ behavior: "smooth" });
        } else {
          router.push("/#top-deals");
        }
        break;
      }
      case "about":
        router.push("/about");
        break;
      case "contact-careers":
      case "contact":
        router.push("/contact");
        break;
      case "careers":
        router.push("/careers");
        break;
      case "drone-technology":
        router.push("/categories/drone-technology");
        break;
      case "robotics-kits":
        router.push("/categories/robotics");
        break;
      case "arduino-iot":
        router.push("/categories/arduino-development-boards");
        break;
      case "stem-kits":
        router.push("/categories/stem-kits");
        break;
      default:
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const wishlistIds = wishlist.map((p) => p.id);

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 selection:bg-[#1E56A0] selection:text-white">
      <main className="min-h-[70vh]">
        {/* LOCKED HERO SECTION */}
            <HeroSection
              onExploreProducts={() => handleTabChange("products")}
              onExploreSolutions={() => handleTabChange("services")}
            />

            {/* 1. Shop by Category */}
            <ShopByCategory onSelectCategory={handleCategoryNavigation} />

            {/* 2. Featured Products */}
            <FeaturedCategories
              onSelectCategory={handleCategoryNavigation}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              onQuickView={(prod) => setSelectedQuickView(prod)}
              wishlistIds={wishlistIds}
            />

            {/* 3. Trending Products / Category Sliders */}
            <ProductGridSection
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              onQuickView={(prod) => setSelectedQuickView(prod)}
              wishlistIds={wishlistIds}
              onSeeAll={handleCategoryNavigation}
            />

            {/* 6. Deals & Offers */}
            <DealsAndOffersSection
              onShopDeals={() => handleTabChange("products")}
            />

            {/* 6.5 Recent View Carousel */}
            <BrowsingHistorySection
              title="Recent View"
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              onQuickView={(prod) => setSelectedQuickView(prod)}
            />

            {/* 7. Robotics Collection Showcase */}
            <RoboticsCollectionShowcase
              onExploreCollection={handleCategoryNavigation}
            />

            {/* 9. Services Preview */}
            <ServicesSection onOpenB2BModal={openB2BModal} />

            {/* 10. Why Choose Prayog India */}
            <WhyChoosePrayog />

            {/* 11. Brand Partners */}
            <BrandPartners />

            {/* 12. Customer Reviews & Verified Builds */}
            <TestimonialsSection />

            {/* 13. Knowledge Center & Blog Guides */}
            <KnowledgeCenterSection />

            <B2BSection onOpenB2BModal={openB2BModal} />

            {/* 14. Trust Stats & Capabilities */}
            <StatsSection />
      </main>

      {selectedQuickView && (
        <QuickViewModal
          product={selectedQuickView}
          onClose={() => setSelectedQuickView(null)}
          onAddToCart={handleAddToCart}
        />
      )}
    </div>
  );
}
