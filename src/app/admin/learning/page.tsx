"use client";

import React, { useState } from "react";
import {
  ExternalLink,
  Copy,
  Check,
  Globe,
  ArrowRight,
  CheckCircle2,
  BookOpen,
} from "lucide-react";
import { LEARNING_HUB_URL } from "@/lib/externalLinks";

const REDIRECT_PLACEMENTS = [
  {
    name: "Desktop Header Navigation",
    location: "Header → Learning Hub",
    behavior: "Opens external website in new tab",
  },
  {
    name: "Mobile Navigation Drawer",
    location: "Mobile Menu → Learning Hub",
    behavior: "Opens external website in new tab",
  },
  {
    name: "Footer Links",
    location: "Tech Blogs & Guides / Training & Flight Certification",
    behavior: "Opens external website in new tab",
  },
  {
    name: "Homepage Guides Section",
    location: "Developer Tutorials & Hardware Guides",
    behavior: "Opens external website in new tab",
  },
  {
    name: "Direct URL Route",
    location: "/learning",
    behavior: "Server-side redirect to external website",
  },
];

export default function AdminLearningPage() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(LEARNING_HUB_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Learning Hub
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            External learning website redirect connected to the storefront.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <a
            href="/learning"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>Test /learning Redirect</span>
          </a>
          <a
            href={LEARNING_HUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A0A5C] hover:bg-[#005CA9] text-white text-xs font-semibold transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Learning Website</span>
          </a>
        </div>
      </div>

      {/* Active Redirect Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#005CA9] flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5 stroke-[1.75]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-slate-900">
                  External Redirect Active
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Live</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Internal Learning Hub articles are disabled on the storefront.
                All Learning Hub links redirect customers directly to your
                dedicated robotics learning website.
              </p>
            </div>
          </div>
        </div>

        {/* Destination URL Box */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Redirect Destination URL
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-800 truncate">
              {LEARNING_HUB_URL}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Connected Storefront Placements */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-slate-500 stroke-[1.75]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Connected Storefront Locations
          </h3>
        </div>

        <div className="divide-y divide-slate-100">
          {REDIRECT_PLACEMENTS.map((item) => (
            <div
              key={item.name}
              className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
            >
              <div>
                <div className="text-sm font-medium text-slate-900">
                  {item.name}
                </div>
                <div className="text-xs text-slate-500">{item.location}</div>
              </div>
              <span className="text-xs text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg self-start sm:self-auto">
                {item.behavior}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
