"use client";

import React from "react";
import Image from "next/image";
import { Address } from "@/data/accountData";

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi NCR",
  "Chandigarh",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
];

export const POPULAR_BANKS = [
  "Choose an Option",
  "HDFC Bank",
  "State Bank of India (SBI)",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Punjab National Bank",
  "Bank of Baroda",
  "Canara Bank",
  "Union Bank of India",
  "IndusInd Bank",
  "Yes Bank",
  "Other 50+ Indian Banks",
];

// ── Authentic Vector Logos for Card Networks & Payment Methods
export const VisaCardLogo: React.FC<{ className?: string }> = ({ className = "h-3 w-auto" }) => (
  <svg viewBox="0 0 48 16" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M19.125 15.367H15.08l2.529-14.734h4.045l-2.529 14.734zm15.426-14.39c-.808-.307-2.072-.64-3.649-.64-4.015 0-6.84 2.029-6.864 4.937-.027 2.146 2.016 3.344 3.551 4.056 1.579.734 2.109 1.205 2.103 1.862-.012 1.009-1.267 1.47-2.441 1.47-1.633 0-2.5-.236-3.834-.805l-.539-.247-.582 3.424c.969.425 2.76 1.794 4.629.815 4.269 0 7.042-2.008 7.072-5.118.016-1.706-1.071-3.007-3.42-4.076-1.424-.687-2.296-1.144-2.296-1.842 0-.635.736-1.285 2.336-1.285 1.332-.027 2.304.27 3.053.58l.369.17.587-3.301zm11.758 0h-3.131c-.969 0-1.697.268-2.122 1.229l-6.064 13.828h4.256s.696-1.836.854-2.238c.465 0 4.595.038 5.179.038.122.529.497 2.2 1.497 2.2h3.757l-3.226-15.057zm-4.707 9.873c.334-.852 1.611-4.148 1.611-4.148-.024.04.331-.856.533-1.417l.273 1.287s.772 3.553.94 4.278h-3.357zm-27.876-9.873l-3.957 10.378-.423-2.036c-.732-2.355-3.009-4.908-5.56-6.195l3.606 13.064h4.277l6.37-15.211h-4.313z"
      fill="#1A1F71"
    />
    <path
      d="M8.283.643H.822L0 1.011c6.31 1.528 10.493 5.437 12.235 9.874l-1.764-8.497c-.302-1.206-1.226-1.702-2.188-1.745z"
      fill="#F7B600"
    />
  </svg>
);

export const MastercardCardLogo: React.FC<{ className?: string }> = ({ className = "h-3.5 w-auto" }) => (
  <svg viewBox="0 0 32 20" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="10" cy="10" r="8" fill="#EB001B" />
    <circle cx="22" cy="10" r="8" fill="#F79E1B" />
    <path
      d="M16 4.372a7.96 7.96 0 0 0-2.88 5.628c0 2.247 1.107 4.236 2.88 5.628A7.96 7.96 0 0 0 18.88 10 7.96 7.96 0 0 0 16 4.372z"
      fill="#FF5F00"
    />
  </svg>
);

export const RuPayCardLogo: React.FC<{ className?: string }> = ({ className = "h-3 w-auto" }) => (
  <Image
    src="/images/payments/rupay.webp"
    alt="RuPay"
    width={64}
    height={20}
    className={`object-contain inline-block ${className}`}
  />
);

export const UpiBadgeLogo: React.FC<{ className?: string }> = ({ className = "h-3.5 w-auto" }) => (
  <Image
    src="/images/payments/upi.webp"
    alt="UPI"
    width={64}
    height={20}
    className={`object-contain inline-block ${className}`}
  />
);

const normalizeAddressKey = (a: Partial<Address>): string => {
  const street = (a.street || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const pincode = (a.pincode || "").replace(/\D/g, "");
  const name = (a.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${name}-${street}-${pincode}`;
};

export const deduplicateAddresses = (addrs: Address[]): Address[] => {
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  const unique: Address[] = [];

  for (const a of addrs) {
    if (!a || !a.street || !a.street.trim()) continue;
    const key = normalizeAddressKey(a);
    if (!seenKeys.has(key) && (!a.id || !seenIds.has(a.id))) {
      seenKeys.add(key);
      if (a.id) seenIds.add(a.id);
      unique.push(a);
    }
  }
  return unique;
};

export type AddressLabelType = "Home" | "Office" | "Lab / College";

export interface ShippingSpecsMeta {
  specs?: {
    _shipping?: {
      airFreightCharge?: number;
      surfaceFreightCharge?: number;
      shippingCharge?: number;
      shippingCost?: number;
      pickupCharge?: number;
    };
  };
}

export interface LegacyOrderItemFields {
  id?: string;
  name?: string;
  sku?: string;
  price?: number;
  image?: string;
}

export function createClientAddressId(): string {
  return `addr-${Date.now()}`;
}

export function nowEpochMs(): number {
  return Date.now();
}

export function normalizeAddressType(val?: string | null): AddressLabelType {
  if (val === "Office" || val === "Lab / College" || val === "Home") {
    return val;
  }
  return "Home";
}

export function isPlaceholderEmail(email?: string | null): boolean {
  if (!email) return true;
  return (
    email.includes("@prayogindia.com") ||
    email.includes("@otp.") ||
    email.startsWith("user.")
  );
}

export function isLegacyDemoAddress(addr: Partial<Address>): boolean {
  return Boolean(
    addr.street?.includes("Green Glen Tech Park") ||
      addr.id === "addr_1" ||
      addr.pincode?.includes("560103"),
  );
}
