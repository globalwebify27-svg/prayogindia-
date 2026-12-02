"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CircuitBoard,
  Cpu,
  Zap,
  Radio,
  Layers,
  Activity,
  Bot,
  Plane,
  Camera,
  Wrench,
  Wifi,
} from "lucide-react";
import { CategoryData } from "@/data/categories";
import {
  RoboticsCategoryIcon,
  ArduinoCategoryIcon,
  SensorsCategoryIcon,
  DroneCategoryIcon,
  StemCategoryIcon,
  IoTCategoryIcon,
  DevBoardCategoryIcon,
  ComponentsCategoryIcon,
} from "@/components/icons/CategoryIcons";

interface CategoryCardProps {
  category: CategoryData;
  index?: number;
}

const renderCategoryIcon = (slug: string, name: string, className: string) => {
  const s = slug.toLowerCase();
  const n = name.toLowerCase();

  if (s.includes("arduino") || s.includes("microcontroller") || n.includes("arduino"))
    return <ArduinoCategoryIcon className={className} />;
  if (s.includes("robot") || n.includes("robot"))
    return <RoboticsCategoryIcon className={className} />;
  if (s.includes("sensor") || n.includes("sensor"))
    return <SensorsCategoryIcon className={className} />;
  if (s.includes("drone") || n.includes("drone") || s.includes("uav"))
    return <DroneCategoryIcon className={className} />;
  if (s.includes("stem") || s.includes("educational") || n.includes("stem"))
    return <StemCategoryIcon className={className} />;
  if (s.includes("iot") || s.includes("wireless") || n.includes("iot"))
    return <IoTCategoryIcon className={className} />;
  if (s.includes("electronic-component") || s.includes("component") || n.includes("component"))
    return <ComponentsCategoryIcon className={className} />;
  if (s.includes("dev-board") || s.includes("development-board") || n.includes("development"))
    return <DevBoardCategoryIcon className={className} />;
  if (s.includes("raspberry") || n.includes("raspberry"))
    return <CircuitBoard className={className} />;
  if (s.includes("motor") || s.includes("driver") || s.includes("power") || s.includes("batter"))
    return <Zap className={className} />;
  if (s.includes("camera") || s.includes("imaging"))
    return <Camera className={className} />;
  if (s.includes("tool") || s.includes("hardware"))
    return <Wrench className={className} />;
  if (s.includes("3d-print"))
    return <Layers className={className} />;
  if (s.includes("communication") || s.includes("network"))
    return <Wifi className={className} />;

  return <Cpu className={className} />;
};

function CategoryIconBadge({ slug, name }: { slug: string; name: string }) {
  return <>{renderCategoryIcon(slug, name, "w-3.5 h-3.5 sm:w-4.5 sm:h-4.5 stroke-[1.8]")}</>;
}

export const CategoryCard: React.FC<CategoryCardProps> = ({
  category,
  index = 0,
}) => {
  const subNames =
    category.subcategories && category.subcategories.length > 0
      ? category.subcategories
          .slice(0, 3)
          .map((s) => s.name)
          .join(", ")
      : category.shortDescription;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.25) }}
      viewport={{ once: true }}
      className="h-full"
    >
      <Link
        href={`/categories/${category.slug}`}
        className="group bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 hover:border-[#2563EB] hover:shadow-lg hover:shadow-sky-500/10 transition-all duration-300 p-2 sm:p-3 flex flex-col justify-between overflow-hidden block h-full focus:outline-none"
      >
        <div>
          {/* Top Visual Image Box */}
          <div className="relative h-24 sm:h-38 w-full mb-2 sm:mb-3 rounded-lg sm:rounded-xl overflow-hidden bg-slate-100">
            <Image
              src={category.image}
              alt={category.name}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-500"
            />
            {/* Top Right Item Count Pill */}
            <div className="absolute top-1.5 right-1.5 sm:top-2.5 sm:right-2.5 bg-[#2563EB] text-white font-bold text-[8px] sm:text-[10px] px-1.5 sm:px-2.5 py-0.5 rounded-full shadow-xs">
              {category.productCount.toLocaleString()}+ items
            </div>
          </div>
        </div>

        {/* Bottom Info Row */}
        <div className="flex items-center gap-1.5 sm:gap-3 pt-0.5 sm:pt-1">
          {/* Category Icon Badge */}
          <div className="w-6 h-6 sm:w-9 sm:h-9 rounded-md sm:rounded-xl bg-sky-50 text-[#2563EB] flex items-center justify-center shrink-0 border border-sky-100 group-hover:bg-[#2563EB] group-hover:text-white transition-colors">
            <CategoryIconBadge slug={category.slug} name={category.name} />
          </div>

          {/* Title and Subtitle */}
          <div className="flex-1 min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-[#2563EB] transition-colors truncate">
              {category.shortName || category.name}
            </h3>
            <p className="text-[9px] sm:text-[10.5px] font-medium text-slate-400 truncate">
              {subNames}
            </p>
          </div>

          {/* Circle Arrow Action Button (desktop) */}
          <div className="hidden sm:flex w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-sky-50 text-[#2563EB] group-hover:bg-[#2563EB] group-hover:text-white items-center justify-center shrink-0 transition-colors">
            <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </div>
        </div>
      </Link>
    </motion.div>
  );
};
