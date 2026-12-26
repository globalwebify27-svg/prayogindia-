"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ServiceItem } from "@/data/servicesData";
import { ArrowRight } from "lucide-react";

interface ServiceCardProps {
  service: ServiceItem;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({ service }) => {
  return (
    <Link
      href={`/services/${service.slug}`}
      className="group flex flex-col gap-3.5 focus:outline-none"
    >
      {/* Clean Borderless Image */}
      <div className="relative aspect-[16/10] w-full rounded-2xl bg-slate-100 overflow-hidden">
        <Image
          src={service.image}
          alt={service.name}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover group-hover:scale-105 transition-transform duration-500"
        />
      </div>

      {/* Minimal Copy */}
      <div className="space-y-1.5 px-0.5">
        <h3 className="text-lg font-semibold text-slate-900 group-hover:text-[#005CA9] transition-colors leading-snug tracking-tight">
          {service.name}
        </h3>
        <p className="text-sm text-slate-500 leading-relaxed line-clamp-2">
          {service.shortDescription}
        </p>
        <span className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-[#005CA9]">
          <span>View Details</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
        </span>
      </div>
    </Link>
  );
};
