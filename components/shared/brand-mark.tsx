import type { SVGProps } from "react";

interface BrandMarkProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

export function BrandMark({ size = 30, className = "", ...props }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8"
        fill="#E2EDE4"
        stroke="#C8D9CB"
        strokeWidth="1"
      />
      {/* Subtle perimeter arc */}
      <path
        d="M8.5 11.2C10.4 7.9 14.1 6.3 18 6.9C21.6 7.5 24.4 10.3 24.8 14"
        stroke="#8DAA91"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="2.5 2.5"
      />
      {/* Restrained elephant profile silhouette */}
      <path
        d="M10.5 19.4V14.3C10.5 11.9 12.5 10 15.1 10H18.1C20.3 10 21.9 11.6 21.9 13.7V16.6C21.9 18.3 20.8 19.4 19.2 19.4H17.6V23C17.6 24.1 16.8 24.9 15.8 24.9C14.8 24.9 14.2 24.2 14.2 23.3"
        stroke="#245C43"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Tusk accent */}
      <path
        d="M19.5 19.4C20.9 20.5 22.3 20.9 23.8 20.5"
        stroke="#68785B"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="17.6" cy="13.6" r="1.1" fill="#245C43" />
    </svg>
  );
}
