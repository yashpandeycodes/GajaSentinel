"use client";

import { useId, type SVGProps } from "react";

interface BrandMarkProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * Official GAJASENTINEL sculpted elephant guardian emblem badge.
 * Shared across headers, sidebars, auth screens, and app icons.
 */
export function BrandMark({ size = 32, className = "", ...props }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `gsBrandBg-${uid}`;
  const ivoryId = `gsBrandIvory-${uid}`;
  const headId = `gsBrandHead-${uid}`;
  const earId = `gsBrandEar-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 180 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#142B20" />
          <stop offset="100%" stopColor="#09120E" />
        </radialGradient>
        <linearGradient id={ivoryId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF5D6" />
          <stop offset="100%" stopColor="#E6A93B" />
        </linearGradient>
        <linearGradient
          id={headId}
          x1="90"
          y1="30"
          x2="90"
          y2="152"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2E6F50" />
          <stop offset="100%" stopColor="#173828" />
        </linearGradient>
        <linearGradient
          id={earId}
          x1="28"
          y1="45"
          x2="152"
          y2="120"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#23543C" />
          <stop offset="100%" stopColor="#132D20" />
        </linearGradient>
      </defs>

      {/* Rounded Emerald Medallion Badge */}
      <rect
        x="4"
        y="4"
        width="172"
        height="172"
        rx="44"
        fill={`url(#${bgId})`}
        stroke="#3E8E63"
        strokeWidth="5"
      />

      {/* Outer Survey Ring & North Beacon Dot */}
      <circle
        cx="90"
        cy="90"
        r="76"
        stroke="#568C6D"
        strokeWidth="2"
        strokeDasharray="6 8"
        opacity="0.72"
      />
      <circle cx="90" cy="14" r="5" fill="#4ADE80" />

      {/* Sculpted Elephant Guardian Emblem */}
      <g transform="translate(90 92) scale(1.04) translate(-90 -90)">
        <path
          d="M64 56C47 45 27 52 24 72C21 90 31 114 48 117C57 119 63 111 66 102"
          fill={`url(#${earId})`}
          stroke="#76B08E"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M116 56C133 45 153 52 156 72C159 90 149 114 132 117C123 119 117 111 114 102"
          fill={`url(#${earId})`}
          stroke="#76B08E"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M62 63C62 45 74 35 90 35C106 35 118 45 118 63V88C118 100 111 110 102 115L99 135C98 144 103 149 110 147C115 145 117 140 116 135"
          fill={`url(#${headId})`}
          stroke="#BCE3CA"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M62 88C62 100 69 110 78 115L81 138C82 151 94 157 107 154C118 151 124 142 122 132"
          stroke="#BCE3CA"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M84 98H96M85 109H95M86 120H94"
          stroke="#7EC49B"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.85"
        />

        <path
          d="M73 103C61 112 55 126 62 139C66 131 70 122 77 115"
          fill={`url(#${ivoryId})`}
          stroke="#FFF6DC"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M107 103C119 112 125 126 118 139C114 131 110 122 103 115"
          fill={`url(#${ivoryId})`}
          stroke="#FFF6DC"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        <path
          d="M90 45L98 56L90 67L82 56Z"
          fill="#0D1A14"
          stroke="#4ADE80"
          strokeWidth="2.5"
        />
        <circle cx="90" cy="56" r="3.6" fill="#4ADE80" />

        <circle cx="74" cy="75" r="4" fill="#E9F7EE" />
        <circle cx="106" cy="75" r="4" fill="#E9F7EE" />
        <circle cx="74" cy="75" r="2" fill="#22C55E" />
        <circle cx="106" cy="75" r="2" fill="#22C55E" />
      </g>
    </svg>
  );
}
