"use client";

import React, { useState } from "react";
import { MapPin, AlertTriangle, AlertCircle, BatteryCharging } from "lucide-react";
import { Product } from "@/data/mockData";

const AirPlaneSVG = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
  </svg>
);

const RoadFreightSVG = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
    <path d="M15 18H9" />
    <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14v10Z" />
    <circle cx="17" cy="18" r="2" />
    <circle cx="7" cy="18" r="2" />
  </svg>
);

const StorePickupSVG = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
    <path d="M2 7h20" />
    <circle cx="12" cy="7" r="2" />
  </svg>
);

interface DeliveryEstimatorCardProps {
  product: Product;
  className?: string;
}

export const DeliveryEstimatorCard: React.FC<DeliveryEstimatorCardProps> = ({
  product,
  className = "",
}) => {
  const [pincode, setPincode] = useState("");
  const [pincodeStatus, setPincodeStatus] = useState<"idle" | "valid" | "invalid">("idle");
  const [estimatedDates, setEstimatedDates] = useState<{
    air: string;
    surface: string;
    locationName?: string;
  } | null>(null);

  const isAirAllowed = product.airFreightAllowed !== false;
  const isSurfaceAllowed = product.surfaceFreightAllowed !== false;
  const isLocalPickupAllowed = product.localPickupAllowed !== false;

  const handleCheckPincode = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPin = pincode.trim().replace(/\D/g, "");
    if (/^\d{6}$/.test(cleanPin)) {
      let airDays = 2;
      let surfaceDays = 4;
      let location = "";

      if (cleanPin.startsWith("834")) {
        airDays = 1;
        surfaceDays = 1;
        location = "Ranchi Local";
      } else if (
        cleanPin.startsWith("83") ||
        cleanPin.startsWith("82") ||
        cleanPin.startsWith("80") ||
        cleanPin.startsWith("81") ||
        cleanPin.startsWith("84") ||
        cleanPin.startsWith("85")
      ) {
        airDays = 1;
        surfaceDays = 2;
        location = "Jharkhand / Bihar";
      } else if (
        cleanPin.startsWith("70") ||
        cleanPin.startsWith("71") ||
        cleanPin.startsWith("75") ||
        cleanPin.startsWith("76")
      ) {
        airDays = 2;
        surfaceDays = 3;
        location = "East Zone";
      } else if (
        cleanPin.startsWith("11") ||
        cleanPin.startsWith("12") ||
        cleanPin.startsWith("20") ||
        cleanPin.startsWith("40") ||
        cleanPin.startsWith("56") ||
        cleanPin.startsWith("50") ||
        cleanPin.startsWith("60") ||
        cleanPin.startsWith("38") ||
        cleanPin.startsWith("41")
      ) {
        airDays = 2;
        surfaceDays = 4;
        location = "Metro Express";
      } else if (
        cleanPin.startsWith("19") ||
        cleanPin.startsWith("17") ||
        cleanPin.startsWith("78") ||
        cleanPin.startsWith("79") ||
        cleanPin.startsWith("74")
      ) {
        airDays = 4;
        surfaceDays = 7;
        location = "Remote Zone";
      } else {
        airDays = 3;
        surfaceDays = 5;
        location = "Pan-India Standard";
      }

      const fmtDate = (daysAhead: number) => {
        const d = new Date();
        d.setDate(d.getDate() + daysAhead);
        return d.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
        });
      };

      setEstimatedDates({
        air: fmtDate(airDays),
        surface: fmtDate(surfaceDays),
        locationName: location,
      });
      setPincodeStatus("valid");
    } else {
      setEstimatedDates(null);
      setPincodeStatus("invalid");
    }
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 space-y-2.5 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
          <h4 className="text-[13px] sm:text-sm font-semibold text-slate-900 tracking-tight truncate">
            Check estimated delivery
          </h4>
        </div>
        {pincodeStatus === "valid" && estimatedDates?.locationName && (
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0">
            {estimatedDates.locationName}
          </span>
        )}
      </div>

      {/* Pincode Input + Check Button */}
      <form onSubmit={handleCheckPincode} className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          value={pincode}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, "");
            setPincode(val);
            if (pincodeStatus !== "idle") {
              setPincodeStatus("idle");
              setEstimatedDates(null);
            }
          }}
          placeholder="Enter 6-digit pincode"
          className="flex-1 h-10 px-3.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0B0F6B] focus:ring-2 focus:ring-blue-100 transition-all"
        />
        <button
          type="submit"
          className="h-10 px-5 rounded-lg bg-[#0B0F6B] hover:bg-[#080D58] active:bg-[#05093D] text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] shrink-0"
        >
          Check
        </button>
      </form>

      {/* Validation Error */}
      {pincodeStatus === "invalid" && (
        <p className="text-[11px] font-medium text-rose-600">
          Please enter a valid 6-digit PIN code.
        </p>
      )}

      {/* Estimated Dates Result (Shown cleanly after check) */}
      {pincodeStatus === "valid" && estimatedDates && (
        <div className="grid grid-cols-3 gap-2 pt-0.5 text-center">
          <div
            className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border text-[11px] ${
              !isAirAllowed
                ? "bg-amber-50/50 border-amber-200/70 text-amber-800"
                : "bg-blue-50/60 border-blue-200/80 text-blue-900"
            }`}
          >
            <div className="flex items-center gap-1 font-semibold">
              <AirPlaneSVG className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>By Air</span>
            </div>
            <span className="text-[10px] font-bold mt-0.5 truncate w-full">
              {isAirAllowed ? estimatedDates.air : "Restricted"}
            </span>
          </div>

          <div
            className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border text-[11px] ${
              !isSurfaceAllowed
                ? "bg-slate-50 border-slate-200 text-slate-500"
                : "bg-emerald-50/60 border-emerald-200/80 text-emerald-900"
            }`}
          >
            <div className="flex items-center gap-1 font-semibold">
              <RoadFreightSVG className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>By Road</span>
            </div>
            <span className="text-[10px] font-bold mt-0.5 truncate w-full">
              {isSurfaceAllowed ? estimatedDates.surface : "N/A"}
            </span>
          </div>

          <div
            className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border text-[11px] ${
              !isLocalPickupAllowed
                ? "bg-slate-50 border-slate-200 text-slate-500"
                : "bg-purple-50/60 border-purple-200/80 text-purple-900"
            }`}
          >
            <div className="flex items-center gap-1 font-semibold">
              <StorePickupSVG className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              <span>Pickup</span>
            </div>
            <span className="text-[10px] font-bold mt-0.5 truncate w-full">
              {isLocalPickupAllowed ? "Ready in 2h" : "N/A"}
            </span>
          </div>
        </div>
      )}

      {/* Handling Flags (Only shown when configured) */}
      {(product.isBatteryProduct ||
        product.isHazardousItem ||
        product.isFragileItem ||
        product.isDangerousGoods) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {product.isBatteryProduct && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              <BatteryCharging className="w-3 h-3" /> Battery Product
            </span>
          )}
          {product.isFragileItem && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
              <AlertCircle className="w-3 h-3" /> Fragile Handling
            </span>
          )}
          {(product.isHazardousItem || product.isDangerousGoods) && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
              <AlertTriangle className="w-3 h-3" /> Special Cargo Handling
            </span>
          )}
        </div>
      )}
    </div>
  );
};
