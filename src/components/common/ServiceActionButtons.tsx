"use client";

import React from "react";
import { Send } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";

interface RequestQuoteButtonProps {
  onClick: () => void;
  label?: string;
  className?: string;
}

export const RequestQuoteButton: React.FC<RequestQuoteButtonProps> = ({
  onClick,
  label = "Request Quote",
  className = "",
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-11 bg-[#0A0A5C] hover:bg-[#005CA9] active:scale-[0.98] text-white px-4 sm:px-6 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${className}`}
  >
    <Send className="w-3.5 h-3.5 shrink-0" />
    <span>{label}</span>
  </button>
);

interface WhatsAppButtonProps {
  href: string;
  label?: string;
  className?: string;
}

export const WhatsAppButton: React.FC<WhatsAppButtonProps> = ({
  href,
  label = "WhatsApp",
  className = "",
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={`h-11 bg-[#16A34A] hover:bg-[#15803D] active:scale-[0.98] text-white px-4 sm:px-6 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${className}`}
  >
    <WhatsAppIcon className="w-4 h-4 shrink-0" />
    <span>{label}</span>
  </a>
);
