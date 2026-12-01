"use client";

import React, { useState, useEffect, useMemo } from "react";

import {
  Users,
  Search,
  ShoppingBag,
  MessageSquare,
  Gift,
  Store,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { CustomerTypeCode, CUSTOMER_TYPE_RULES } from "@/data/customerTypes";
import { TablePagination, paginateRows } from "@/components/admin/TablePagination";

interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  type: CustomerTypeCode;
  companyName?: string;
  gstin?: string;
  locationLabel?: string;
  storeLocation?: string;
  rewardPoints: number;
  totalOrders: number;
  totalSpend: number;
  openTickets: number;
  emailVerified?: boolean;
  mobileVerified?: boolean;
  registeredDate: string;
  lastOrderDate?: string;
}

interface LiveLoyaltyRule {
  tierCode: string;
  name: string;
  pointsPer100Spent: number;
  redemptionRateRupees: number;
  maxRedemptionPercentage: number;
  registrationBonus: number;
}

type FilterType = "ALL" | CustomerTypeCode;

interface ApiCustomerRow {
  id: string;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  customerType?: string | null;
  companyName?: string | null;
  gstin?: string | null;
  locationLabel?: string | null;
  rewardPoints?: number | null;
  totalOrders?: number | null;
  totalSpent?: number | null;
  openTickets?: number | null;
  emailVerified?: boolean | null;
  mobileVerified?: boolean | null;
  createdAt?: string | null;
  lastOrderDate?: string | null;
}

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loyaltyRules, setLoyaltyRules] = useState<LiveLoyaltyRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<FilterType>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const fetchCustomers = () => {
    return fetch("/api/admin/customers?limit=250")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || "Failed to load customers.");
        }
        return data;
      })
      .then((data) => {
        const mapped: CustomerRecord[] = (data.data || []).map((c: ApiCustomerRow) => ({
          id: c.id,
          name: c.name || c.phone || "Customer",
          email: c.email || "",
          phone: c.phone || "",
          type: (c.customerType as CustomerTypeCode) || "B2C",
          companyName: c.companyName || undefined,
          gstin: c.gstin || undefined,
          locationLabel: c.locationLabel || undefined,
          rewardPoints: c.rewardPoints || 0,
          totalOrders: c.totalOrders || 0,
          totalSpend: c.totalSpent || 0,
          openTickets: c.openTickets || 0,
          emailVerified: Boolean(c.emailVerified),
          mobileVerified: Boolean(c.mobileVerified),
          registeredDate: c.createdAt
            ? new Date(c.createdAt).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "—",
          lastOrderDate: c.lastOrderDate || undefined,
        }));
        setCustomers(mapped);
        setError("");
        if (Array.isArray(data.loyaltyRules)) {
          setLoyaltyRules(data.loyaltyRules);
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load customers.");
      })
      .finally(() => setLoading(false));
  };

  const loadCustomers = () => {
    setLoading(true);
    setError("");
    void fetchCustomers();
  };

  useEffect(() => {
    void fetchCustomers();
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return customers.filter((c) => {
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.companyName && c.companyName.toLowerCase().includes(q)) ||
        (c.gstin && c.gstin.toLowerCase().includes(q)) ||
        (c.locationLabel && c.locationLabel.toLowerCase().includes(q)) ||
        (c.storeLocation && c.storeLocation.toLowerCase().includes(q));

      if (selectedFilter === "ALL") return matchesSearch;
      return matchesSearch && c.type === selectedFilter;
    });
  }, [customers, searchQuery, selectedFilter]);

  const pagination = useMemo(
    () => paginateRows(filteredCustomers, page, pageSize),
    [filteredCustomers, page, pageSize],
  );

  // Calculate Customer Type Breakdown from live DB data
  const typeStats = (
    ["B2C", "B2B", "WALK_IN", "REGISTERED", "GUEST"] as CustomerTypeCode[]
  ).map((code) => {
    const meta = CUSTOMER_TYPE_RULES[code] || CUSTOMER_TYPE_RULES.B2C;
    const dbRule = loyaltyRules.find((r) => r.tierCode === code);
    const records = customers.filter((c) => c.type === code);
    const count = records.length;
    const totalSpend = records.reduce((sum, c) => sum + c.totalSpend, 0);
    const totalOrders = records.reduce((sum, c) => sum + c.totalOrders, 0);
    const coinsRate = dbRule ? dbRule.pointsPer100Spent : meta.rewards.coinsPerHundredRs;
    return {
      code,
      meta,
      count,
      totalSpend,
      totalOrders,
      coinsRate,
    };
  });

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Clean Minimalistic Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Customer CRM
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {customers.length} customer accounts • Total LTV ₹
              {Math.round(
                customers.reduce((sum, c) => sum + c.totalSpend, 0),
              ).toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadCustomers}
            disabled={loading}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Minimal Customer Segment Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {typeStats.map(({ code, meta, count, totalSpend, totalOrders, coinsRate }) => {
          const isSelected = selectedFilter === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => {
                setSelectedFilter(isSelected ? "ALL" : code);
                setPage(1);
              }}
              className={`bg-white p-3.5 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                isSelected
                  ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-xs"
                  : "border-slate-200/80 hover:border-slate-300 shadow-2xs"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                  {meta.name.replace(" Customer", "")}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${meta.badgeBg} ${meta.badgeColor} ${meta.badgeBorder}`}
                >
                  {count}
                </span>
              </div>

              <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate tabular-nums">
                ₹{Math.round(totalSpend).toLocaleString("en-IN")}
              </div>

              <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between pt-1 border-t border-slate-100">
                <span>{totalOrders} orders</span>
                <span className="text-emerald-600 font-semibold">
                  {coinsRate}x coins
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 w-full">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, email, phone, company, GSTIN, or city..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 pl-9 text-xs text-slate-800 focus:outline-none focus:border-[#00AEEF]"
          />
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        </div>

        <div className="flex gap-1.5 overflow-x-auto scrollbar-none w-full sm:w-auto pb-1 sm:pb-0 text-xs">
          {(
            [
              "ALL",
              "B2C",
              "B2B",
              "WALK_IN",
              "REGISTERED",
              "GUEST",
            ] as FilterType[]
          ).map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setSelectedFilter(tab);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                selectedFilter === tab
                  ? "bg-[#00AEEF] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab === "ALL"
                ? "All Types"
                : tab === "B2C"
                  ? "B2C"
                  : tab === "B2B"
                    ? "B2B"
                    : tab === "WALK_IN"
                      ? "Walk-in"
                      : tab === "REGISTERED"
                        ? "Registered"
                        : "Guest"}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-2xl text-xs font-bold">
          {error}
        </div>
      )}

      {/* Customer CRM Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="p-4">Customer Details</th>
                <th className="p-4">Customer Type</th>
                <th className="p-4">Location / Company</th>
                <th className="p-4 text-center">Orders</th>
                <th className="p-4 text-right">Lifetime Spend</th>
                <th className="p-4 text-right">Coins / Rewards</th>
                <th className="p-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 text-xs">
                    Loading customer records...
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 text-xs">
                    No customer records match your filters.
                  </td>
                </tr>
              ) : (
                pagination.slice.map((c) => {
                  const meta = CUSTOMER_TYPE_RULES[c.type] || CUSTOMER_TYPE_RULES.B2C;

                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="p-4 space-y-0.5">
                        <span className="font-bold text-slate-900 text-xs block">
                          {c.name}
                        </span>
                        {c.email && (
                          <span className="text-[11px] text-slate-500 block">
                            {c.email}
                          </span>
                        )}
                        {c.phone && (
                          <span className="text-[10px] text-slate-400 font-mono block">
                            {c.phone}
                          </span>
                        )}
                      </td>

                      <td className="p-4">
                        <span
                          className={`inline-flex items-center text-[10px] font-bold uppercase px-2.5 py-1 rounded-full border ${meta.badgeBg} ${meta.badgeColor} ${meta.badgeBorder}`}
                        >
                          {meta.name.replace(" Customer", "")}
                        </span>
                      </td>

                      <td className="p-4 space-y-0.5">
                        {c.companyName ? (
                          <>
                            <span className="font-bold text-slate-800 block text-xs">
                              {c.companyName}
                            </span>
                            {c.gstin && (
                              <span className="text-[10px] text-slate-400 font-mono block">
                                GSTIN: {c.gstin}
                              </span>
                            )}
                          </>
                        ) : c.storeLocation ? (
                          <>
                            <span className="font-bold text-slate-800 text-xs flex items-center gap-1">
                              <Store className="w-3 h-3 text-amber-600" /> POS Walk-in
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono block">
                              {c.storeLocation}
                            </span>
                          </>
                        ) : (
                          <>
                            {c.locationLabel ? (
                              <span className="text-slate-700 font-semibold text-[11px] flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-blue-500 shrink-0" />
                                {c.locationLabel}
                              </span>
                            ) : (
                              <span className="text-slate-500 text-[11px] block">
                                Joined {c.registeredDate}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400 block">
                              {c.lastOrderDate
                                ? `Last order: ${c.lastOrderDate}`
                                : c.mobileVerified
                                  ? "Mobile Verified"
                                  : "Joined " + c.registeredDate}
                            </span>
                          </>
                        )}
                      </td>

                      <td className="p-4 text-center font-bold text-slate-900">
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md">
                          <ShoppingBag className="w-3 h-3 text-[#00AEEF]" />{" "}
                          {c.totalOrders}
                        </span>
                      </td>

                      <td className="p-4 text-right font-mono font-black text-slate-900 text-sm">
                        ₹{c.totalSpend.toLocaleString("en-IN")}
                      </td>

                      <td className="p-4 text-right">
                        <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200">
                          <Gift className="w-3 h-3" /> {c.rewardPoints} Coins
                        </span>
                      </td>

                      <td className="p-4 text-right space-x-1.5">
                        {c.phone && (
                          <a
                            href={`https://wa.me/${c.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(`Hi ${c.name}, greetings from Prayog India! How can we assist with your hardware requirements?`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white transition-colors inline-flex items-center gap-1 text-[11px] font-bold shadow-2xs"
                            title="Direct WhatsApp Message"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          {...pagination}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          className="px-4 py-3"
        />
      </div>
    </div>
  );
}
