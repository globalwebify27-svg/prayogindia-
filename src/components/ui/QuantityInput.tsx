"use client";

import React, { useState, useEffect } from "react";
import { useUIStore } from "@/store";

export interface QuantityInputProps {
  value: number;
  max: number;
  min?: number;
  onChangeQuantity: (newQty: number) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Reusable inline numeric input for quantity steppers.
 * Supports manual typing, Escape/Enter/Arrow keys, and strict stock clamping with toast feedback.
 */
export const QuantityInput: React.FC<QuantityInputProps> = ({
  value,
  max,
  min = 1,
  onChangeQuantity,
  className = "",
  ariaLabel,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  const showLimitToast = (limit: number) => {
    useUIStore.getState().showToast({
      title:
        limit <= 0
          ? "This item is currently out of stock."
          : `Only ${limit} units available in stock`,
      type: "error",
      iconType: "stock-limit",
      duration: 2500,
    });
  };

  const commit = (raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      setDraft(String(value));
      return;
    }

    if (max <= 0) {
      showLimitToast(0);
      setDraft(String(value));
      return;
    }

    let nextQty = parseInt(cleaned, 10);
    if (!Number.isFinite(nextQty) || nextQty < min) {
      nextQty = min;
    }
    if (nextQty > max) {
      nextQty = max;
      showLimitToast(max);
    }

    setDraft(String(nextQty));
    if (nextQty !== value) {
      onChangeQuantity(nextQty);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={isEditing ? draft : String(value)}
      onFocus={(e) => {
        setIsEditing(true);
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/\D/g, "");
        if (digitsOnly === "") {
          setDraft("");
          return;
        }
        const parsed = parseInt(digitsOnly, 10);
        if (max > 0 && parsed > max) {
          setDraft(String(max));
          showLimitToast(max);
          return;
        }
        setDraft(String(parsed));
      }}
      onBlur={() => {
        setIsEditing(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setIsEditing(false);
          setDraft(String(value));
          e.currentTarget.blur();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (value < max) {
            const next = value + 1;
            setDraft(String(next));
            onChangeQuantity(next);
          } else {
            showLimitToast(max);
          }
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          if (value > min) {
            const next = value - 1;
            setDraft(String(next));
            onChangeQuantity(next);
          }
        }
      }}
      aria-label={ariaLabel || `Quantity (max ${max})`}
      title={`Type quantity (max ${max} in stock)`}
      className={`text-center tabular-nums focus:outline-none transition-colors ${className}`}
    />
  );
};
