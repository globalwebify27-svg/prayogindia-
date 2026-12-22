"use client";

import React from "react";
import { Award } from "lucide-react";

export type IncentiveRuleTypeOption =
  | "PERCENTAGE"
  | "FIXED_AMOUNT"
  | "CATEGORY_WISE"
  | "PRODUCT_WISE"
  | "ROLE_WISE"
  | "SLAB_TIERED";

interface CreateRuleModalProps {
  open: boolean;
  ruleName: string;
  setRuleName: (v: string) => void;
  ruleType: IncentiveRuleTypeOption;
  setRuleType: (v: IncentiveRuleTypeOption) => void;
  rulePct: string;
  setRulePct: (v: string) => void;
  ruleFixed: string;
  setRuleFixed: (v: string) => void;
  ruleRole: string;
  setRuleRole: (v: string) => void;
  rulePriority: string;
  setRulePriority: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function CreateIncentiveRuleModal({
  open,
  ruleName,
  setRuleName,
  ruleType,
  setRuleType,
  rulePct,
  setRulePct,
  ruleFixed,
  setRuleFixed,
  ruleRole,
  setRuleRole,
  rulePriority,
  setRulePriority,
  onClose,
  onSubmit,
}: CreateRuleModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl p-5 w-full max-w-md space-y-3.5 shadow-xl"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Award className="w-4 h-4 text-blue-600" />
          Create Incentive Rule
        </div>
        <input
          required
          value={ruleName}
          onChange={(e) => setRuleName(e.target.value)}
          placeholder="Rule name (e.g. Sales Executive 7% Profit)"
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
        <select
          value={ruleType}
          onChange={(e) => setRuleType(e.target.value as IncentiveRuleTypeOption)}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        >
          <option value="ROLE_WISE">Role-wise (% of Profit)</option>
          <option value="PERCENTAGE">Flat % of Net Profit</option>
          <option value="FIXED_AMOUNT">Fixed ₹ Per Sale</option>
          <option value="CATEGORY_WISE">Category-wise (% of Profit)</option>
          <option value="PRODUCT_WISE">Product-wise (% of Profit)</option>
          <option value="SLAB_TIERED">Sales Slab-based</option>
        </select>
        {ruleType === "ROLE_WISE" && (
          <select
            value={ruleRole}
            onChange={(e) => setRuleRole(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          >
            <option value="SALES_EXECUTIVE">SALES_EXECUTIVE</option>
            <option value="STORE_MANAGER">STORE_MANAGER</option>
            <option value="POS_CASHIER">POS_CASHIER</option>
            <option value="REGIONAL_MANAGER">REGIONAL_MANAGER</option>
          </select>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          {ruleType === "FIXED_AMOUNT" ? (
            <input
              required
              type="number"
              step="0.01"
              value={ruleFixed}
              onChange={(e) => setRuleFixed(e.target.value)}
              placeholder="Fixed ₹ amount"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          ) : (
            <input
              required
              type="number"
              step="0.1"
              value={rulePct}
              onChange={(e) => setRulePct(e.target.value)}
              placeholder="% of Net Profit"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          )}
          <input
            type="number"
            value={rulePriority}
            onChange={(e) => setRulePriority(e.target.value)}
            placeholder="Priority (1=highest)"
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            Save Rule
          </button>
        </div>
      </form>
    </div>
  );
}

interface AssignExecutiveModalProps {
  orderId: string | null;
  executiveId: string;
  setExecutiveId: (v: string) => void;
  executives: Array<{ id: string; name: string; role: string }>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function AssignExecutiveModal({
  orderId,
  executiveId,
  setExecutiveId,
  executives,
  onClose,
  onSubmit,
}: AssignExecutiveModalProps) {
  if (!orderId) return null;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3.5 shadow-xl"
      >
        <div className="font-bold text-slate-900 text-sm">
          Assign Sales Executive
        </div>
        <select
          required
          value={executiveId}
          onChange={(e) => setExecutiveId(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        >
          <option value="">Select Executive...</option>
          {executives.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name} ({ex.role})
            </option>
          ))}
        </select>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            Assign &amp; Calculate
          </button>
        </div>
      </form>
    </div>
  );
}

interface RecordPayoutModalProps {
  target: {
    id: string;
    incentiveAmount: number;
    paidAmount: number;
    staffUser: { name: string };
  } | null;
  amount: string;
  setAmount: (v: string) => void;
  method: string;
  setMethod: (v: string) => void;
  reference: string;
  setReference: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function RecordPayoutModal({
  target,
  amount,
  setAmount,
  method,
  setMethod,
  reference,
  setReference,
  onClose,
  onSubmit,
}: RecordPayoutModalProps) {
  if (!target) return null;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3.5 shadow-xl"
      >
        <div className="font-bold text-slate-900 text-sm">
          Record Payout — {target.staffUser.name}
        </div>
        <div className="text-xs text-slate-500">
          Remaining balance: ₹
          {(target.incentiveAmount - target.paidAmount).toLocaleString("en-IN")}
        </div>
        <input
          required
          type="number"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (partial or full)"
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        >
          <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
          <option value="UPI">UPI</option>
          <option value="CASH">Cash</option>
        </select>
        <input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Payment reference / UTR (optional)"
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
          >
            Record Payout
          </button>
        </div>
      </form>
    </div>
  );
}
