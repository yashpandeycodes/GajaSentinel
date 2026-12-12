import type { HTMLAttributes, ReactNode } from "react";

type SurfaceElevation = "raised" | "soft" | "recessed" | "floating";

interface SurfaceCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  elevation?: SurfaceElevation;
  padding?: "none" | "sm" | "md" | "lg";
}

const ELEVATION_CLASSES: Record<SurfaceElevation, string> = {
  raised: "gs-surface-raised",
  soft: "gs-surface-soft",
  recessed: "gs-surface-recessed",
  floating: "gs-floating",
};

const PADDING_CLASSES = {
  none: "",
  sm: "p-4",
  md: "p-[18px] sm:p-5",
  lg: "p-5 sm:p-6",
} as const;

export function SurfaceCard({
  children,
  elevation = "raised",
  padding = "md",
  className = "",
  ...props
}: SurfaceCardProps) {
  return (
    <div
      className={`rounded-2xl ${ELEVATION_CLASSES[elevation]} ${PADDING_CLASSES[padding]} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}
