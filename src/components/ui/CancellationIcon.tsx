import React from "react";

interface CancellationIconProps {
  className?: string;
}

export function CancellationIcon({
  className = "w-5 h-5",
}: CancellationIconProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="cancel-circle-clip">
          <circle cx="32" cy="32" r="30" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#EF4438" />
      <g clipPath="url(#cancel-circle-clip)">
        <path
          d="M44 20L64 40V64H38L20 44L44 20Z"
          fill="#D9382C"
          opacity="0.65"
        />
      </g>
      <path
        d="M22 22L42 42M42 22L22 42"
        stroke="#FFFFFF"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
