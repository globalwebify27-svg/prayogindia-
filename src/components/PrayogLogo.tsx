"use client";

import React from "react";
import Image from "next/image";

interface PrayogLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  showSubtitle?: boolean;
  dark?: boolean;
}

export const PrayogLogo: React.FC<PrayogLogoProps> = ({
  className = "",
  size = "md",
  dark = false,
}) => {
  const sizeClasses = {
    sm: "h-8 sm:h-9 w-auto",
    md: "h-8 sm:h-9 lg:h-9 xl:h-10 2xl:h-11 w-auto",
    lg: "h-12 sm:h-16 lg:h-18 w-auto",
    xl: "h-16 sm:h-20 lg:h-24 w-auto",
  };

  return (
    <div
      className={`inline-flex flex-col items-start select-none group cursor-pointer ${className}`}
    >
      <div className="flex items-center relative">
        {/* Precise contrast backplate for 'The World of ROBOTICS' pill when rendered on light/white backgrounds */}
        {!dark && (
          <div
            className="absolute bg-[#0F172A] rounded-full pointer-events-none transition-transform duration-200 group-hover:scale-[1.02]"
            style={{
              left: "17.0%",
              top: "68.2%",
              width: "67.2%",
              height: "23.9%",
              borderRadius: "9999px",
            }}
            aria-hidden="true"
          />
        )}
        <Image
          src={
            dark ? "/images/prayog-logo-white.png" : "/images/prayog-logo.png"
          }
          alt="Prayog India - The World of Robotics"
          width={220}
          height={64}
          className={`${sizeClasses[size]} w-auto object-contain relative z-10 drop-shadow-xs transition-transform duration-200 group-hover:scale-[1.02]`}
          priority
        />
      </div>
    </div>
  );
};

export default PrayogLogo;
