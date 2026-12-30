"use client";

import React, { useId } from "react";

const STAR_PATH =
  "M12 2.25l2.89 5.86 6.46.94-4.67 4.56 1.1 6.44L12 17.01l-5.78 3.04 1.1-6.44-4.67-4.56 6.46-.94L12 2.25z";

export interface StarRatingProps {
  rating: number;
  max?: number;
  /** Size in pixels (default: 14) */
  size?: number;
  className?: string;
  /** Optional gap utility class (default: "gap-0.5") */
  gapClassName?: string;
  /** Filled star color (default: "#F59E0B" refined gold) */
  activeColor?: string;
  /** Empty star color (default: "#E2E8F0" soft neutral slate) */
  inactiveColor?: string;
}

/**
 * Reusable, crisp vector star rating component with true partial-fill support.
 * Uses a stroke-free balanced 5-point SVG silhouette so stars stay sharp at every size.
 */
export const StarRating: React.FC<StarRatingProps> = ({
  rating,
  max = 5,
  size = 14,
  className = "",
  gapClassName = "gap-0.5",
  activeColor = "#F59E0B",
  inactiveColor = "#E2E8F0",
}) => {
  const uid = useId().replace(/:/g, "");
  const safeRating = Number.isFinite(rating)
    ? Math.max(0, Math.min(max, rating))
    : 0;

  return (
    <span
      className={`inline-flex items-center shrink-0 ${gapClassName} ${className}`}
      role="img"
      aria-label={`${safeRating.toFixed(1)} out of ${max} stars`}
    >
      {Array.from({ length: max }).map((_, idx) => {
        const fillFraction = Math.max(0, Math.min(1, safeRating - idx));
        const fillPct = Math.round(fillFraction * 100);
        const clipId = `star-clip-${uid}-${idx}`;

        return (
          <svg
            key={idx}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            {/* Empty star base */}
            <path d={STAR_PATH} fill={inactiveColor} />
            {/* Partial or full filled overlay */}
            {fillPct > 0 && fillPct < 100 ? (
              <>
                <defs>
                  <clipPath id={clipId}>
                    <rect x="0" y="0" width={`${(fillPct / 100) * 24}`} height="24" />
                  </clipPath>
                </defs>
                <path
                  d={STAR_PATH}
                  fill={activeColor}
                  clipPath={`url(#${clipId})`}
                />
              </>
            ) : fillPct === 100 ? (
              <path d={STAR_PATH} fill={activeColor} />
            ) : null}
          </svg>
        );
      })}
    </span>
  );
};
