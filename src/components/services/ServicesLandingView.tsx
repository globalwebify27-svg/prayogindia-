"use client";

import React from "react";
import { CategoryBreadcrumb } from "@/components/categories/CategoryBreadcrumb";
import { ServiceCard } from "@/components/services/ServiceCard";
import { SERVICES_DATA, ServiceItem } from "@/data/servicesData";
import { ShieldCheck, Award, Wrench, Users } from "lucide-react";

interface ServicesLandingViewProps {
  services?: ServiceItem[];
}

const HIGHLIGHTS = [
  { Icon: Wrench, title: "Turnkey Setup", desc: "End-to-end hardware & installation" },
  { Icon: Award, title: "NEP 2020 Aligned", desc: "Ready for schools & ATL labs" },
  { Icon: Users, title: "Faculty Training", desc: "Hands-on workshops included" },
  { Icon: ShieldCheck, title: "Annual Support", desc: "Warranty & replacement care" },
];

export const ServicesLandingView: React.FC<ServicesLandingViewProps> = ({
  services = SERVICES_DATA,
}) => {
  return (
    <div className="min-h-screen bg-white w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8 space-y-12 sm:space-y-14">
      <div className="space-y-6">
        <CategoryBreadcrumb items={[{ label: "Services" }]} />

        {/* Simple Clean Header */}
        <div className="border-b border-slate-200 pb-6 space-y-2">
          <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight">
            Lab Setup &amp; Services
          </h1>
          <p className="text-sm sm:text-base text-slate-500 max-w-xl">
            Turnkey STEM, robotics, and drone labs for schools, colleges, and
            industry.
          </p>
        </div>
      </div>

      {/* Borderless Services Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
        {services.map((service) => (
          <ServiceCard key={service.id} service={service} />
        ))}
      </div>

      {/* Simple Minimalist Highlights Strip */}
      <div className="border-t border-slate-200 pt-10 pb-6 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
        {HIGHLIGHTS.map(({ Icon, title, desc }) => (
          <div key={title} className="space-y-1.5">
            <Icon className="w-5 h-5 text-[#005CA9] stroke-[1.75]" />
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
